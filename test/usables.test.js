import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { wornEffects } from '../src/game/equipment.js';
import { openItem } from '../src/game/loot.js';
import { awardObject } from '../src/game/messages.js';
import { isHireCard } from '../src/game/usables.js';
import { ELITE_MATE, FORM_CARD, MATE, MATE_CARD, PET_CARD } from './fixtures.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const player = async (items, columns = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const item of items) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, 3)').run(id, item);
  });
const count = (item) => sql('SELECT count FROM items WHERE item_id = ?').get(item)?.count ?? 0;
const use = (c, item) => c.send(C2S.USE_ITEM, { guid: `item-${sql('SELECT id FROM items WHERE item_id = ?').get(item).id}` });
/** Đợi server xử lý xong mọi lệnh đã gửi. */
const done = async (c) => {
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
};

describe('vật phẩm có tác dụng riêng', () => {
  it('mì ramen hồi tinh lực, thẻ VIP cộng kinh nghiệm VIP', async () => {
    const c = await player([260_031, 1998], { vigour: 20 });
    use(c, 260_031);
    use(c, 1998);
    await done(c);
    assert.deepEqual([saved('naruto').vigour, count(260_031), count(1998)], [70, 2, 2]);
    assert.ok(saved('naruto').vip_exp >= 100);
  });

  it('rượu gạo hồi máu chiến dịch, đầy máu thì không mất rượu', async () => {
    const c = await player([250_016]);
    sql('UPDATE items SET count = 9 WHERE item_id = 250016').run();
    const again = await reloadWith(c, 'naruto', () => {});
    for (let i = 0; i < 5; i += 1) use(again, 250_016); // máu đầy sau nhiều nhất bốn bình
    await again.json(S2C.MESSAGE_BOX);
    assert.ok(count(250_016) >= 5 && count(250_016) < 9);
  });

  it('món ăn kinh nghiệm cho đúng lượng ghi trong mô tả, có giới hạn mỗi ngày và cấp', async () => {
    const c = await player([250_801], { level: 50 });
    sql('UPDATE items SET count = 9 WHERE item_id = 250801').run();
    let again = await reloadWith(c, 'naruto', () => {});
    for (let i = 0; i < 6; i += 1) use(again, 250_801);
    await done(again);
    assert.deepEqual([saved('naruto').level, saved('naruto').exp, count(250_801)], [50, 15_000_000, 4], 'năm quả mỗi ngày, mỗi quả ba triệu');
    again = await reloadWith(again, 'naruto', (id) => sql('UPDATE characters SET level = 61 WHERE id = ?').run(id));
    use(again, 250_801);
    await done(again);
    assert.equal(count(250_801), 4, 'quá cấp 60 thì hết tác dụng');

    const open = (id, level) => openItem({ id, useLevel: 1 }, level, server.game.data);
    const facts = (id, level) => { const { reward, daily, vip } = open(id, level); return [reward.exp, daily, vip]; };
    assert.deepEqual([facts(250_802, 60), facts(250_803, 85), facts(250_804, 90), facts(250_805, 100), facts(250_806, 120)],
      [[8e6, 4, 0], [4e7, 3, 0], [8e7, 2, 0], [1e8, 1, 4], [2e8, 1, 7]]);
    assert.equal(awardObject({ exp: 5e9 }, [], () => null).exp, 2 ** 31 - 1, 'client chỉ đọc được số 32 bit');
  });

  it('gói biến hình tốn phiếu; thiếu tiền thì giữ nguyên gói', async () => {
    const c = await player([269_951], { gift: 2 });
    use(c, 269_951);
    await c.expect(S2C.TRANSFORM_BASE);
    await done(c);
    assert.deepEqual([saved('naruto').gift, count(269_951)], [0, 2]);
    use(c, 269_951);
    await c.json(S2C.MESSAGE_BOX);
    assert.equal(count(269_951), 2);
  });

  it('mặt nạ biến thân không mở được, chỉ để đổi thẻ ở cửa hàng', async () => {
    const c = await player([269_950]);
    use(c, 269_950);
    assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /Biến hình/);
    assert.equal(count(269_950), 3);
  });

  it('gói VIP đòi cấp VIP và mỗi ngày một lần', async () => {
    const poor = await player([259_504]);
    use(poor, 259_504);
    await poor.json(S2C.MESSAGE_BOX);
    assert.equal(count(259_504), 3);
    const c = await reloadWith(poor, 'naruto', (id) => sql('UPDATE characters SET vip_exp = 9999999 WHERE id = ?').run(id));
    use(c, 259_504);
    use(c, 259_504);
    await done(c);
    assert.equal(count(259_504), 2);
  });

  it('thẻ triệu hồi cho thú đi theo, vào lại vẫn còn', async () => {
    const c = await player([PET_CARD]);
    use(c, PET_CARD);
    await c.expect(S2C.OBJECT_CHANGE);
    const again = await reloadWith(c, 'naruto', () => {});
    assert.deepEqual([again.self.pet, again.self.petname, again.self.petappr], [true, 'Akamaru', 10002]);
  });

  it('thẻ chiêu mộ tạm thời thuê một nhẫn giả trong một ngày', async () => {
    const c = await player([]);
    const { id } = sql('SELECT id FROM characters').get();
    const { Team } = await import('../src/game/team.js');
    const { Features } = await import('../src/game/features.js');
    const { findByOwner } = await import('../src/models/character.model.js');
    const said = [];
    const session = { character: findByOwner(sql('SELECT owner_id FROM characters').get().owner_id), game: server.game, send() {}, notify: (_, text) => said.push(text), features: new Features(id) };
    const team = new Team(session);
    assert.deepEqual([270_001, 270_999, 269_999, 271_001].map((i) => isHireCard(i, server.game.data.ninjas)), [true, false, false, false]);
    assert.equal(team.hire(ELITE_MATE, 1000, 0), true);
    assert.equal(team.hire(ELITE_MATE, 1000, 0), false, 'đã có người này');
    team.endHires(999);
    assert.ok(team.has(ELITE_MATE));
    team.endHires(1000);
    assert.deepEqual([team.has(ELITE_MATE), said.length, c.closed !== undefined], [false, 1, true]);
  });

  it('thẻ chiêu mộ hạng B ra một thẻ nhẫn giả; ngọc đặc biệt cộng tỉ lệ', () => {
    const { data } = server.game;
    const ninjas = new Map([[MATE, { ...data.ninjas.get(MATE), rank: 4 }]]);
    const { items } = openItem(data.items.get(250_120), 60, { ...data, ninjas });
    assert.deepEqual(items.map((i) => [i.item.id, i.count]), [[MATE_CARD, 1]]);
    const sword = [...data.items.values()].find((i) => i.id === 1);
    assert.deepEqual(wornEffects([{ item: sword, level: 0, quality: 0, gems: [161_700] }], data).traits, { passiveChance: data.items.get(161_700).prop.value / 10_000 });
  });
});
