import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { S2C } from '../src/game/commands.js';
import { ITEM } from '../src/game/data/tables.js';
import { MAX_LEVEL } from '../src/game/formulas.js';
import * as User from '../src/models/user.model.js';
import { ELITE_MATE, MATE, MATE_NEXT, VETERAN } from './fixtures.js';
import { readAllFighters } from './game-client.js';
import { newPlayer, saved, server, session } from './game-player.js';

const SWORD = 100105; // vũ khí có trong dữ liệu giả, xem fixtures.js
const HERO = { name: 'Hokage', school: 1, sex: 1 };
const sum = (list) => list.reduce((a, b) => a + b, 0);

async function admin() {
  const { user, token } = await server.app.signUp('admin');
  User.setRole(user.id, 'admin');
  return (id) => async (method, path = '', body = undefined) => {
    const { status, body: data } = await server.app.api(method, `/admin/users/${id}${path}?power`, { token, body });
    return { code: status, ...data, of: (fighter) => data?.power?.members.find((m) => m.id === fighter) };
  };
}
/** Nhân vật không ở trong game. mates: những nhẫn giả có sẵn, cũng là đội hình. */
async function hero({ level = 60, mates = [] } = {}) {
  const of = await admin();
  const { user } = await server.app.signUp('naruto');
  const edit = of(user.id);
  await edit('POST', '/character', HERO);
  await edit('PATCH', '/character', { level });
  if (mates.length) {
    await edit('POST', '/ninjas', { ids: mates });
    await edit('PUT', '/formation', { slots: [1, ...mates, 0, 0].slice(0, 3) });
  }
  return edit;
}
const feature = (name) => JSON.parse(sql('SELECT data FROM character_features WHERE feature = ?').get(name).data);

describe('trang quản lý: xem sức mạnh', () => {
  it('chỉ gửi kèm khi được hỏi, và người thường không xem được', async () => {
    const edit = await hero({ mates: [MATE] });
    const { power, character } = await edit('GET');
    assert.deepEqual([power.level, power.members.map((m) => m.id), power.score > 0], [60, [1, MATE], true]);
    assert.equal(character.power, undefined);
    const { token, user } = await server.app.signUp('sasuke');
    for (const [method, path] of [['PUT', '/power'], ['POST', '/power'], ['PUT', '/power/1'], ['POST', '/pets'], ['POST', '/boosts']]) {
      assert.equal((await server.app.api(method, `/admin/users/${user.id}${path}`, { token, body: {} })).status, 403, path);
    }
  });

  it('ghi mỗi hệ thống góp bao nhiêu lực chiến', async () => {
    const edit = await hero();
    const before = (await edit('GET')).of(1);
    assert.equal(sum(Object.values(before.shares)), 0);
    const after = (await edit('PUT', '/power/1', { foster: [300, 300, 300, 300] })).of(1);
    assert.equal(after.shares.foster, after.score - before.score);
    assert.deepEqual([after.shares.foster > 0, after.shares.gates], [true, 0]);
  });

  it('danh mục có đủ tên, hình và mức cao nhất của từng hệ thống', async () => {
    const { token, user } = await server.app.signUp('admin');
    User.setRole(user.id, 'admin');
    const { power } = (await server.app.api('GET', '/admin/catalog', { token })).body;
    assert.deepEqual([power.kekkei.maxLevel, power.kekkei.skills.length, power.gates.length, power.foster.length], [11, 9, 8, 4]);
    assert.deepEqual(power.gates[0], { name: 'Khai Môn', stat: 'Thủ', amounts: power.gates[0].amounts });
    assert.equal(power.gates[0].amounts.length, 12);
    assert.equal(power.bonds[0].text, 'Máu +5.000, Khống chế +0,09%');
    assert.match(power.pets[0].kinds[0].levels[0], /^Máu \+1\.000, Khống chế \+0,05%\nPhản kích: Máu \+18$/);
    assert.ok([...power.kekkei.skills, ...power.pets, ...power.boosts].every((x) => x.name && x.icon));
  });
});

