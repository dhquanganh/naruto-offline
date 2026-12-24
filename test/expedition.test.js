import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { DIFFICULTIES, EXPEDITIONS } from '../src/game/data/expeditions.js';
import { today } from '../src/game/features.js';
import { readBattle, readObject, readPlayerPart } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';
import { MATE } from './fixtures.js';

const [KONOHA, DESERT] = EXPEDITIONS;
const JADE = 110_001;
const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'expedition'").get().data);
const count = (itemId) => sql('SELECT sum(count) AS n FROM items WHERE item_id = ?').get(itemId).n ?? 0;
async function player({ level = 40, gold = 0, vipExp = 0, mate = false, ...saves } = {}) {
  const c = await newPlayer('naruto');
  return reloadWith(c, 'naruto', (id) => {
    sql('UPDATE characters SET level = ?, gold = ?, vip_exp = ? WHERE id = ?').run(level, gold, vipExp, id);
    if (mate) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, MATE);
    if (Object.keys(saves).length) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'expedition', ?)").run(id, JSON.stringify({ day: today(), hp: 9000, bought: 0, resets: 0, best: {}, runs: {}, ...saves }));
  });
}
const listed = (c) => c.history.findLast((m) => m.cmd === S2C.EXPEDITIONS);
const info = (c) => JSON.parse(listed(c).body.toString('utf8'));
/** Vào một chiến dịch, đợi tới khi quái và Kakashi hiện ra. */
async function arrive(c) {
  const scene = await c.json(S2C.SCENE_INFO);
  await c.expect(S2C.SELF_OBJECT);
  const objects = [];
  while (!objects.some((o) => o.name === 'Kakashi')) objects.push(readObject(await c.expect(S2C.OBJECT_APPEAR)));
  return { scene, squads: objects.slice(0, -1), guide: objects.at(-1) };
}
async function enter(c, id, classLevel = 0) {
  c.send(C2S.EXPEDITION_ENTER, { id, classLevel });
  const at = await c.json(S2C.EXPEDITION_SCENE);
  return { at, ...(await arrive(c)) };
}
async function beat(c, { uid, x, y }) {
  c.send(C2S.MOVE_END, { x, y, at: '0', pet: false });
  c.send(C2S.BATTLE_REQUEST, { id: uid, drama: 0 });
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  await c.expect(S2C.AWARD);
  return { start, ...readBattle(await c.expect(S2C.BATTLE_DATA)).result };
}
/** Cho đội mạnh hẳn lên để trận nào cũng thắng. */
const strong = () => sql('UPDATE characters SET level = 120').run();

