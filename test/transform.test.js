import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { FORM_CARD, MATE, VETERAN } from './fixtures.js';
import { Reader, readAllFighters, readRole } from './game-client.js';
import { newPlayer, reloadWith, saved } from './game-player.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'transform'").get().data);
const player = async ({ silver = 0, gold = 0, form = null, items = [] } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    sql('UPDATE characters SET level = 30, silver = ?, gold = ? WHERE id = ?').run(silver, gold, id);
    if (form) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'transform', ?)").run(id, JSON.stringify({ level: 1, exp: 0, points: 0, cards: {}, evolved: [], ownSkills: false, ...form }));
    items.forEach((item) => sql("INSERT INTO items (character_id, item_id, count) VALUES (?, ?, 3)").run(id, item));
  });
const base = async (c, cmd, data = {}) => {
  c.send(cmd, data);
  const r = new Reader(await c.expect(S2C.TRANSFORM_BASE));
  const [exp, , points, , level] = Array.from({ length: 6 }, () => r.int());
  return { exp, points, level };
};
const look = async (c) => {
  const r = new Reader(await c.expect(S2C.OBJECT_CHANGE));
  r.int(); r.str(); r.byte(); r.byte(); r.int(); r.int();
  return r.int();
};
/** Gửi lệnh mà server phải bỏ qua. */
const ignored = async (c, cmd, data) => {
  c.send(cmd, data);
  c.send(C2S.TRANSFORMS);
  await c.expect(S2C.TRANSFORMS);
  assert.ok(!c.inbox.some((m) => m.cmd === S2C.OBJECT_CHANGE));
};

