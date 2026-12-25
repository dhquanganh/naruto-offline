import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { FRUIT, feedPrice } from '../src/game/pets.js';
import { MATE, MATE_NEXT, PET_SHARD } from './fixtures.js';
import { Reader, readBattle, readObject, readRole } from './game-client.js';
import { newPlayer, reloadWith, saved, server, session } from './game-player.js';

const CONTRACT = 295_034;
const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'pets'").get().data);
const player = async ({ items = {}, pets = [], mate = false, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const [item, count] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), count);
    if (mate) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, MATE);
    if (pets.length) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'pets', ?)").run(id, JSON.stringify({ serial: 9, list: pets.map((p, i) => ({ uid: i + 1, kind: 1001, level: 1, exp: 0, fed: 0, owner: 0, ...p })) }));
  });
const count = (item) => sql('SELECT count FROM items WHERE item_id = ?').get(item)?.count ?? 0;
const guidOfItem = (item) => `item-${sql('SELECT id FROM items WHERE item_id = ?').get(item).id}`;
const props = (r) => r.list(() => ({ type: r.int(), value: r.int() }));
const readPet = (r) => ({
  guid: r.str(), kind: r.int(), name: r.str(), appr: r.int(), quality: r.int(), level: r.int(), exp: r.int(), maxExp: r.int(), wearer: r.int(), props: props(r),
  max: r.int(), next: r.int(), need: r.int(), nextProps: props(r), fed: r.int(), sellType: r.int(), price: r.int(), skills: r.list(() => [r.int(), r.str(), r.int(), r.int(), r.int()]),
});
const list = (body) => { const r = new Reader(body); return r.list(() => readPet(r)); };
const last = (c, cmd) => c.history.findLast((m) => m.cmd === cmd).body;
/** Gửi lệnh, đợi server làm xong, trả về danh sách linh thú mới nhất. */
const act = async (c, cmd, data) => {
  c.send(cmd, data);
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
  return list(last(c, S2C.PETS));
};
const hpOf = (c, id) => readRole(c.role).fighters.find((f) => f.id === id).hp;

