import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import * as User from '../src/models/user.model.js';
import * as worldModel from '../src/models/world.model.js';
import { C2S, S2C } from '../src/game/commands.js';
import { DAILY_USES, HOUR, SLOT_PRICES, TOKEN_MAX } from '../src/game/data/ninja-war.js';
import { festivalAt } from '../src/game/festival.js';
import { MATE, MATE_CARD } from './fixtures.js';
import { Reader, readAward, readBattle } from './game-client.js';
import { at, newPlayer, reloadWith, saved, server } from './game-player.js';

const NOON = new Date(2026, 11, 16, 12).getTime(); // giờ cố định của server thử
const POINT = 101;
const NEXT = 102;
const HARD = 104;
const pointAt = (id) => server.game.warMap.point(id);
const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'ninjaWar'").get().data);
const holds = () => worldModel.get('ninjaWar')?.holds ?? {};
const coin = () => festivalAt(server.game.data.festivals, NOON).coin;
/** Người chơi cấp 60 đã qua những mỏ trong cleared. */
const player = async ({ level = 60, war = {}, gold = 0, items = [], ninjas = [], name = 'naruto' } = {}) =>
  reloadWith(await newPlayer(name), name, (id) => {
    sql('UPDATE characters SET level = ?, gold = ? WHERE id = ?').run(level, gold, id);
    sql("INSERT OR REPLACE INTO character_features VALUES (?, 'ninjaWar', ?)").run(id, JSON.stringify(war));
    items.forEach(([item, count]) => sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, item, count));
    ninjas.forEach((n) => sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, n));
  });
const readPoint = (r) => {
  const p = { id: r.int(), name: r.str(), level: r.int(), low: r.int(), high: r.int(), appr: r.int(), holder: r.str(), held: r.int(), before: r.int(), hp: r.float(), cleared: r.int(), since: r.int(), peace: r.int() };
  return { ...p, prize: readAward(r), guid: r.str(), boss: r.bool() };
};
const village = async (c, id = 1) => { c.send(C2S.WAR_VILLAGE, { id }); return new Reader(await c.expect(S2C.WAR_POINTS)).list((r) => readPoint(r)); };
const point = async (c, id = POINT) => (await village(c, Math.floor(id / 100))).find((p) => p.id === id);
const readStatus = (body) => { const r = new Reader(body); return { defence: r.float(), life: r.float(), tokens: r.int(), tokenUses: r.int(), defenceUses: r.int() }; };
const win = async (c, id, weak = true) => {
  c.send(C2S.WAR_FIGHT, { id, occupation: false, guid: '', start: 0 });
  await c.expect(S2C.BATTLE_DATA);
  const { battle } = server.game.players().find((s) => s.battle);
  if (weak) for (const f of battle.teams.blue) f.hp = 1;
  else for (const f of battle.teams.red) f.hp = 1;
  c.send(C2S.BATTLE_SKIP);
  await c.expect(S2C.AWARD);
  return readBattle(await c.expect(S2C.BATTLE_DATA)).result.result === 0;
};
/** Nhảy tới giờ khác, xong thì trả lại giờ cũ. */

