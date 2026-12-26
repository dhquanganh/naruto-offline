import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { BOSS_TUNING } from '../src/game/data/boss.js';
import { DICE, FLOWERS, GROUP_BUY, REALM, THING } from '../src/game/data/fun.js';
import { FIRST_CHARGE, OPENING } from '../src/game/data/incomes.js';
import { shopTabs } from '../src/game/shop.js';
import * as User from '../src/models/user.model.js';
import { GEM_ATTACK, MATE, VETERAN } from './fixtures.js';
import { last, newPlayer, reloadWith, saved, server, session, settle } from './game-player.js';

const count = (id) => session().team.inventory.count(id);
const [CHEST, SEAL] = [THING.CHEST_GOLD, THING.SEAL];

/** Tài khoản quản lý. Trả về hàm sửa một sự kiện: change là phần thay đổi so với số đang có, null là về mặc định. */
async function admin() {
  const { user, token } = await server.app.signUp('admin');
  User.setRole(user.id, 'admin');
  const call = async (method, path, body) => { const res = await server.app.api(method, `/admin${path}`, { token, body }); return { code: res.status, ...res.body }; };
  const edit = (key, change) => (change ? call('PUT', `/events/${key}`, { ...server.game.settings.get(key), ...change }) : call('DELETE', `/events/${key}`));
  return { call, edit };
}