describe('linh thú', () => {
  it('đủ tinh linh thì ghép thành khế ước, dùng khế ước gọi ra linh thú 1-5 sao', async () => {
    const c = await player({ items: { [CONTRACT]: 1 } });
    const pets = await act(c, C2S.USE_ITEM, { guid: guidOfItem(CONTRACT) });
    assert.equal(pets.length, 1);
    assert.ok(pets[0].kind >= 1001 && pets[0].kind <= 1005);
    assert.deepEqual([pets[0].level, pets[0].max, pets[0].skills[0].slice(0, 2), count(CONTRACT)], [1, 3, [1001, 'Phản kích'], 0]);
    assert.ok(PET_SHARD);
  });

  it('cho một nhẫn giả mang thì người đó tăng chỉ số; thú của nhân vật chính đi theo trên bản đồ', async () => {
    const c = await player({ mate: true, pets: [{}, { kind: 20_005, level: 2 }] });
    const before = [hpOf(c, 1), hpOf(c, MATE)];
    await act(c, C2S.PET_BIND, { guid: 'pet-1', fightid: 1 });
    const bound = await act(c, C2S.PET_BIND, { guid: 'pet-2', fightid: MATE });
    assert.deepEqual(bound.map((p) => p.wearer), [1, MATE]);
    const again = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual([hpOf(again, 1) - before[0], hpOf(again, MATE) - before[1]], [1018, Math.round(2018 * 1.1)]); // đồng đội mẫu có thiên phú máu +10%
    assert.deepEqual([again.self.pet, again.self.petappr, again.self.petlevel], [true, 10002, 1]);
    const swapped = await act(again, C2S.PET_BIND, { guid: 'pet-2', fightid: 1 });
    assert.deepEqual(swapped.map((p) => p.wearer), [0, 1], 'mỗi người một linh thú');
    assert.deepEqual((await act(again, C2S.PET_UNBIND, { guid: 'pet-2' })).map((p) => p.wearer), [0, 0]);
  });

  it('bảng Nhân vật ghi đúng loài và cấp; ra trận thì thú đứng cạnh chủ, loài không có hình thì thôi', async () => {
    const c = await player({ mate: true, pets: [{ kind: 20_005, level: 3, owner: 1 }, { owner: MATE }] });
    const fighters = readRole(c.role).fighters;
    assert.deepEqual([1, MATE].map((id) => fighters.find((f) => f.id === id)).map((f) => [f.pet, f.petKind, f.petLevel]), [['pet-1', 20_005, 3], ['pet-2', 1001, 1]]);
    const [main, mate] = session().team.battleSpecs({ ids: [1, MATE] });
    assert.deepEqual([main.pet.id, main.pet.level, main.pet.appr, mate.pet], [20_005, 3, 50_000, null]);
    assert.ok(Math.abs(main.traits.self.controlHit - 0.0005) < 1e-9, 'thuộc tính 1101 tính trên 10.000');
    session().fight({ foes: [{ data: session().team.battleSpecs({ ids: [MATE] })[0], ready: true }], background: '7', spoils: () => ({ reward: {}, items: [] }), won() {} });
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.deepEqual([start.red[0].pet.id, start.red[0].pet.props, start.blue[0].pet], [20_005, [[3, 3000], [1101, 5]], undefined]);
  });

  it('vĩ thú thiếu hình thì mượn của con cùng số đuôi, con khác thì không', () => {
    const { art } = server.game;
    assert.deepEqual([50_000, 11_012, 11_013, 10_002].map(art.canShowPet), [true, true, false, false]);
    assert.ok(Buffer.isBuffer(art.petFile(11_012, 'd04.swf')));
    assert.deepEqual([art.petFile(10_002, 'd04.swf'), art.isPet(10_002), art.isPet(500)], [null, true, false]);
  });

  it('nút cạnh ảnh đại diện cất thú đi rồi thả ra, chỉ số không đổi, và được nhớ', async () => {
    const c = await player({ pets: [{ owner: 1 }] });
    const shown = () => readObject(c.history.findLast((m) => m.cmd === S2C.OBJECT_CHANGE).body).pet;
    const hp = session().team.members[0].stats.hp;
    await act(c, C2S.PET_SHOW, { show: false });
    assert.deepEqual([shown(), session().team.members[0].stats.hp], [null, hp]);
    const again = await reloadWith(c, 'naruto', () => {});
    assert.equal(again.self.pet, false);
    again.send(C2S.PET_SHOW, { show: true });
    assert.deepEqual(readObject(await again.expect(S2C.OBJECT_CHANGE)).pet.ids, [10_002, 1001, 1]);
  });

  it('nhẫn giả thăng cấp thì linh thú vẫn theo', async () => {
    const c = await player({ mate: true, pets: [{ owner: MATE }] });
    const again = await reloadWith(c, 'naruto', (id) => sql('UPDATE character_ninjas SET ninja_id = ? WHERE character_id = ?').run(MATE_NEXT, id));
    assert.equal(list(last(again, S2C.PETS))[0].wearer, MATE_NEXT);
  });

  it('chưa đủ cấp thì không mang được', async () => {
    const c = await player({ level: 49, pets: [{}] });
    assert.equal((await act(c, C2S.PET_BIND, { guid: 'pet-1', fightid: 1 }))[0].wearer, 0);
  });

  it('nuôi bằng quả tới cấp tối đa; hạ cấp trả lại 80% số quả', async () => {
    const c = await player({ items: { [FRUIT]: 50 }, pets: [{}] });
    c.send(C2S.PET_FAST, { guid: 'pet-1' });
    await c.expect(S2C.PET_FAST_STOPPED);
    const r = new Reader(last(c, S2C.PET_TRAINED));
    r.int();
    assert.ok(r.int() >= 10);
    assert.equal(r.bool(), true);
    assert.equal(readPet(r).level, 3);
    const eaten = 50 - count(FRUIT);
    assert.ok(eaten >= 1 && eaten <= 5);
    const [pet] = await act(c, C2S.PET_DOWNGRADE, { guid: 'pet-1' });
    assert.deepEqual([pet.level, pet.exp, count(FRUIT)], [1, 0, 50 - eaten + Math.floor(eaten * 0.8)]);
    assert.deepEqual([feedPrice(0), feedPrice(5), feedPrice(999)], [5, 10, 50]);
  });

  it('tẩy luyện sao tốn khế ước cùng loài, chỉ đổi khi chọn giữ', async () => {
    const c = await player({ items: { [CONTRACT]: 1 }, pets: [{ level: 2 }] });
    c.send(C2S.PET_STAR_COST, { guid: 'pet-1' });
    assert.equal(new Reader(await c.expect(S2C.PET_STAR_COST)).int(), CONTRACT);
    c.send(C2S.PET_STAR_ROLL, { guid: 'pet-1' });
    const rolled = readPet(new Reader(await c.expect(S2C.PET_STAR_ROLLED)));
    assert.deepEqual([state().list[0].kind, rolled.level, count(CONTRACT)], [1001, 2, 0]);
    c.send(C2S.PET_STAR_KEEP, { guid: 'pet-1' });
    await c.expect(S2C.PET_STAR_KEPT);
    assert.equal(state().list[0].kind, rolled.kind);
  });

  it('bán linh thú không ai mang', async () => {
    const c = await player({ pets: [{ owner: 1 }, {}] });
    await act(c, C2S.PET_SELL, { guid: 'pet-1' });
    const left = await act(c, C2S.PET_SELL, { guid: 'pet-2' });
    assert.deepEqual([left.map((p) => p.guid), saved('naruto').silver], [['pet-1'], 700]);
  });
});