describe('trang quản lý: sửa sức mạnh của một người', () => {
  it('huyết kế: không vượt số điểm và điều kiện, hạ cấp thì kỹ năng hạ theo', async () => {
    const edit = await hero({ mates: [MATE] });
    const all = (await edit('PUT', '/power/1', { kekkei: { level: 200, skills: 'all' } })).of(1).kekkei;
    assert.deepEqual([all.level, sum(all.skills)], [11, 11]);
    const less = (await edit('PUT', '/power/1', { kekkei: { level: 4 } })).of(1).kekkei;
    assert.deepEqual([less.level, sum(less.skills) <= 4, less.skills.every((s, i) => s <= all.skills[i])], [4, true, true]);
    const asked = (await edit('PUT', '/power/1', { kekkei: { level: 11, skills: [2, 0, 2, 0, 0, 0, 0, 0, 0] } })).of(1).kekkei;
    assert.deepEqual(asked.skills, [2, 0, 2, 0, 0, 0, 0, 0, 0]);
    const { of } = await edit('PUT', '/power/1', { kekkei: { skills: [0, 0, 2, 0, 0, 0, 0, 0, 0] } });
    assert.deepEqual([of(1).kekkei.skills[2], of(MATE).kekkei.level], [0, 0], 'kỹ năng phụ cần kỹ năng chính; người khác không đổi');
  });

  it('bát môn và bồi dưỡng', async () => {
    const edit = await hero({ level: 40, mates: [MATE] });
    const { of } = await edit('PUT', `/power/${MATE}`, { gates: [12, 1, 0, 0, 0, 0, 0, 3], foster: [9999, 7, 0, 1] });
    assert.deepEqual([of(MATE).gates, of(MATE).foster, of(1).gates], [[12, 1, 0, 0, 0, 0, 0, 3], [200, 7, 0, 1], Array(8).fill(0)]);
    assert.deepEqual(feature('gates').gates[MATE], { 0: [11, 0], 1: [0, 0], 7: [2, 0] });
    for (const body of [{ gates: [13, 0, 0, 0, 0, 0, 0, 0] }, { gates: [1] }, { foster: [-1, 0, 0, 0] }, { kekkei: { skills: 'nhiều' } }]) assert.equal((await edit('PUT', '/power/1', body)).code, 400, JSON.stringify(body));
    assert.equal((await edit('PUT', `/power/${VETERAN}`, { foster: [1, 1, 1, 1] })).code, 404, 'người chưa có');
  });

  it('ràng buộc: thiếu người thì không gắn được, gắn cho người này thì gỡ khỏi người kia', async () => {
    const edit = await hero({ mates: [MATE] });
    const refused = await edit('PUT', '/power/1', { bonds: [2, -1, -1] });
    assert.deepEqual([refused.code, refused.error.code], [409, 'BOND_LACKING']);
    await edit('PUT', '/power/1', { bonds: [1, 0, -1] });
    const { of, power } = await edit('PUT', `/power/${MATE}`, { bonds: [0, 1, -1] });
    assert.deepEqual([of(1).bonds, of(MATE).bonds], [[0, 0, -1], [0, 1, -1]]);
    assert.deepEqual([power.lacking[1], power.lacking[2]], [[], [ELITE_MATE]]);
    assert.ok(of(MATE).shares.bonds > 0 && of(1).shares.bonds === 0);
    for (const bonds of [[-1, 0, 0], [1, 1, 0]]) assert.equal((await edit('PUT', '/power/1', { bonds })).code, 400);
  });

  it('thiên phú: thêm người còn thiếu, nâng bậc và huyết kế cho đủ', async () => {
    const edit = await hero({ mates: [ELITE_MATE] });
    const talent = (await edit('GET')).of(ELITE_MATE).talents.find((t) => t.id === 4002);
    assert.equal(talent.on, false);
    const { character, of, off } = await edit('POST', `/power/${ELITE_MATE}/talents`);
    assert.deepEqual([off, of(ELITE_MATE).talents.every((t) => t.on), of(ELITE_MATE).kekkei.level], [0, true, 2]);
    assert.ok(character.ninjas.includes(MATE_NEXT), 'người còn thiếu được thêm và nâng tới đúng bậc');
  });
});