describe('trang quản lý sự kiện', () => {
  it('chỉ người quản lý xem được; mỗi sự kiện có đủ tên, hình và các ô đều có giá trị', async () => {
    const { call } = await admin();
    const { token } = await server.app.signUp('naruto');
    for (const [method, path] of [['GET', ''], ['PUT', '/dice'], ['DELETE', '/dice']]) assert.equal((await server.app.api(method, `/admin/events${path}`, { token, body: method === 'PUT' ? {} : undefined })).status, 403);
    const { events, money } = await call('GET', '/events');
    assert.equal(new Set(events.map((e) => e.key)).size, 20);
    assert.ok(money.gold && money.exp);
    for (const e of events) {
      assert.ok(e.name && e.icon && e.when && e.note && e.changed === false, e.key);
      const fields = e.sections.flatMap((s) => Object.entries(s.fields));
      assert.deepEqual(fields.map(([key]) => key).toSorted(), Object.keys(e.value).toSorted(), `${e.key}: mọi số đều sửa được, không thừa không thiếu`);
    }
  });

  it('sai thì chỉ ra đúng ô và không lưu gì', async () => {
    const { edit, call } = await admin();
    const cells = REALM.cells.map((c) => ({ ...c, items: [[CHEST, 1]] }));
    const [first, ...others] = FLOWERS.bouquets;
    const wrong = [
      ['dice', { turns: 0 }, 'turns'], ['dice', { turns: 2.5 }, 'turns'], ['dice', { turns: '3' }, 'turns'], ['dice', { boxes: DICE.boxes.slice(1).map(() => ({ items: [[SEAL, 1]] })) }, 'boxes'],
      ['firstCharge', { goals: [{ value: 5, prize: { reward: {}, items: [] } }] }, 'goals.0.prize'],
      ['firstCharge', { goals: [{ value: 5, prize: { reward: { gold: -1 }, items: [] } }] }, 'goals.0.prize.reward.gold'],
      ['firstCharge', { goals: [{ value: 5, prize: { reward: {}, items: [[9_999_999, 1]] } }] }, 'goals.0.prize.items.0.0'],
      ['weeklyCharge', { goals: [100, 100].map((value) => ({ value, prize: { reward: { gold: 1 }, items: [] } })), special: [{ value: 1, prize: { reward: { gold: 1 }, items: [] } }] }, 'goals.1.value'],
      ['realm', { cells: cells.map((c) => ({ ...c, weight: 0 })) }, 'cells.0.weight'],
      ['camp', { stars: [{ cost: 1, ninja: 424_242 }, { cost: 1, ninja: 0 }, { cost: 1, ninja: 0 }] }, 'stars.0.ninja'],
      ['camp', { stars: [MATE, VETERAN, MATE].map((ninja) => ({ cost: 1, ninja })) }, 'stars.2.ninja'], ['camp', { book: [MATE, MATE].map((ninja) => ({ cost: 1, ninja })) }, 'book.1.ninja'], ['camp', { book: [{ cost: 1, ninja: 0 }] }, 'book.0.ninja'],
      ['flowers', { bouquets: [first, ...others].map((b, i) => ({ ...b, price: [10, 80, 800, 7500][i], prize: { reward: { fame: 1 }, items: [] } })), ranks: FLOWERS.ranks.map((r) => ({ ...r, items: [[CHEST, 1]] })) }, 'bouquets.0.price'],
    ];
    for (const [key, change, field] of wrong) {
      const { code, error } = await edit(key, change);
      assert.deepEqual([code, error?.details[0].field], [400, field], `${key}: ${error?.message}`);
    }
    assert.equal(sql("SELECT count(*) AS n FROM world_state WHERE name LIKE 'event:%'").get().n, 0);
    assert.equal((await call('PUT', '/events/khong-co', {})).code, 404);
    assert.equal((await call('DELETE', '/events/toString')).code, 404);
  });

  it('đổi quà nạp lần đầu: người đang chơi nhận bảng mới ngay, và nhận đúng quà mới', async () => {
    const { edit, call } = await admin();
    const c = await newPlayer('naruto');
    session().metrics.add('charged', 40);
    const { event } = await edit('firstCharge', { goals: [{ value: 40, prize: { reward: { gold: 7, exp: 0, arcana: 3 }, items: [[CHEST, 2]] } }] });
    assert.deepEqual([event.changed, event.value.goals[0].prize.reward], [true, { gold: 7, arcana: 3 }], 'tiền bằng 0 thì bỏ');
    await settle(c);
    const { gold, arcana } = saved('naruto');
    const chests = count(CHEST);
    for (let i = 0; i < 2; i += 1) c.send(C2S.INCOME_CLAIM, { id: 100, mark: 1 });
    await settle(c);
    assert.deepEqual([saved('naruto').gold - gold, saved('naruto').arcana - arcana, count(CHEST) - chests], [7, 3, 2]);
    assert.deepEqual((await call('GET', '/events')).events.filter((e) => e.changed).map((e) => e.key), ['firstCharge']);
    assert.deepEqual((await edit('firstCharge', null)).event, { ...event, changed: false, value: FIRST_CHARGE });
  });

  it('đổi cấp mở thì nút hiện hoặc tắt ngay; số lượt và giá tính theo số mới', async () => {
    const { edit } = await admin();
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET level = 25, gold = 1000').run());
    assert.equal(last(c, S2C.DICE_BUTTON).int(), 1);
    const boxes = DICE.boxes.map(() => ({ items: [[SEAL, 1]] }));
    await edit('dice', { level: 30, boxes });
    await settle(c);
    assert.equal(last(c, S2C.DICE_BUTTON).int(), 0);
    assert.equal((await edit('dice', { level: 5, turns: 8, freeKeeps: 0, keepPrice: 33, keepPriceMax: 40, boxes })).code, 200);
    await settle(c);
    assert.equal(last(c, S2C.DICE_BUTTON).int(), 1);
    session().dice.random = () => 0;
    c.send(C2S.DICE_CHALLENGE);
    await settle(c);
    session().dice.random = () => 0.99;
    c.send(C2S.DICE_GUESS, { big: 1 }); // 3 điểm mà đoán hơn 18
    await settle(c);
    const [, , failed, , keeps, , turns, price] = last(c, S2C.DICE_STATE).ints(8);
    assert.deepEqual([failed, 3 - keeps, 3 - turns, price], [1, 0, 8, 33], 'client lấy 3 trừ đi để hiện số còn lại');
    c.send(C2S.DICE_ANSWER, { correct: 1 });
    await settle(c);
    assert.deepEqual([saved('naruto').gold, last(c, S2C.DICE_STATE).ints(8)[7]], [967, 40]);
  });

  it('giá gói mua chung, hàng và giá ở các cửa hàng của sự kiện', async () => {
    const { edit } = await admin();
    const c = await newPlayer('naruto');
    session().character.level = 60;
    await edit('groupBuy', { most: 10, discount: 0.5, packs: [{ price: 400, items: [[CHEST, 1]] }] });
    c.send(C2S.GROUP_BUY_OPEN);
    await settle(c);
    const info = last(c, S2C.GROUP_BUY_INFO);
    info.ints(4);
    const [, , price, lowest, most, , each] = info.ints(7);
    assert.deepEqual([price, lowest, most, each], [400, 200, 10, 20]);
    const rowOf = (tab, id) => shopTabs(server.game, 60).find((t) => t.key === tab)?.rows.find((r) => r.item.id === id);
    assert.equal(rowOf('points', GEM_ATTACK), undefined);
    assert.equal((await edit('slot', { orderPrice: 3, shop: [{ id: GEM_ATTACK, price: 9 }] })).code, 200);
    assert.equal((await edit('guild', { shop: [{ id: GEM_ATTACK, price: 4, currency: 'gold' }], honors: server.game.settings.get('guild').honors.map(() => ({ prize: { reward: { gold: 1 }, items: [] } })) })).code, 200);
    const seen = [rowOf('goods', THING.FOOD_ORDER), rowOf('points', GEM_ATTACK), rowOf('guild', GEM_ATTACK)].map((r) => [r.price, r.currency]);
    assert.deepEqual(seen, [[3, 'gold'], [9, 'points'], [4, 'gold']]);
    assert.equal(GROUP_BUY.packs.length, 4, 'số mặc định không bị sửa');
  });

  it('trùm khu cấm địa của bang: đổi người và sức, xem trước chỉ số, người không có hình thì không nhận', async () => {
    const { edit } = await admin();
    await newPlayer('naruto');
    const { lords } = server.game.settings.get('guild');
    const kept = { shop: [], honors: server.game.settings.get('guild').honors.map(() => ({ prize: { reward: { gold: 1 }, items: [] } })) };
    const changed = lords.map((l, i) => (i ? l : { who: `ninja:${MATE}`, hp: 3, attack: 1.5, defense: 1 }));
    assert.equal((await edit('guild', { ...kept, lords: changed })).code, 200);
    assert.deepEqual(server.game.settings.get('guild').lords[0], changed[0]);
    const previews = server.game.settings.preview('guild', { ...server.game.settings.get('guild') });
    assert.match(previews['lords.0'], /người mạnh nhất server.*máu/);
    const refused = await edit('guild', { ...kept, lords: lords.map((l, i) => (i ? l : { ...l, who: 'ninja:5030' })) });
    assert.equal(refused.code, 400);
  });

  it('đủ mốc cuộc đua khai mở theo số mới; lời hướng dẫn trong client ghi đúng giá', async () => {
    const { edit } = await admin();
    const c = await newPlayer('naruto');
    const races = OPENING.races.map((r) => ({ ...r, goals: [1, 2, 3].map((value) => ({ value, items: [[SEAL, value]] })) }));
    assert.equal((await edit('opening', { races, ranks: [{ upTo: 3, items: [[SEAL, 1]] }] })).code, 200);
    c.send(C2S.INCOME_CLAIM, { id: 10, mark: 1 });
    await settle(c);
    assert.equal(count(SEAL), 1, 'cấp 1 đã đạt mốc đầu');
    const phrase = (text) => server.game.settings.phrases().some(([, to]) => to === text);
    await edit('guild', { feastPrice: 777, shop: [], honors: server.game.settings.get('guild').honors.map(() => ({ prize: { reward: { gold: 1 }, items: [] } })) });
    assert.ok(phrase('Tiêu tốn 777 NB'));
    assert.ok(inflateSync(await server.game.dictionary.fileFor(new Set())).length > 0);
  });
});

