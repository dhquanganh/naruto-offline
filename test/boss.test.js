import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { WorldBoss } from '../src/game/boss.js';
import { C2S, S2C } from '../src/game/commands.js';
import { DESERT, WINDOWS } from '../src/game/data/boss.js';
import { NPC } from '../src/game/data/npcs.js';
import { readBattle } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'boss'").get().data);
const player = async ({ level = 60, gold = 0, arcana = 300 } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => sql('UPDATE characters SET level = ?, gold = ?, arcana = ? WHERE id = ?').run(level, gold, arcana, id));
/** Nói chuyện với Ibiki về hoang mạc. */
async function ask(c, choice) {
  const { uid } = c.npcs[NPC.IBIKI];
  c.send(C2S.CLICK_NPC, { id: uid, command: '@call_boss', input: '' });
  const dialog = await c.json(S2C.NPC_DIALOG);
  if (choice) c.send(C2S.CLICK_NPC, { id: uid, command: choice, input: '' });
  return dialog;
}
/** Vào hoang mạc: trong giờ thì vào thẳng, ngoài giờ thì tự triệu hồi. */
async function arrive(c) {
  const { options } = await ask(c);
  await ask(c, options.includes('@boss_enter') ? '@boss_enter' : '@boss_call');
  assert.equal((await c.json(S2C.SCENE_INFO)).ui, 5);
  return poll(c);
}
/** Trạng thái mới nhất. Gói hỏi kỹ năng chỉ để biết server đã xử lý xong mọi lệnh gửi trước đó. */
async function poll(c) {
  c.send(C2S.BOSS_POLL);
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
  const last = (cmd) => JSON.parse(c.history.findLast((m) => m.cmd === cmd).body.toString('utf8'));
  return { info: last(S2C.BOSS_INFO), damage: last(S2C.BOSS_DAMAGE), team: last(S2C.BOSS_TEAM).hps, timers: last(S2C.BOSS_TIMERS) };
}
async function fight(c, { x, y }) {
  c.send(C2S.MOVE_END, { x, y, at: '0', pet: false });
  c.send(C2S.BATTLE_REQUEST, { id: 1000, drama: 0 });
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  const { award } = await c.json(S2C.AWARD);
  return { start, award, ...readBattle(await c.expect(S2C.BATTLE_DATA)).result };
}
const change = (data) => sql("UPDATE character_features SET data = ? WHERE feature = 'boss'").run(JSON.stringify({ ...state(), ...data }));

describe('boss thế giới', () => {
  const session = (level = 60) => {
    const sent = { places: [], notices: [], dialogs: [] };
    const used = {};
    return Object.assign(sent, {
      game: server.game, character: { level, name: 'A' }, team: { strength: 1 }, monsters: new Map(), position: { x: 0, y: 0 },
      features: { get: (_, fallback) => fallback, set() {}, used: (key) => used[key] ?? 0, use: (key) => { used[key] = 1; } },
      send: ([, body]) => sent.dialogs.push(body), notify: (title) => sent.notices.push(title), enterPlace: (key) => sent.places.push(key),
    });
  };
  const at = (hour, minute) => () => new Date(2026, 5, 1, hour, minute);

  it('mở lúc 12:30 và 19:30, mỗi lần 30 phút', () => {
    assert.deepEqual(WINDOWS.map((w) => w.to - w.from), [30, 30]);
    for (const [time, open] of [[at(12, 29), false], [at(12, 30), true], [at(12, 59), true], [at(13, 0), false], [at(19, 45), true]]) {
      const s = session();
      new WorldBoss(s, { now: time }).enter();
      assert.deepEqual(s.places, open ? [DESERT] : [], time().toTimeString());
    }
  });

  it('ngoài giờ được tự triệu hồi một lần mỗi ngày; chưa đủ cấp thì không', () => {
    const s = session();
    const boss = new WorldBoss(s, { now: at(9, 0) });
    boss.talk({ uid: 1 }, '@call_boss');
    assert.match(s.dialogs[0].options, /@boss_call/);
    boss.summon();
    boss.summon();
    assert.deepEqual(s.places, [DESERT]);
    const low = session(29);
    new WorldBoss(low, { now: at(12, 40) }).talk({ uid: 1 }, '@boss_enter');
    assert.deepEqual([low.places, low.notices.length], [[], 1]);
  });

  it('mỗi khung giờ một boss khác, theo cấp người chơi', () => {
    const picked = [at(12, 40), at(19, 40)].map((now) => {
      const boss = new WorldBoss(session(60), { now });
      boss.enter();
      return server.game.data.bossById.get(boss.state.bossId);
    });
    assert.deepEqual(picked.map((b) => b.level), [60, 60]);
    assert.notEqual(picked[0].id, picked[1].id);
  });

  it('máu boss và máu đội giữ nguyên giữa các trận, thưởng theo sát thương kể cả khi thua', async () => {
    const c = await player();
    const first = await arrive(c);
    assert.deepEqual([first.info.alive, first.info.hp, first.damage.damage, first.timers.rcdt], [true, first.info.maxhp, 0, 0]);
    const { start, award } = await fight(c, first.info);
    assert.equal(start.blue[0].hp, first.info.maxhp);
    const after = await poll(c);
    assert.ok(after.info.hp < first.info.hp);
    assert.equal(after.damage.damage, first.info.hp - after.info.hp);
    assert.ok(Number(award.silver) > 0);
    assert.ok(after.team[0].hp < after.team[0].maxHp);
    if (after.timers.rcdt) {
      c.send(C2S.BATTLE_REQUEST, { id: 1000, drama: 0 });
      assert.equal((await poll(c)).info.hp, after.info.hp, 'đang chờ hồi sinh thì không đánh được');
    }
  });

  it('thuốc, hồi sinh và dịch chuyển tốn nguyên bảo', async () => {
    const c = await player({ gold: 20 });
    await arrive(c);
    c.send(C2S.BOSS_REVIVE); // chưa gục
    c.send(C2S.BOSS_POTION);
    c.send(C2S.BOSS_POTION); // đang chờ
    c.send(C2S.BOSS_JUMP);
    c.send(C2S.BOSS_JUMP);
    const { timers } = await poll(c);
    assert.ok(timers.umcdt > 50 && timers.rmcdt > 5);
    assert.equal(saved('naruto').gold, 20 - 5 - 1);
    c.send(C2S.BOSS_CHEER);
    assert.equal((await c.expect(S2C.BOSS_CHEERED)).readInt32LE(0), 1);
    assert.equal(saved('naruto').arcana, 275);
  });

  it('hạ boss thì nhận thưởng lớn, boss không còn trên bản đồ', async () => {
    let c = await player();
    await arrive(c);
    c = await reloadWith(c, 'naruto', () => change({ hp: 5 }));
    await ask(c, '@boss_enter');
    await c.json(S2C.SCENE_INFO);
    const { info } = await poll(c);
    const silver = saved('naruto').silver;
    assert.equal((await fight(c, info)).result, 0);
    assert.ok(saved('naruto').silver - silver >= 5_000_000);
    assert.equal((await poll(c)).info.alive, false);
    assert.ok(state().damage >= 5);
  });
});