describe('trang quản lý: linh thú, bùa, biến hình, đấu trường', () => {
  it('thêm, giao, đổi sao, bỏ linh thú', async () => {
    const edit = await hero({ mates: [MATE] });
    const [pet] = (await edit('POST', '/pets', { kind: 20_005, level: 9, wearer: 1 })).power.pets;
    assert.deepEqual([pet.kind, pet.level, pet.wearer], [20_005, 3, 1], 'cấp không vượt mức của loài');
    const moved = await edit('PUT', `/power/${MATE}`, { pet: pet.id });
    assert.deepEqual([moved.of(1).pet, moved.of(MATE).pet, moved.power.pets[0].wearer], [0, pet.id, MATE]);
    const changed = (await edit('PATCH', `/pets/${pet.id}`, { kind: 20_002, level: 2 })).power.pets[0];
    assert.deepEqual([changed.kind, changed.level, changed.wearer], [20_002, 2, MATE]);
    assert.deepEqual((await edit('DELETE', `/pets/${pet.id}`)).power.pets, []);
    for (const [method, path, body] of [['DELETE', `/pets/${pet.id}`], ['PATCH', '/pets/77', { level: 1 }], ['POST', '/pets', { kind: 5, level: 1 }], ['PUT', '/power/1', { pet: 77 }]]) assert.equal((await edit(method, path, body)).code, 404, path);
  });

  it('chuồng đầy thì báo', async () => {
    const edit = await hero();
    let last;
    for (let i = 0; i < 41; i += 1) last = await edit('POST', '/pets', { kind: 1001, level: 1 });
    assert.deepEqual([last.code, last.error.code], [409, 'PETS_FULL']);
  });

  it('bùa cộng cho cả đội và bỏ được', async () => {
    const edit = await hero();
    const { boosts } = server.game.catalog.power;
    const boost = boosts.find((b) => /Máu|Công/.test(b.text));
    const { power, of } = await edit('POST', '/boosts', { id: boost.id });
    assert.deepEqual([power.boosts.map((b) => b.id), of(1).shares.boosts > 0], [[boost.id], true]);
    assert.deepEqual((await edit('DELETE', `/boosts/${boost.id}`)).power.boosts, []);
    assert.equal((await edit('DELETE', `/boosts/${boost.id}`)).code, 404);
    assert.equal((await edit('POST', '/boosts', { id: 999_999 })).code, 404);
  });

  it('biến hình, năng lượng bát môn và điểm đấu trường', async () => {
    const edit = await hero();
    const [form] = server.game.catalog.power.transform.forms;
    const { power, character } = await edit('PUT', '/power', { chakra: 5000, shards: 12, transform: { level: 2, points: 34 }, form: form.appr, arena: 6500 });
    assert.deepEqual([power.stock, power.transform], [{ chakra: 5000, shards: 12 }, { level: 2, points: 34, evolved: [], form: form.appr }]);
    assert.deepEqual([power.arena.points, power.boosts, character.level], [6500, [], 60], 'hình đang mang không lẫn vào danh sách bùa');
    const evolved = (await edit('PUT', '/power', { transform: { evolved: [form.appr, 31_337] } })).power.transform;
    assert.deepEqual([evolved.evolved, evolved.form], [[form.appr], form.appr]);
    const { upgradeBoost } = server.game.data.transforms.forms.get(form.appr);
    assert.deepEqual(sql('SELECT boost_id FROM character_boosts').all().map((b) => b.boost_id), [upgradeBoost], 'hình đang mang đổi sang bản tiến hóa');
    assert.equal((await edit('PUT', '/power', { form: 0 })).power.transform.form, 0);
    assert.equal((await edit('PUT', '/power', { form: 31_337 })).code, 404);
  });
});