describe('máu và sức của boss thế giới', () => {
  it('sửa được riêng từng sự kiện; có câu báo chỉ số thật; công áp dụng ngay, máu đổi khi chưa ai đánh', async () => {
    const { call, edit } = await admin();
    await newPlayer('naruto');
    const boss = server.game.worldBoss('akatsuki');
    boss.summon();
    const hp = () => boss.round(session()).bosses.map((b) => b.maxHp);
    const before = boss.statsOf(boss.round(session()).bosses[0], boss.round(session()));
    assert.deepEqual(hp(), [BOSS_TUNING.hp, BOSS_TUNING.hp]);

    const events = [BOSS_TUNING, { hp: 50_000_000, attack: 5, defense: 1.5, rate: 0 }];
    const { previews } = await call('POST', '/events/boss/preview', { events });
    assert.match(previews['events.1'], /naruto.*máu 50\.000\.000/);
    assert.equal((await call('POST', '/events/boss/preview', { events: [] })).previews, null, 'chưa nhập xong thì chưa tính');
    assert.deepEqual(hp(), [BOSS_TUNING.hp, BOSS_TUNING.hp], 'xem trước thì chưa đổi gì');

    assert.equal((await edit('boss', { events })).code, 200);
    assert.deepEqual(hp(), [50_000_000, 50_000_000]);
    const round = boss.round(session());
    const after = boss.statsOf(round.bosses[0], round);
    assert.ok(Math.abs(after.attack[0] / before.attack[0] - 2) < 0.01 && after.hit === before.hit - 2000);

    boss.hit({ key: round.key, index: 0, character: session().character, damage: 1000 });
    await edit('boss', null);
    assert.deepEqual(hp(), [50_000_000, 50_000_000], 'đã có người đánh thì giữ máu tới hết lượt');
    assert.equal((await edit('boss', { events: [{ ...BOSS_TUNING, hp: 5 }, BOSS_TUNING] })).error.details[0].field, 'events.0.hp');
  });
});