describe('biến hình', () => {
  it('mua sức mạnh, luyện từng điểm và lên cấp; chỉ số nhân vật chính tăng', async () => {
    const c = await player({ gold: 100 });
    const plain = readRole(c.role).fighters[0].hp;
    assert.deepEqual(await base(c, C2S.TRANSFORM_BUY, { type: 1 }), { exp: 0, points: 1000, level: 1 });
    assert.equal(saved('naruto').gold, 0);
    assert.deepEqual(await base(c, C2S.TRANSFORM_TRAIN, { type: 1 }), { exp: 1, points: 999, level: 1 });
    assert.deepEqual(await base(c, C2S.TRANSFORM_LEVEL_UP, { type: 1, isuseyuanbao: false }), { exp: 0, points: 990, level: 2 });
    assert.deepEqual((await c.json(S2C.TRANSFORM_BONUS)).properties[0], { t: 3, c: 1000 });
    assert.deepEqual(await base(c, C2S.TRANSFORM_LEVEL_UP, { type: 1, isuseyuanbao: false }), { exp: 0, points: 949, level: 3 });
    const again = await reloadWith(c, 'naruto', () => {});
    assert.equal(readRole(again.role).fighters[0].hp, plain + 2000);
  });

  it('chưa đủ cấp hoặc thiếu bạc thì không biến được', async () => {
    const c = await player({ silver: 5000 });
    await ignored(c, C2S.TRANSFORM_USE, { type: 1, app: 5002 });
    const poor = await reloadWith(c, 'naruto', (id) => {
      sql("INSERT OR REPLACE INTO character_features VALUES (?, 'transform', ?)").run(id, JSON.stringify({ ...{ exp: 0, points: 0, cards: {}, evolved: [], ownSkills: false }, level: 2 }));
      sql('UPDATE characters SET silver = 10 WHERE id = ?').run(id);
    });
    await ignored(poor, C2S.TRANSFORM_USE, { type: 1, app: 5002 });
  });

  it('biến hình tốn bạc, đổi hình trên bản đồ; vào lại vẫn còn', async () => {
    const c = await player({ silver: 5000, form: { level: 2 } });
    c.send(C2S.TRANSFORM_USE, { type: 1, app: 5002 });
    assert.equal(await look(c), 500);
    const [main] = readAllFighters(await c.expect(S2C.ALL_FIGHTERS));
    assert.deepEqual([main.id, main.appr], [1, 500], 'bảng Nhân vật đổi ngay lúc biến hình');
    assert.equal(saved('naruto').silver, 4000);
    assert.equal(sql('SELECT boost_id FROM character_boosts').get().boost_id, 5070);
    const again = await reloadWith(c, 'naruto', () => {});
    const role = readRole(again.role);
    assert.deepEqual([role.appr, role.fighters[0].appr], [500, 500], 'thanh trạng thái và bảng Nhân vật');
  });

  it('hủy biến hình thì bản đồ và bảng Nhân vật về lại hình gốc', async () => {
    const c = await player({ silver: 5000, form: { level: 2 } });
    const { appr } = readRole(c.role);
    c.send(C2S.TRANSFORM_USE, { type: 1, app: 5002 });
    assert.equal(await look(c), 500);
    await c.expect(S2C.ALL_FIGHTERS);
    c.send(C2S.CLEAR_BOOST, { id: 5070 });
    assert.equal(await look(c), appr);
    assert.equal(readAllFighters(await c.expect(S2C.ALL_FIGHTERS))[0].appr, appr);
  });

  it('hình Akatsuki cần thẻ; tiến hóa thì dùng mãi mãi', async () => {
    const c = await player({ gold: 100, items: [FORM_CARD] });
    await ignored(c, C2S.TRANSFORM_USE, { type: 1, app: 5033 });
    const { id } = sql('SELECT id FROM items WHERE item_id = ?').get(FORM_CARD);
    c.send(C2S.USE_ITEM, { guid: `item-${id}` });
    assert.equal(await look(c), 500);
    assert.deepEqual(state().cards, { 5033: 1 });
    c.send(C2S.TRANSFORM_EVOLVE, { appr: 5033 });
    await c.expect(S2C.TRANSFORM_EVOLVED);
    assert.deepEqual([state().cards, state().evolved, saved('naruto').gold], [{ 5033: 0 }, [5033], 100]);
    assert.equal(sql('SELECT boost_id FROM character_boosts').get().boost_id, 5073);
    c.send(C2S.TRANSFORMS);
    const r = new Reader(await c.expect(S2C.TRANSFORMS));
    for (let i = 0; i < 6; i += 1) r.int();
    assert.deepEqual([r.list(() => [r.int(), r.int()]), r.list(() => [r.int(), r.int()])], [[[5033, 0]], [[5033, 1]]]);
  });

  it('hình đã tiến hóa không bao giờ hết hạn, hình thường thì có', async () => {
    const boost = () => sql('SELECT boost_id, ends_at FROM character_boosts').get();
    const c = await player({ form: { evolved: [5033] } });
    const wear = (id) => async (character) => { sql('DELETE FROM character_boosts').run(); sql('INSERT INTO character_boosts VALUES (?, ?, ?)').run(character, id, Date.now() - 1000); };
    const evolved = await reloadWith(c, 'naruto', wear(5073));
    assert.ok(boost()?.boost_id === 5073 && boost().ends_at > Date.now());
    assert.equal(readRole(evolved.role).appr, 500);
    const plain = await reloadWith(evolved, 'naruto', wear(5072));
    assert.notEqual(readRole(plain.role).appr, 500);
  });

  it('ra trận bằng chiêu của hình, trừ khi chọn giữ chiêu của mình', async () => {
    const { Transform } = await import('../src/game/transform.js');
    const forms = new Map([[MATE, { appr: 500, slots: [9] }], [VETERAN, {}]]);
    const boosts = { active: [{ id: 1 }], data: new Map([[1, { effects: [{ type: 20001, value: MATE }] }]]) };
    const session = { game: { data: { ninjas: forms, transforms: { levels: [], forms: new Map() } } }, features: { get: (_, state) => state, set() {} }, team: { boosts } };
    const t = new Transform(session);
    assert.deepEqual(t.fighter({ slots: [1] }), { appr: 500, slots: [9] });
    t.useFormSkills({ useskill: false });
    assert.deepEqual(t.fighter({ slots: [1] }), { appr: 500, slots: [1] });
    boosts.active = [];
    assert.deepEqual(t.fighter({ slots: [1] }), {});
  });
});