describe('trang quản lý: trang bị và ngọc', () => {
  const gemIds = (family) => [...server.game.data.items.values()].filter((i) => i.type === ITEM.GEM && i.family === family).map((i) => i.id);
  const wornBy = ({ character }, id) => character.items.filter((e) => e.place === 'worn' && e.wearer === id);

  it('mặc món mới, đính ngọc, tháo ra', async () => {
    const edit = await hero({ mates: [MATE] });
    const [sword] = wornBy(await edit('POST', '/items', { itemId: SWORD, count: 1, level: 30, quality: 20, wearer: MATE }), MATE);
    assert.deepEqual([sword.itemId, sword.level, sword.quality], [SWORD, 30, 20]);
    const { sockets } = server.game.data.items.get(SWORD);
    const families = [...new Set([...server.game.data.items.values()].filter((i) => i.type === ITEM.GEM).map((i) => i.family))];
    const gems = families.slice(0, sockets).map((f) => gemIds(f)[0]);
    const set = await edit('PATCH', `/items/${sword.id}`, { level: 40, gems });
    assert.deepEqual([wornBy(set, MATE)[0].gems, wornBy(set, MATE)[0].level], [gems, 40]);
    assert.equal((await edit('PATCH', `/items/${sword.id}`, { gems: [gems[0], gems[0]] })).code, 400, 'mỗi loại một viên');
    assert.equal((await edit('PATCH', `/items/${sword.id}`, { gems: [SWORD] })).code, 404);
    const off = await edit('PATCH', `/items/${sword.id}`, { wearer: 0 });
    assert.deepEqual([wornBy(off, MATE), off.character.items.find((e) => e.id === sword.id).place], [[], 'bag']);
    assert.equal(wornBy(await edit('PATCH', `/items/${sword.id}`, { wearer: 1 }), 1).length, 1);
    assert.equal((await edit('PATCH', `/items/${sword.id}`, { wearer: VETERAN })).code, 404);
  });

  it('không mặc được món vượt cấp', async () => {
    const edit = await hero({ level: 1 });
    const high = [...server.game.data.items.values()].find((i) => i.type === ITEM.EQUIP && i.useLevel > 1);
    const { code, error } = await edit('POST', '/items', { itemId: high.id, count: 1, wearer: 1 });
    assert.deepEqual([code, error.code], [409, 'LOW_LEVEL']);
  });

  it('bộ mạnh nhất: thay món yếu, món cũ về túi, lực chiến không giảm', async () => {
    const edit = await hero({ level: MAX_LEVEL });
    const weak = [...server.game.data.items.values()].filter((i) => i.type === ITEM.EQUIP).sort((a, b) => a.useLevel - b.useLevel)[0];
    const start = await edit('POST', '/items', { itemId: weak.id, count: 1, wearer: 1 });
    const kept = await edit('POST', '/power', { goal: 'max', systems: ['gear'], who: 1 });
    assert.ok(wornBy(kept, 1).some((e) => e.itemId === weak.id && e.level === MAX_LEVEL), 'nâng tối đa thì giữ món đang mặc');
    const best = await edit('POST', '/power', { goal: 'best', systems: ['gear'], who: 1 });
    assert.ok(best.of(1).score >= kept.of(1).score && kept.of(1).score > start.of(1).score);
    const bare = await edit('POST', '/power', { goal: 'none', systems: ['gear'], who: 1 });
    assert.ok(wornBy(bare, 1).every((e) => e.level === 0 && !e.gems.length));
  });
});