describe('Đại chiến Nhẫn giả', () => {
  it('chưa tới cấp 60 thì chưa mở; mở thì thấy chín làng, chỉ làng đầu vào được', async () => {
    const low = await player({ level: 59 });
    low.send(C2S.WAR_OPEN, {});
    assert.equal((await low.json(S2C.MESSAGE_BOX)).title, 'Chưa đủ cấp');
    const c = await player({ name: 'sasuke' });
    c.send(C2S.WAR_OPEN, {});
    const list = new Reader(await c.expect(S2C.WAR_VILLAGES)).list((r) => ({ id: r.int(), name: r.str(), level: r.int(), low: r.int(), high: r.int(), ready: r.bool() }));
    assert.deepEqual([list.length, list[0].name, list[0].level, list.filter((v) => v.ready).length], [9, 'Làng Cỏ', 60, 1]);
    assert.deepEqual(readStatus(await c.expect(S2C.WAR_STATUS)), { defence: 100, life: 50, tokens: TOKEN_MAX, tokenUses: DAILY_USES, defenceUses: DAILY_USES });
  });

  it('hạ người trấn giữ lần đầu thì có thưởng và mở mỏ sau; thua thì họ giữ nguyên máu đã mất', async () => {
    const c = await player();
    const first = await point(c);
    assert.deepEqual([first.cleared, first.hp, first.holder], [0, 100, '']);
    assert.ok(first.prize.silver > 0 && first.prize.items.some((i) => i.id === coin()), 'có bạc và tiền sự kiện');
    c.send(C2S.WAR_FIGHT, { id: NEXT });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Chưa vào được');
    assert.equal(await win(c, POINT, false), false);
    assert.ok((await point(c)).hp <= 100);
    assert.equal(state().life, 40);
    const silver = saved('naruto').silver;
    assert.equal(await win(c, POINT), true);
    assert.ok(saved('naruto').silver - silver >= Number(first.prize.silver));
    assert.deepEqual(state().cleared, [POINT]);
    assert.equal((await point(c)).cleared, 1);
  });

  it('mỏ cấp càng cao thì càng nhiều tài nguyên và tiền sự kiện, mỏ Thủ Lĩnh nhân lên theo giờ', () => {
    const { warMap } = server.game;
    const silver = [101, 404, 804, 908].map((id) => warMap.yieldOf(pointAt(id), 1, NOON));
    for (let i = 1; i < silver.length; i += 1) {
      assert.ok(silver[i].reward.silver > silver[i - 1].reward.silver);
      assert.ok(silver[i].items[0][1] > silver[i - 1].items[0][1], 'tiền sự kiện');
    }
    assert.equal(silver[0].items[0][0], coin());
    assert.equal(warMap.villages.flatMap((v) => v.points).filter((p) => p.boss).length, 14);
  });

  it('chiếm mỏ tốn một lệnh; đủ giờ thì ra tài nguyên, sang ngày mới thì nhận qua thư', async () => {
    const c = await player({ war: { cleared: [POINT] }, ninjas: [MATE] });
    assert.equal(await win(c, POINT), true);
    assert.equal(state().tokens, TOKEN_MAX - 1);
    const mine = await point(c);
    assert.deepEqual([mine.holder, mine.guid, mine.since], ['naruto', saved('naruto').id, NOON / 1000]);

    c.send(C2S.WAR_GARRISON, { id: POINT, pos: 2, fighterid: MATE });
    const g = new Reader(await c.expect(S2C.WAR_GARRISON));
    assert.deepEqual([g.int(), g.list((r) => [r.int(), r.int()]), g.list((r) => [r.int(), r.int()])], [POINT, [[2, MATE]], [[POINT, MATE]]]);

    const { warMap } = server.game;
    warMap.random = () => 0.99; // không ai tới cướp
    const unit = warMap.yieldOf(pointAt(POINT));
    await at(NOON + 2 * HOUR + 1000, async () => {
      c.send(C2S.WAR_AWARDS, { CheckOrGain: false });
      const today = readAward(new Reader(await c.expect(S2C.WAR_TODAY)));
      assert.equal(Number(today.silver), unit.reward.silver * 2);
      assert.equal(today.items.find((i) => i.id === coin()).count, unit.items[0][1] * 2);
    });
    await at(NOON + 20 * HOUR, async () => {
      c.send(C2S.WAR_MINES, {});
      await c.expect(S2C.WAR_MINES);
      assert.deepEqual(holds(), {}, 'giữ đủ bốn giờ thì trả lại');
      const silver = saved('naruto').silver;
      c.send(C2S.WAR_AWARDS, { CheckOrGain: true });
      await c.expect(S2C.AWARD_HINT);
      assert.equal(saved('naruto').silver - silver, unit.reward.silver * 4);
      const prizes = new Reader(await c.expect(S2C.ALL_PRIZES));
      assert.ok(Array.from({ length: 21 }, () => prizes.int()).every((n) => n === 0));
    });
    warMap.random = Math.random;
  });

  it('bot tới cướp: không có thủ quân thì mất mỏ, người chơi được báo', async () => {
    const c = await player({ war: { cleared: [POINT] } });
    assert.equal(await win(c, POINT), true);
    const { warMap } = server.game;
    warMap.random = () => 0;
    warMap.settle(NOON + HOUR / 2);
    warMap.random = Math.random;
    assert.deepEqual(holds(), {});
    assert.match(state().reports.join(), /đã cướp mỏ .* vì không có thủ quân/);
    assert.equal(warMap.occupant(pointAt(POINT), undefined, NOON + HOUR / 2), null, 'người trấn giữ quay về');
  });

  it('cướp mỏ của người chơi khác: 15 phút đầu được bảo vệ, miễn chiến thì cần Triệu hồi Chiến tranh', async () => {
    const a = await player({ war: { cleared: [POINT] }, items: [[119_080, 1]] });
    assert.equal(await win(a, POINT), true);
    a.send(C2S.WAR_PEACE, { id: POINT });
    await a.expect(S2C.WAR_MINES);
    assert.equal(holds()[POINT].peace, HOUR / 4);
    const b = await player({ name: 'sasuke', war: { cleared: [POINT] } });
    b.send(C2S.WAR_FIGHT, { id: POINT });
    assert.equal((await b.json(S2C.MESSAGE_BOX)).title, 'Đang được bảo vệ');
    await at(NOON + 20 * 60_000, async () => {
      b.send(C2S.WAR_FIGHT, { id: POINT });
      assert.equal((await b.json(S2C.MESSAGE_BOX)).title, 'Đang miễn chiến');
    });
    await at(NOON + 31 * 60_000, async () => {
      const { warMap } = server.game;
      warMap.random = () => 0.99;
      assert.equal(await win(b, POINT), true);
      warMap.random = Math.random;
    });
    assert.equal(holds()[POINT].name, 'sasuke');
  });

  it('mở thêm ô mỏ bằng nguyên bảo; hết ô thì không chiếm thêm được', async () => {
    const c = await player({ level: 65, war: { cleared: [POINT, NEXT] }, gold: SLOT_PRICES[1] });
    assert.equal(await win(c, POINT), true);
    c.send(C2S.WAR_FIGHT, { id: NEXT });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Hết ô mỏ');
    c.send(C2S.WAR_UNLOCK, { pos: 1 });
    c.send(C2S.WAR_GIVE_UP, { id: POINT });
    await c.expect(S2C.WAR_MINES);
    assert.deepEqual([state().slots, holds()], [2, {}]);
    assert.ok(saved('naruto').gold < SLOT_PRICES[1], 'phiếu trong thưởng trận được tiêu trước');
  });

  it('vật phẩm hồi lệnh và máu; mỏ cuối làng là mỏ Thủ Lĩnh', async () => {
    const c = await player({ war: { life: 5 }, items: [[259_201, 1], [259_202, 1]] });
    c.send(C2S.WAR_HEAL, { id: 1, val: 0 });
    assert.equal(readStatus(await c.expect(S2C.WAR_STATUS)).life, 80, 'sang ngày thì máu đầy lại rồi mới cộng 30');
    c.send(C2S.WAR_HEAL, { id: 2, val: 0 });
    const status = readStatus(await c.expect(S2C.WAR_STATUS));
    assert.deepEqual([status.tokens, status.tokenUses], [TOKEN_MAX + 1, DAILY_USES - 1]);
    c.send(C2S.WAR_HEAL, { id: 2, val: 0 });
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Thiếu vật phẩm');
    assert.equal((await point(c, HARD)).boss, true);
  });
});