describe('chiến dịch', () => {
  it('bảy chiến dịch, ba độ khó, mỗi toán hai tới ba người, boss ở toán cuối', () => {
    assert.deepEqual(EXPEDITIONS.map((e) => [e.id, e.level, e.squads.length]), [[1, 40, 3], [2, 51, 3], [3, 61, 3], [4, 71, 3], [5, 81, 3], [6, 91, 3], [7, 101, 3]]);
    for (const e of EXPEDITIONS) {
      for (const squads of e.squads) {
        assert.equal(squads.length, e.maps.length * e.perMap);
        assert.ok(squads.every((s) => s.length >= 2 && s.length <= 3));
      }
      for (const m of e.maps) assert.ok(server.game.places.get(m.key), m.key);
    }
    assert.equal(KONOHA.squads[0].at(-1).at(-1), 100_029);
  });

  it('mở theo cấp, theo điểm của độ khó trước, và theo Vực Sâu của chiến dịch trước', async () => {
    const open = (c) => info(c).groups.flatMap((g) => g.campaigns).map((e) => [e.valid, ...e.classes.map((k) => k.valid)]);
    const c = await player({ level: 60, best: { '1-0': 60, '1-1': 80 } });
    assert.deepEqual(open(c).slice(0, 2), [[true, true, false, true], [false, false, false, false]]);
    const again = await reloadWith(c, 'naruto', () => sql("UPDATE character_features SET data = ? WHERE feature = 'expedition'").run(JSON.stringify({ day: today(), hp: 9000, bought: 0, resets: 0, best: { '1-0': 61, '1-2': 5 }, runs: {} })));
    assert.deepEqual(open(again).slice(0, 3), [[true, true, true, false], [true, true, false, false], [false, false, false, false]]);
  });

  it('máu chiến dịch: một nửa cộng thưởng đồng đội, vào lần đầu tốn thêm', async () => {
    const c = await player({ mate: true });
    const { at, scene, squads } = await enter(c, 1);
    const mate = { 3: 200, 4: 500, 5: 1000 }[server.game.data.ninjas.get(MATE).rank] ?? 2500;
    assert.equal(at.hpEssence, 5000 + mate - KONOHA.cost[0] * 100);
    assert.deepEqual([scene.ui, scene.no, squads.length], [6, KONOHA.maps[0].no, KONOHA.perMap]);
    c.send(C2S.LEAVE_SCENE);
    assert.equal((await c.json(S2C.SCENE_INFO)).no, 10001);
    assert.equal((await enter(c, 1)).at.hpEssence, at.hpEssence, 'vào lại trong ngày không tốn nữa');
  });

  it('không vào được khi chưa mở hoặc mã lạ', async () => {
    const c = await player({ level: 39 });
    for (const data of [{ id: 1, classLevel: 0 }, { id: 9, classLevel: 0 }, { id: 1, classLevel: 7 }, {}]) c.send(C2S.EXPEDITION_ENTER, data);
    c.send(C2S.EXPEDITION_HEAL);
    await c.expect(S2C.MESSAGE_BOX);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.EXPEDITION_SCENE));
  });

  it('hạ hết các toán thì qua khu kế, qua khu cuối thì nhận thưởng và lật thẻ', async () => {
    let c = await player({ gold: 100, hp: 10_000 });
    c = await reloadWith(c, 'naruto', strong);
    let here = await enter(c, 1);
    const talk = async (choice) => {
      c.send(C2S.CLICK_NPC, { id: here.guide.uid, command: '@main', input: '' });
      const dialog = await c.json(S2C.NPC_DIALOG);
      if (choice) c.send(C2S.CLICK_NPC, { id: here.guide.uid, command: choice, input: '' });
      return dialog;
    };
    assert.ok(!(await talk()).options.includes('@next'));
    for (let step = 0; step < KONOHA.maps.length; step += 1) {
      for (const squad of here.squads) {
        const { start, result } = await beat(c, squad);
        assert.deepEqual([start.blue.length, result], [3, 0]);
      }
      if (step < KONOHA.maps.length - 1) {
        assert.ok((await talk('@next')).options.includes('@next'));
        await c.expect(S2C.EXPEDITION_SCENE);
        here = await arrive(c);
        assert.equal(here.scene.no, KONOHA.maps[step + 1].no);
      }
    }
    const passed = await c.json(S2C.EXPEDITION_PASSED);
    assert.deepEqual([passed.first, passed.point > 60, passed.evaluation >= 6], [true, true, true]);
    assert.ok(passed.award.bamenspar > 0 && passed.award.bamenexp > 0);
    assert.deepEqual(await c.json(S2C.EXPEDITION_UNLOCKED), { id: 1, classLevel: 1 });
    assert.equal(count(KONOHA.gifts[0]), 1);

    const jade = count(JADE);
    assert.ok(jade > 0);
    c.send(C2S.EXPEDITION_FLIP, { cardType: 1, pos: 0 }); // chưa có VIP
    c.send(C2S.EXPEDITION_FLIP, { cardType: 0, pos: 2 });
    c.send(C2S.EXPEDITION_FLIP, { cardType: 0, pos: 1 });
    c.send(C2S.EXPEDITION_FLIP, { cardType: 2, pos: 3 });
    const flips = [await c.json(S2C.EXPEDITION_CARDS), await c.json(S2C.EXPEDITION_CARDS)];
    assert.deepEqual(flips.map((f) => [f.cardType, f.pos, f.awards.length]), [[0, 2, 4], [2, 3, 4]]);
    c.send(C2S.LEAVE_SCENE);
    assert.equal((await c.json(S2C.SCENE_INFO)).no, 10001);
    c.send(C2S.EXPEDITION_ENTER, { id: 1, classLevel: 0 });
    c.send(C2S.EXPEDITION_HEAL);
    await c.expect(S2C.PLAYER_PART);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.EXPEDITION_SCENE), 'mỗi ngày một lượt');
    assert.ok(saved('naruto').fame > 0);
  });

  it('mua máu 50 nguyên bảo hồi 30%, giới hạn theo VIP; hết máu thì không đánh được', async () => {
    const c = await player({ gold: 200, hp: 0, runs: { '1-0': { step: 0, beaten: [], fights: 0, turns: 0, passed: false } } });
    const { squads } = await enter(c, 1);
    c.send(C2S.MOVE_END, { x: 875, y: 425, at: '0', pet: false });
    c.send(C2S.BATTLE_REQUEST, { id: squads[0].uid, drama: 0 });
    await c.expect(S2C.MESSAGE_BOX);
    c.send(C2S.EXPEDITION_HEAL);
    c.send(C2S.EXPEDITION_HEAL);
    await c.expect(S2C.MESSAGE_BOX);
    assert.deepEqual([state().hp, state().bought, saved('naruto').gold], [3000, 1, 150]);
    assert.equal(readPlayerPart(c.history.findLast((m) => m.cmd === S2C.PLAYER_PART).body).gold, 150);
  });

  it('đặt lại cần VIP; càn quét cần VIP 4 và từng qua', async () => {
    let c = await player({ gold: 5000, best: { '1-0': 70 }, runs: { '1-0': { step: 4, beaten: [], fights: 1, turns: 9, passed: true } } });
    c.send(C2S.EXPEDITION_RESET);
    await c.expect(S2C.MESSAGE_BOX);
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET vip_exp = 9000').run());
    c.send(C2S.EXPEDITION_RESET);
    c.send(C2S.EXPEDITION_SWEEP, { id: 1, level: 1 });
    await c.expect(S2C.MESSAGE_BOX);
    assert.deepEqual([state().resets, saved('naruto').gold], [1, 4800]);
    c.send(C2S.EXPEDITION_SWEEP, { id: 1, level: 0 });
    assert.equal((await c.json(S2C.EXPEDITION_PASSED)).first, false);
    assert.equal(state().runs['1-0'].passed, true);
  });

  it('sang ngày mới thì đầy máu và mở lại, điểm cao nhất vẫn giữ', async () => {
    const c = await player({ level: 60, day: '2020-01-01', hp: 5, bought: 1, best: { '1-0': 90, '1-2': 1 }, runs: { '1-0': { step: 4, beaten: [], fights: 1, turns: 9, passed: true } } });
    const [konoha, desert] = info(c).groups[0].campaigns;
    assert.deepEqual([konoha.classes[0].passed, konoha.classes[1].valid, desert.valid, DESERT.level <= 60], [false, true, true, true]);
    assert.deepEqual([state().hp, state().bought], [5000, 0]);
    assert.equal(DIFFICULTIES.length, konoha.classes.length);
  });
});