describe('trang quản lý: nâng hết mức', () => {
  it('cả đội: mọi hệ thống lên mức cao nhất, rồi về 0 mà cấp vẫn giữ', async () => {
    const edit = await hero({ level: 10, mates: [MATE, ELITE_MATE] });
    const top = await edit('POST', '/power', { goal: 'max' });
    const { recruitable, data } = server.game;
    assert.deepEqual([top.code, top.power.level], [200, MAX_LEVEL]);
    assert.deepEqual(top.character.ninjas.toSorted(), [MATE, ELITE_MATE].map((id) => recruitable.stepsFrom(id).findLast(recruitable.canUse)).toSorted());
    for (const m of top.power.members) {
      assert.deepEqual([m.kekkei.level, m.gates, m.foster], [11, Array(8).fill(12), Array(4).fill(MAX_LEVEL * 5)], `người ${m.id}`);
      assert.ok(m.pet && m.shares.gear > 0, `người ${m.id} có thú và đồ`);
    }
    assert.deepEqual([top.character.skills.map((s) => s.level), top.power.transform.level], [[10, 10, 10, 10], data.transforms.levels.length]);
    assert.deepEqual(top.power.members.flatMap((m) => m.bonds).filter((b) => b > 0).toSorted(), [1, 2], 'mỗi ràng buộc một người');
    const again = await edit('POST', '/power', { goal: 'max' });
    assert.deepEqual([again.power.score, again.power.pets.length], [top.power.score, top.power.pets.length], 'bấm lần nữa không đổi gì');

    const zero = await edit('POST', '/power', { goal: 'none' });
    assert.deepEqual([zero.power.level, zero.character.ninjas.toSorted(), zero.power.transform.level], [MAX_LEVEL, [MATE, ELITE_MATE].toSorted(), 1]);
    assert.ok(zero.power.members.every((m) => m.kekkei.level === 0 && !sum(m.gates) && !sum(m.foster) && !m.pet));
  });

  it('một người: người khác giữ nguyên, thăng hạng xong vẫn đúng người đó', async () => {
    const edit = await hero({ level: 80, mates: [MATE, ELITE_MATE] });
    const { who, of, power, character } = await edit('POST', '/power', { goal: 'max', who: MATE });
    assert.equal(server.game.recruitable.familyOf(who), MATE);
    assert.deepEqual([of(who).kekkei.level, sum(of(1).gates), of(ELITE_MATE).kekkei.level, power.level, character.skills[0].level], [11, 0, 0, 80, 1]);
    assert.equal((await edit('POST', '/power', { goal: 'max', systems: ['kekkei'], who: 1 })).of(1).kekkei.level, 11);
    for (const body of [{ goal: 'nhiều' }, { goal: 'max', systems: ['bay'] }, { goal: 'max', systems: [] }]) assert.equal((await edit('POST', '/power', body)).code, 400);
    assert.equal((await edit('POST', '/power', { goal: 'max', who: VETERAN })).code, 404);
  });

  it('người đang chơi thấy ngay trong game', async () => {
    const of = await admin();
    const c = await newPlayer('naruto');
    const edit = of(saved('naruto').owner_id);
    const hp = session().team.members[0].stats.hp;
    await edit('PATCH', '/character', { level: 60 });
    const { power } = await edit('PUT', '/power/1', { kekkei: { level: 11, skills: 'all' }, gates: [3, 0, 0, 0, 0, 0, 0, 0], foster: [50, 50, 50, 50] });
    for (const cmd of [S2C.KEKKEI_INFO, S2C.GATE_RESOURCES, S2C.PETS, S2C.BONDS]) assert.ok(c.history.some((m) => m.cmd === cmd), `thiếu gói ${cmd}`);
    const [main] = readAllFighters(c.history.findLast((m) => m.cmd === S2C.ALL_FIGHTERS).body);
    assert.deepEqual([main.maxHp ?? main.hp, power.members[0].stats.hp > hp], [power.members[0].stats.hp, true]);
    assert.deepEqual([session().kekkei.levelOf(1), session().gates.ranksOf(1)[0]], [11, 3], 'sửa ngay trên phiên đang chơi');
  });
});