describe('sửa Nhẫn giới ở trang quản lý', () => {
  async function admin() {
    const { user, token } = await server.app.signUp('admin');
    User.setRole(user.id, 'admin');
    return async (method, path, body) => { const res = await server.app.api(method, `/admin/events${path}`, { token, body }); return { code: res.status, ...res.body }; };
  }
  const now = () => structuredClone(server.game.settings.get('war1'));
  afterEach(() => server.game.settings.reset('war1'));

  it('mỗi làng một thẻ, tách khỏi danh sách sự kiện', async () => {
    const call = await admin();
    const { events } = await call('GET', '?group=war');
    assert.deepEqual([events.length, events[0].name, events[0].when, events[0].changed], [9, 'Làng Cỏ', '4 mỏ, cấp 60 tới 64', false]);
    assert.ok(events.every((e) => e.portrait && e.value.mines.length >= 4));
    assert.ok((await call('GET', '')).events.every((e) => !e.key.startsWith('war')));
    assert.equal((await call('GET', '?group=khac')).code, 400);
  });

  it('thêm mỏ với quái, chỉ số và phần thưởng tự chọn; người đã qua làng này vẫn đi tiếp được', async () => {
    const call = await admin();
    const village1 = now();
    const [quai] = server.game.data.monsters.values();
    const foe = { ...village1.mines[0].foes[0], hp: 5_000_000, attack: 777, dodge: 3500 };
    village1.mines.push({ ...village1.mines[0], no: 9, level: 61, foes: [{ ...foe, who: `quai:${quai.id}` }, foe], coins: 0, firstCoins: 3, hourly: { reward: { gold: 7 }, items: [] }, first: { reward: { gold: 40 }, items: [[MATE_CARD, 2]] } });
    const { previews } = await call('POST', '/war1/preview', village1);
    assert.match(previews['mines.4.foes.1'], /máu 5\.000\.000, công 777,.* né 35%/);
    assert.equal((await call('PUT', '/war1', village1)).code, 200);

    const c = await player({ level: 65, war: { cleared: [101, 102, 103, 104, 201] } });
    const points = await village(c);
    assert.deepEqual([points.length, points[4].id, points[4].before, points[4].level, points[4].appr], [5, 109, 104, 61, quai.appr]);
    assert.deepEqual([points[4].prize.gold, points[4].prize.items.map((i) => [i.id, i.count])], [40, [[coin(), 3], [MATE_CARD, 2]]]);
    c.send(C2S.WAR_OPEN, {});
    const ready = new Reader(await c.expect(S2C.WAR_VILLAGES)).list((r) => { r.int(); r.str(); r.int(); r.int(); r.int(); return r.bool(); });
    assert.deepEqual(ready.slice(0, 3), [true, true, false], 'làng 2 đã từng qua một mỏ nên vẫn mở');

    c.send(C2S.WAR_FIGHT, { id: 109 });
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.deepEqual(start.blue.map((f) => f.maxHp), [5_000_000, 5_000_000]);
    const { battle } = server.game.players().find((p) => p.battle);
    assert.deepEqual(battle.drains, { red: false, blue: true }, 'quái giữ mỏ không bị rút phần trăm máu');
    assert.deepEqual(battle.teams.blue.map((f) => [f.traits, f.badges]), [[{}, []], [{}, []]], 'quái giữ mỏ không có thiên phú');
    assert.deepEqual(battle.teams.blue.map(({ base }) => [base.attack0, base.attack2, base.dodge]), [[777, 777, 3500], [777, 777, 3500]]);
    assert.deepEqual(server.game.warMap.yieldOf(pointAt(109), 2), { reward: { gold: 14 }, items: [] });
    assert.deepEqual(server.game.warMap.guards(pointAt(109), 1, 50).map(({ data, card }) => [data.startHp, card]), [[2_500_000, false], [2_500_000, true]], 'máu còn lại giữ theo phần trăm');
  });

  it('bỏ một mỏ đang có người giữ thì mỏ đó mất, mỏ khác không đổi mã', async () => {
    const call = await admin();
    const c = await player({ level: 65, war: { cleared: [101, 102, 103] } });
    assert.equal(await win(c, 102), true);
    assert.ok(holds()[102]);
    const village1 = now();
    village1.mines.splice(1, 1);
    assert.equal((await call('PUT', '/war1', village1)).code, 200);
    assert.deepEqual((await village(c)).map((p) => [p.id, p.before]), [[101, 0], [103, 101], [104, 103]]);
    assert.deepEqual(holds(), {});
    c.send(C2S.WAR_FIGHT, { id: 102 });
    c.send(C2S.WAR_MINES, {});
    await c.expect(S2C.WAR_MINES);
    assert.equal((await call('DELETE', '/war1')).event.value.mines.length, 4);
  });

  it('nhập sai thì chỉ đúng ô', async () => {
    const call = await admin();
    const bad = async (change) => {
      const value = now();
      change(value.mines);
      const { code, error } = await call('PUT', '/war1', value);
      return [code, error?.details[0].field];
    };
    assert.deepEqual(await bad((m) => { m[1].foes[0].who = 'quai:99999999'; }), [400, 'mines.1.foes.0.who']);
    assert.deepEqual(await bad((m) => { m[1].foes[0].who = 'toString:1'; }), [400, 'mines.1.foes.0.who']);
    assert.deepEqual(await bad((m) => { m[0].foes = []; }), [400, 'mines.0.foes']);
    assert.deepEqual(await bad((m) => { m[2].foes[0].hp = 0; }), [400, 'mines.2.foes.0.hp']);
    assert.deepEqual(await bad((m) => { m[2].level = 121; }), [400, 'mines.2.level']);
    assert.deepEqual(await bad((m) => { m[2].first = { reward: {}, items: [] }; }), [400, 'mines.2.first']);
    assert.deepEqual(await bad((m) => { m[3].no = 1; }), [400, 'mines.3.no']);
  });
});

