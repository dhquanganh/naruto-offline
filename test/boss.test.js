import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import * as worldModel from '../src/models/world.model.js';
import { BossEvent } from '../src/game/boss.js';
import { C2S, S2C } from '../src/game/commands.js';
import { COINS } from '../src/game/data/festival.js';
import { NPC } from '../src/game/data/npcs.js';
import { festivalAt } from '../src/game/festival.js';
import { readBattle } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'boss:desert'").get().data);
const player = async ({ level = 60, gold = 0, arcana = 300 } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => sql('UPDATE characters SET level = ?, gold = ?, arcana = ? WHERE id = ?').run(level, gold, arcana, id));
/** Nói chuyện với Ibiki về hoang mạc. */
async function ask(c, choice) {
  const { uid } = c.npcs[NPC.IBIKI];
  c.send(C2S.CLICK_NPC, { id: uid, command: '@call_desert', input: '' });
  const dialog = await c.json(S2C.NPC_DIALOG);
  if (choice) c.send(C2S.CLICK_NPC, { id: uid, command: choice, input: '' });
  return dialog;
}
/** Vào hoang mạc: trong giờ thì vào thẳng, ngoài giờ thì tự triệu hồi. */
async function arrive(c) {
  const { options } = await ask(c);
  await ask(c, options.includes('@desert_enter') ? '@desert_enter' : '@desert_call');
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
/** Boss chung của cả server. */
const world = () => server.game.worldBoss('desert').state;
const changeBoss = (data) => worldModel.save('boss:desert', { ...world(), bosses: world().bosses.map((b) => ({ ...b, ...data })) });
const change = (data) => sql("UPDATE character_features SET data = ? WHERE feature = 'boss:desert'").run(JSON.stringify({ ...state(), ...data }));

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

  it('mở đúng giờ trong bảng của icon đồng hồ', () => {
    for (const [time, key, open] of [[at(8, 59), 'desert', false], [at(9, 0), 'desert', true], [at(9, 29), 'desert', true], [at(9, 30), 'desert', false], [at(14, 5), 'desert', false], [at(14, 5), 'akatsuki', true]]) {
      const s = session();
      new BossEvent(s, key, { now: time }).enter();
      assert.deepEqual(s.places, open ? [key === 'desert' ? 'desert' : 'hideout'] : [], `${key} ${time().toTimeString()}`);
    }
  });

  it('ngoài giờ được tự triệu hồi mỗi sự kiện một lần mỗi ngày; chưa đủ cấp thì không', () => {
    const s = session();
    const [desert, akatsuki] = ['desert', 'akatsuki'].map((key) => new BossEvent(s, key, { now: at(11, 0) }));
    assert.ok(desert.talk('@call_desert').options.some((o) => o.command === '@desert_call'));
    desert.summon();
    desert.summon();
    akatsuki.summon();
    assert.deepEqual(s.places, ['desert', 'hideout']);
    const low = session(29);
    new BossEvent(low, 'desert', { now: at(9, 10) }).talk('@desert_enter');
    assert.deepEqual([low.places, low.notices.length], [[], 1]);
  });

  it('Ibiki nói tiếp mà không đóng hộp thoại, vì đóng rồi thì client bỏ qua câu sau', async () => {
    const c = await player();
    const { uid } = c.npcs[NPC.IBIKI];
    const say = (command) => c.send(C2S.CLICK_NPC, { id: uid, command, input: '' });
    const since = c.history.length;
    say('@main');
    say('@call_desert');
    await c.json(S2C.NPC_DIALOG);
    await c.json(S2C.NPC_DIALOG);
    const closes = () => c.history.slice(since).filter((m) => m.cmd === S2C.CLOSE_NPC_DIALOG).length;
    assert.equal(closes(), 0);
    say('@close');
    await c.expect(S2C.CLOSE_NPC_DIALOG);
  });

  it('hoang mạc là Shukaku, Akatsuki là cặp ghi trong lịch, đều theo cấp người mạnh nhất', () => {
    const names = ([key, time]) => {
      const event = new BossEvent(session(60), key, { now: time });
      event.enter();
      return event.world.state.bosses.map((b) => server.game.data.bossById.get(b.id)).map((b) => `${b.name} ${b.level}`);
    };
    assert.deepEqual([['desert', at(9, 10)], ['akatsuki', at(14, 10)]].map(names), [['Shukaku 60'], ['Deidara 60', 'Sasori 60']]);
  });

  it('căn cứ Akatsuki có hai boss, máu riêng; tới giờ thì hiện nút', async () => {
    const c = await player();
    assert.equal(c.history.find((m) => m.cmd === S2C.HIDEOUT_OPEN).body.length, 1);
    await ask(c);
    const { uid } = c.npcs[NPC.IBIKI];
    c.send(C2S.CLICK_NPC, { id: uid, command: '@call_akatsuki', input: '' });
    const { options } = await c.json(S2C.NPC_DIALOG);
    c.send(C2S.CLICK_NPC, { id: uid, command: options.includes('@akatsuki_enter') ? '@akatsuki_enter' : '@akatsuki_call', input: '' });
    assert.equal((await c.json(S2C.SCENE_INFO)).ui, 9);
    const both = [await c.json(S2C.BOSS_INFO), await c.json(S2C.BOSS_INFO)];
    assert.deepEqual(both.map((b) => [b.boss, b.alive, b.hp === b.maxhp]), [[1, true, true], [2, true, true]]);
    assert.notEqual(both[0].fighterId, both[1].fighterId);
    c.send(C2S.MOVE_END, { x: both[1].x, y: both[1].y, at: '0', pet: false });
    c.send(C2S.BATTLE_REQUEST, { id: 1001, drama: 0 });
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.equal(start.blue[0].name, 'Sasori');
    c.send(C2S.BATTLE_SKIP);
    await c.json(S2C.AWARD);
    const after = await poll(c);
    assert.equal(after.info.boss, 2);
    assert.ok(after.info.hp < both[1].maxhp);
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

  it('thua boss thì kể phần thưởng, vì bảng thua của client không hiện', async () => {
    let c = await player();
    await arrive(c);
    c = await reloadWith(c, 'naruto', () => change({ team: { 1: 0.01 } }));
    await ask(c, '@desert_enter');
    await c.json(S2C.SCENE_INFO);
    const { info } = await poll(c);
    const { result, award } = await fight(c, info);
    assert.notEqual(result, 0);
    c.send(C2S.BATTLE_CANCEL);
    const { title, tell } = await c.json(S2C.MESSAGE_BOX);
    assert.equal(title, 'Thưởng theo sát thương');
    assert.ok(tell.includes(`${award.silver} bạc`), tell);
  });

  it('cả đội gục thì có giờ hồi sinh, tới giờ là đánh được ngay dù client chưa kịp hỏi lại trạng thái', async () => {
    let c = await player();
    await arrive(c);
    // Cả đội gục mà không còn giờ hồi sinh nào: từng kẹt ở đây mãi.
    c = await reloadWith(c, 'naruto', () => change({ team: { 1: 0 }, reviveAt: 0 }));
    await ask(c, '@desert_enter');
    await c.json(S2C.SCENE_INFO);
    const { info, team, timers } = await poll(c);
    assert.equal(team[0].hp, 0);
    assert.ok(timers.rcdt > 25 && timers.rcdt <= 30, `đồng hồ ${timers.rcdt}`);
    c.send(C2S.MOVE_END, { x: info.x, y: info.y, at: '0', pet: false });
    c.send(C2S.BATTLE_REQUEST, { id: 1000, drama: 0 });
    assert.deepEqual(await c.json(S2C.FIGHT_REFUSED), { why: true });

    const { desert } = server.game.sessionOf(sql('SELECT id FROM users').get().id);
    desert.state.reviveAt = Date.now() + 500; // client làm tròn giây nên đã đếm về 0
    const { start } = await fight(c, info);
    assert.equal(start.red[0].hp, start.red[0].maxHp);
  });

  it('trận boss đánh tới khi một bên gục, không bị cắt giữa chừng', async () => {
    const c = await player();
    const { info } = await arrive(c);
    c.send(C2S.MOVE_END, { x: info.x, y: info.y, at: '0', pet: false });
    c.send(C2S.BATTLE_REQUEST, { id: 1000, drama: 0 });
    await c.expect(S2C.BATTLE_DATA);
    const { battle } = server.game.sessionOf(sql('SELECT id FROM users').get().id);
    const everyone = [...battle.teams.red, ...battle.teams.blue];
    for (const f of everyone) f.maxHp = 1e9; // đủ dày để boss đang nổi giận cũng không hạ được trong một đòn
    for (let i = 0; i < 400; i += 1) {
      for (const f of everyone) f.hp = f.maxHp;
      battle.nextTurn();
      assert.equal(battle.result, null, `dừng ở lượt ${battle.turns}`);
    }
    for (const f of everyone) f.hp = 1000;
    battle.finish();
    assert.ok([battle.teams.red, battle.teams.blue].some((team) => team.every((f) => f.hp <= 0)));
  });

  it('dịch chuyển không rơi trúng chỗ boss, và chỗ đứng cũ client báo trễ thì bỏ qua', async () => {
    const c = await player({ gold: 20 });
    const { info } = await arrive(c);
    const session = server.game.sessionOf(sql('SELECT id FROM users').get().id);
    const old = { ...session.position };
    session.desert.random = () => 0; // chỗ của boss đầu tiên
    c.send(C2S.BOSS_JUMP);
    c.send(C2S.MOVE_END, { ...old, at: '0', pet: false });
    await poll(c);
    const away = Math.hypot(session.position.x - info.x, session.position.y - info.y);
    assert.ok(away >= 100 && away <= 250, `cách boss ${away}`);
    c.send(C2S.MOVE_END, { x: info.x - 50, y: info.y, at: '0', pet: false });
    await poll(c);
    assert.equal(session.position.x, info.x - 50);
    c.send(C2S.LEAVE_SCENE, {});
    assert.equal((await c.json(S2C.SCENE_INFO)).ui, 1);
  });

  it('hạ boss thì nhận thưởng lớn, boss không còn trên bản đồ', async () => {
    let c = await player();
    await arrive(c);
    c = await reloadWith(c, 'naruto', () => changeBoss({ hp: 5 }));
    await ask(c, '@desert_enter');
    await c.json(S2C.SCENE_INFO);
    const { info } = await poll(c);
    const { coin } = festivalAt(server.game.data.festivals, server.game.clock());
    const coins = () => sql('SELECT COALESCE(SUM(count), 0) AS n FROM items WHERE item_id = ?').get(coin).n;
    const before = coins();
    const silver = saved('naruto').silver;
    assert.equal((await fight(c, info)).result, 0);
    assert.ok(coins() - before >= COINS.BOSS_KILL, `được ${coins() - before} tiền sự kiện`);
    assert.ok(saved('naruto').silver - silver >= 5_000_000);
    assert.equal((await poll(c)).info.alive, false);
    assert.equal((await poll(c)).damage.damage, 5);
  });
});

describe('boss chung của cả server', () => {
  const join = async (name, { level = 60 } = {}) => {
    const c = await reloadWith(await newPlayer(name), name, (id) => sql('UPDATE characters SET level = ?, arcana = 300 WHERE id = ?').run(level, id));
    const { options } = await ask(c);
    await ask(c, options.includes('@desert_enter') ? '@desert_enter' : '@desert_call');
    await c.json(S2C.SCENE_INFO);
    return c;
  };

  it('mạnh theo người mạnh nhất server, kể cả khi người đó không ở trong game', async () => {
    const strong = await newPlayer('manhnhat');
    await reloadWith(strong, 'manhnhat', (id) => sql('UPDATE characters SET level = 90 WHERE id = ?').run(id)).then((c) => c.close());
    await new Promise((r) => { setTimeout(r, 30); });
    await join('naruto', { level: 40 });
    const { champion, bosses } = world();
    assert.deepEqual([champion.name, champion.level], ['manhnhat', 90]);
    assert.equal(server.game.data.bossById.get(bosses[0].id).level, 90);
  });

  it('hai người đánh chung một lượng máu, bảng sát thương có cả hai, người kia thấy ngay', async () => {
    const [a, b] = [await join('naruto'), await join('sasuke')];
    const first = await poll(a);
    assert.equal(world().bosses.length, 1);
    b.inbox.length = 0;
    await fight(a, first.info);
    const seen = await b.json(S2C.BOSS_INFO);
    assert.ok(seen.hp < seen.maxhp, 'người đứng xem cũng thấy máu tụt');
    const mid = await poll(b);
    assert.deepEqual([mid.damage.damage, mid.damage.billboard.map((h) => h.name)], [0, ['naruto']]);
    const { start } = await fight(b, mid.info);
    assert.equal(start.blue[0].hp, seen.hp, 'đánh tiếp từ chỗ người trước để lại');
    const { info, damage } = await poll(a);
    assert.deepEqual(damage.billboard.map((h) => h.name).sort(), ['naruto', 'sasuke']);
    assert.equal(info.maxhp - info.hp, damage.billboard.reduce((sum, h) => sum + h.damage, 0));
    assert.ok(damage.billboard[0].damage >= damage.billboard[1].damage);
  });

  it('ai góp sát thương cũng được thưởng khi boss chết, vắng mặt thì nhận lúc vào lại, và chỉ một lần', async () => {
    const [a, b] = [await join('naruto'), await join('sasuke')];
    await fight(a, (await poll(a)).info);
    await a.close();
    await new Promise((r) => { setTimeout(r, 30); });
    const silver = saved('naruto').silver;
    changeBoss({ hp: 5 });
    assert.equal((await fight(b, (await poll(b)).info)).result, 0);
    assert.equal(world().bosses[0].killer, 'sasuke');
    assert.equal(saved('naruto').silver, silver, 'chưa vào thì chưa nhận');
    let back = await reloadWith(a, 'naruto', () => {});
    assert.ok(saved('naruto').silver - silver >= 5_000_000);
    const rich = saved('naruto').silver;
    back = await reloadWith(back, 'naruto', () => {});
    assert.equal(saved('naruto').silver, rich);
  });
});