describe('bảng xếp hạng cả server', () => {
  const page = async (c, rankid) => {
    c.send(C2S.ELITE_RANKS, { rankid });
    const r = new Reader(await c.expect(S2C.ELITE_RANKS));
    const list = r.list(() => ({ pos: r.int(), guid: r.str(), name: r.str(), param: r.int(), text: r.str(), value: r.int() }));
    return { list, rankid: r.int(), value: r.int(), place: r.int() };
  };

  it('có cả bot lẫn người chơi, xếp đúng thứ tự, báo hạng của mình', async () => {
    const strong = await player({ name: 'manhnhat', level: 120, war: {} });
    await strong.close();
    const c = await player();
    for (const id of [1, 2, 3]) {
      const { list, rankid, value, place } = await page(c, id);
      assert.deepEqual([list.length, rankid], [10, id]);
      assert.ok(list.every((e, i) => !i || list[i - 1].value >= e.value), `trang ${id}: ${list.map((e) => e.value)}`);
      assert.ok(list.some((e) => e.guid.startsWith('bot-')));
      if (id === 1) assert.deepEqual([value, list[0].value, place > 10], [60, 120, true]);
      if (id === 3) assert.deepEqual([value, place], [0, 0], 'chưa đấu trận nào thì chưa có hạng');
    }
  });

  it('người chơi đủ mạnh thì lên bảng, kể cả khi không ở trong game', async () => {
    const strong = await player({ name: 'manhnhat', level: 120 });
    await strong.close();
    await new Promise((r) => { setTimeout(r, 30); });
    sql("UPDATE characters SET arcana = 0 WHERE name = 'manhnhat'").run();
    sql("INSERT OR REPLACE INTO character_features VALUES (?, 'arena', ?)").run(saved('manhnhat').id, JSON.stringify({ points: 99_999, fights: 5 }));
    const c = await player();
    const { list } = await page(c, 3);
    assert.deepEqual([list[0].name, list[0].value], ['manhnhat', 99_999]);
    c.send(C2S.OTHER_ROLE, { name: 'manhnhat' });
    assert.equal(new Reader(await c.expect(S2C.OTHER_ROLE)).str(), 'manhnhat');
  });

  it('trang bang hội xếp theo tổng lực chiến', async () => {
    const { list, value } = await page(await player(), 4);
    assert.equal(value, 0);
    assert.ok(list.every((g) => g.param === 25 && Number(g.text) === g.value));
  });
});
