import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { BETS, BOARD, CELL_KINDS, DICE, FLOWERS, HOLIDAY_LOGIN, REALM, SLOT, THANKS, THANKS_DAYS, THING, isTextOrder } from '../src/game/data/fun.js';
import { RGBA, encodePng } from '../src/game/art/portraits.js';
import { buildCard, decodePng } from '../src/game/art/recruit-cards.js';
import { CAMP_ITEM } from '../src/game/data/camp.js';
import { RecruitCamp, seasonOf } from '../src/game/events/camp.js';
import { isRight } from '../src/game/events/dice.js';
import { pickCell } from '../src/game/events/realm.js';
import { roll, scoreOf } from '../src/game/events/slot.js';
import { ELITE_MATE, MATE, VETERAN } from './fixtures.js';
import { Reader, readItem } from './game-client.js';
import { at, give, last, newPlayer, reloadWith, saved, server, session, settle } from './game-player.js';

const readAward = (r) => {
  r.ints(2); r.str(); r.ints(17);
  const items = r.list(() => { const { id } = readItem(r); return [id, r.int()]; });
  r.ints(2);
  return items;
};
const count = (id) => session().team.inventory.count(id);
const DAY = 86_400_000;
const rich = (c, vip = 0) => reloadWith(c, 'naruto', () => sql('UPDATE characters SET gold = 100000, level = 60, vip_exp = ?').run(vip));

describe('tìm mỹ vị', () => {
  const weightOf = (cell) => SLOT.weights[CELL_KINDS.indexOf(cell)].weight;

  it('bàn có đủ hai mươi tư ô, ô nào cũng có tỉ lệ; Blink quay thêm ba ô, Bonus sáng năm ô liền nhau', () => {
    assert.equal(BOARD.length, 24);
    assert.ok(BOARD.every((cell) => weightOf(cell) > 0 && (typeof cell === 'string' || !cell || BETS.includes(cell))));
    for (let i = 0; i < 3000; i += 1) {
      const cells = roll(SLOT.weights);
      assert.equal(cells.length, { blink: 4, bonus: 6, train: 6 }[BOARD[cells[0]]] ?? 1);
      if (cells.length === 6) for (let k = 2; k < 6; k += 1) assert.equal(cells[k], (cells[k - 1] + 23) % 24);
    }
    const bets = [1, 0, 0, 0, 0, 2, 0, 3];
    assert.deepEqual([[17], [0], [19, 2, 1, 0, 23, 22], [6]].map((cells) => scoreOf(cells, bets, 10)), [500, 100, 220, 0]);
  });

  it('đặt lệnh, đoán trúng gấp đôi, đoán sai còn một nửa, đổi điểm ở cửa hàng riêng', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    give(THING.FOOD_ORDER, 10);
    const { slot } = session();
    const cellAt = (index) => (BOARD.slice(0, index).reduce((s, x) => s + weightOf(x), 0) + 0.01) / BOARD.reduce((s, x) => s + weightOf(x), 0);
    slot.random = () => cellAt(2); // ô x2
    c.send(C2S.SLOT_START, { arr: [0, 0, 0, 0, 0, 0, 0, 5] });
    const result = new Reader(await c.expect(S2C.SLOT_RESULT));
    assert.deepEqual([result.ints(2), result.list(() => result.int()), result.int()], [[0, 2], [], 100]);
    assert.equal(count(THING.FOOD_ORDER), 5);
    slot.random = () => 0;
    c.send(C2S.SLOT_GUESS, { daxiaotype: 1, isbaodi: 0 });
    assert.deepEqual(new Reader(await c.expect(S2C.SLOT_GUESS)).ints(2), [1, 200]);
    c = await reloadWith(c, 'naruto', () => {});
    c.send(C2S.SLOT_INFO);
    assert.equal(new Reader(await c.expect(S2C.SLOT_INFO)).int(), 200, 'thoát game giữa chừng vẫn còn điểm');
    session().slot.random = () => 0.99;
    c.send(C2S.SLOT_GUESS, { daxiaotype: 1, isbaodi: 1 }); // chưa đủ VIP nên không giữ được điểm
    assert.deepEqual(new Reader(await c.expect(S2C.SLOT_GUESS)).ints(2), [0, 0]);
    assert.equal(saved('naruto').points, 100);
    c.send(C2S.SLOT_CLAIM);
    await c.expect(S2C.SLOT_CLAIMED);
    assert.equal(saved('naruto').points, 100, 'nhận rồi thì thôi');
    c.send(C2S.SLOT_START, { arr: [99, 99] });
    assert.deepEqual(new Reader(await c.expect(S2C.SLOT_RESULT)).ints(2), [0, 6], 'thiếu lệnh thì dừng ở ô cấm, không mất gì');
    assert.equal(count(THING.FOOD_ORDER), 5);
  });

  it('dùng Lệnh Mỹ thực thì mở bảng, không mất lệnh', async () => {
    const c = await newPlayer('naruto');
    give(THING.FOOD_ORDER, 1);
    c.send(C2S.USE_ITEM, { guid: `item-${sql('SELECT id FROM items WHERE item_id = ?').get(THING.FOOD_ORDER).id}` });
    await settle(c);
    assert.ok(c.history.some((m) => m.cmd === S2C.OPEN_UI && JSON.parse(m.body).ui === 321));
    assert.equal(count(THING.FOOD_ORDER), 1);
  });
});

describe('Lục Đạo Bí Cảnh', () => {
  it('mười tám ô; điểm chúc phúc làm giải lớn dễ trúng hơn', () => {
    assert.equal(REALM.cells.length, 18);
    const rate = (blessing) => Array.from({ length: 4000 }, () => REALM.cells[pickCell(REALM.cells, blessing)].big).filter(Boolean).length / 4000;
    assert.ok(rate(500) > rate(0) * 2);
  });

  it('quay bằng ngọc hoặc nguyên bảo, dừng rồi mới nhận quà; thoát giữa chừng vẫn được trao', async () => {
    let c = await newPlayer('naruto');
    await settle(c);
    assert.equal(last(c, S2C.REALM_BUTTON), undefined, 'chưa đủ cấp thì chưa có nút');
    c = await rich(c, 100);
    await settle(c);
    assert.equal(last(c, S2C.REALM_BUTTON).int(), 1);
    c.send(C2S.REALM_OPEN);
    const r = new Reader(await c.expect(S2C.REALM_INFO));
    const [starts, ends] = r.ints(4);
    assert.ok(ends - starts === 7 * 86_400);
    assert.equal(r.list(() => readAward(r)).length, 18);
    const { gold } = saved('naruto');
    c.send(C2S.REALM_BLESS);
    c.send(C2S.REALM_ROLL, { type: 1, useWishValue: 1 });
    const cell = new Reader(await c.expect(S2C.REALM_STOP)).int();
    assert.equal(saved('naruto').gold, gold - REALM.soulPrice - REALM.blessPrice);
    assert.equal(session().realm.state.pending, cell);
    c = await reloadWith(c, 'naruto', () => {});
    await settle(c);
    assert.equal(session().realm.state.pending, null);
    const stops = c.history.filter((m) => m.cmd === S2C.REALM_STOP).length;
    c.send(C2S.REALM_ROLL, { type: 0, useWishValue: 0 });
    await settle(c);
    assert.equal(c.history.filter((m) => m.cmd === S2C.REALM_STOP).length, stops, 'không có ngọc thì không quay');
  });
});

describe('Tsunade cá cược', () => {
  const state = (c) => { const [waiting, streak, failed, , keeps, , turns, price] = last(c, S2C.DICE_STATE).ints(8); return { waiting, streak, failed, keeps, turns, price }; };

  it('đoán đúng theo điểm hai bên, bằng nhau cũng tính là đúng', () => {
    assert.deepEqual([isRight([6, 6, 1], [1, 1, 1], true), isRight([6, 6, 1], [1, 1, 1], false), isRight([1, 2, 3], [2, 2, 2], false)], [true, false, true]);
  });

  it('thắng thì cộng chuỗi; thua thì giữ được ba lần miễn phí rồi mất tiền; bỏ thì mất một lượt', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    c.send(C2S.DICE_OPEN);
    await settle(c);
    assert.deepEqual(state(c), { waiting: 0, streak: 0, failed: 0, keeps: 0, turns: 0, price: 10 });
    const { dice } = session();
    const play = async (hers) => {
      dice.random = () => 0.5; // của mình: 4 4 4
      c.send(C2S.DICE_CHALLENGE);
      await settle(c);
      assert.equal(state(c).waiting, 1);
      dice.random = () => hers;
      c.send(C2S.DICE_GUESS, { big: 1 });
      await settle(c);
    };
    for (let i = 0; i < 10; i += 1) await play(0);
    assert.equal(state(c).streak, 10);
    const { gold } = saved('naruto');
    for (let i = 0; i < 4; i += 1) {
      await play(0.99);
      assert.deepEqual([state(c).failed, state(c).streak], [1, 10]);
      c.send(C2S.DICE_CHALLENGE); // chưa trả lời thì không chơi tiếp được
      c.send(C2S.DICE_ANSWER, { correct: 1 });
      await settle(c);
      assert.deepEqual([state(c).failed, state(c).streak], [0, 10]);
    }
    assert.equal(saved('naruto').gold, gold - 10);
    await play(0.99);
    c.send(C2S.DICE_ANSWER, { correct: 0 });
    await settle(c);
    assert.deepEqual([state(c).streak, state(c).turns], [0, 1]);
    c.send(C2S.DICE_CLAIM, { award: 20 });
    c.send(C2S.DICE_CLAIM, { award: 0 });
    c.send(C2S.DICE_LOG);
    await settle(c);
    const log = last(c, S2C.DICE_LOG);
    assert.deepEqual(log.list(() => log.ints(2)[0]), [10]);
    c.send(C2S.DICE_RANKING);
    await settle(c);
    const r = last(c, S2C.DICE_RANKING);
    const rows = r.list(() => [r.int(), r.str()]);
    assert.ok(rows.some(([wins, name]) => wins === 10 && name === 'naruto') && rows.every(([wins], i) => !i || wins <= rows[i - 1][0]));
    assert.equal(DICE.boxes.length, 10);
  });

  it('mỗi ngày ba lượt', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    session().features.use('diceTurns', 3);
    c.send(C2S.DICE_CHALLENGE);
    await settle(c);
    assert.equal(last(c, S2C.DICE_THROWN), undefined);
  });
});

describe('tri ân VIP', () => {
  const days = (c) => { const r = last(c, S2C.THANKS_DAYS); r.int(); return r.list(() => { const [, status] = r.ints(2); readAward(r); return status; }); };

  it('mua gói theo cấp VIP, năm ngày nhận dần; hết tháng còn quà thì tự vào túi', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c, 1000);
    const { level } = session().wallet.vip;
    assert.ok(level > 0 && level < 12);
    c.send(C2S.THANKS_OPEN);
    const r = new Reader(await c.expect(S2C.THANKS_INFO));
    r.int();
    assert.deepEqual(r.list(() => r.int()), Array(12).fill(0));
    const { gold } = saved('naruto');
    for (const tier of [1, 1, level + 1, 0]) c.send(C2S.THANKS_BUY, { level: tier, id: 0 });
    c.send(C2S.THANKS_CLAIM, { level: 1, day: 0, id: 0 });
    c.send(C2S.THANKS_CLAIM, { level: 1, day: 1, id: 0 });
    await settle(c);
    assert.equal(saved('naruto').gold, gold - THANKS.packs[0].price);
    assert.deepEqual(days(c), [2, 0, 0, 0, 0]);
    await at(server.game.clock() + 2 * DAY, async () => {
      c = await reloadWith(c, 'naruto', () => {});
      c.send(C2S.THANKS_DAYS, { level: 1, id: 0 });
      await settle(c);
      assert.deepEqual(days(c), [2, 1, 1, 0, 0]);
    });
    await at(server.game.clock() + 40 * DAY, async () => {
      c = await reloadWith(c, 'naruto', () => {});
      await settle(c);
      assert.deepEqual(session().thanks.state.packs, {});
    });
  });

  it('gói nào cũng đủ năm ngày, cấp càng cao càng đắt', () => {
    assert.equal(THANKS.packs.length, 12);
    assert.ok(THANKS.packs.every((p, i) => p.days.length === THANKS_DAYS && (!i || p.price > THANKS.packs[i - 1].price)));
  });
});

describe('quà đăng nhập dịp lễ và quà lưu trang', () => {
  it('ngày thường không có nút; dịp lễ thì đủ bảy ngày kể cả khi lễ đã qua', async () => {
    let c = await newPlayer('naruto');
    await settle(c);
    assert.equal(last(c, S2C.HOLIDAY_LOGIN), undefined);
    for (const [date, ready] of [[23, 1], [23, 1], [28, 2]]) {
      await at(new Date(2026, 11, date, 10).getTime(), async () => { // Giáng sinh từ 23 tới 26
        c = await reloadWith(c, 'naruto', () => {});
        await settle(c);
        const r = last(c, S2C.HOLIDAY_LOGIN);
        assert.deepEqual([r.ints(2), r.list(() => r.int())], [[0, 0], [ready]]);
        c.send(C2S.HOLIDAY_LOGIN, { mark: ready });
        c.send(C2S.HOLIDAY_LOGIN, { mark: ready + 1 });
        await settle(c);
        assert.equal(session().features.get('holidayLogin').claimed.length, ready);
      });
    }
    assert.equal(HOLIDAY_LOGIN.days.length, 7);
  });

  it('quà lưu trang nhận một lần', async () => {
    const c = await newPlayer('naruto');
    await settle(c);
    assert.equal(last(c, S2C.BOOKMARK_GIFT).bool(), true);
    const { gift } = saved('naruto');
    for (let i = 0; i < 2; i += 1) c.send(C2S.BOOKMARK_GIFT);
    await settle(c);
    assert.deepEqual([saved('naruto').gift, last(c, S2C.BOOKMARK_GIFT).bool()], [gift + 50, false]);
  });
});

describe('bảng hoa', () => {
  it('giá bốn bó đúng thứ tự mà client tự xếp', () => {
    assert.ok(isTextOrder(FLOWERS.bouquets.map((b) => b.price)) && !isTextOrder([10, 80, 800, 7500]));
  });

  const rows = (r) => r.list(() => { const name = r.str(); const [n, rank, least] = r.ints(3); return { name, count: n, rank, least, items: readAward(r) }; });
  const update = async (c) => { c.send(C2S.FLOWER_POLL); await settle(c); const r = last(c, S2C.FLOWER_UPDATE); const [sent, got] = [rows(r), rows(r)]; const log = () => r.list(() => [r.str(), r.int()]); const [sentLog, gotLog] = [log(), log()]; return { sent, got, sentLog, gotLog, left: r.list(() => r.int()), mine: r.ints(2) }; };

  it('tặng hoa cho bạn: tốn hoa có sẵn trước rồi mới tới nguyên bảo, mỗi loại ba lần một ngày, người nhận được cộng số hoa', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    let d = await newPlayer('sasuke');
    c.send(C2S.FLOWER_GIVE, { name: 'sasuke', num: 9 });
    await settle(c);
    assert.equal(last(c, S2C.FLOWER_UPDATE), undefined, 'chưa kết bạn');
    c.send(C2S.FRIEND_ADD, { name: 'sasuke' });
    await settle(c);
    give(295_147, 1);
    const { gold } = saved('naruto');
    for (const num of [9, 9, 9, 9, 99, 999, 5]) c.send(C2S.FLOWER_GIVE, { name: 'sasuke', num });
    const now = await update(c);
    assert.deepEqual([now.mine, now.left, saved('naruto').gold], [[126, 0], [3, 0, 2, 3], gold - 2 * 80 - 800], 'cấp 60 chưa gửi được bó 999');
    assert.ok(now.sent.length === 5 && now.sent.every((r, i) => r.rank === i + 1 && r.items.length && (!i || r.count <= now.sent[i - 1].count)));
    assert.deepEqual((await update(d)).gotLog[0], ['naruto', 99]);
    d = await reloadWith(d, 'sasuke', () => {});
    assert.equal((await update(d)).mine[1], 126);
    d.close();
    await new Promise((resolve) => { setTimeout(resolve, 60); });
    c.send(C2S.FLOWER_GIVE, { name: 'sasuke', num: 1 });
    await settle(c);
    d = await reloadWith(d, 'sasuke', () => {});
    assert.equal((await update(d)).mine[1], 127, 'người vắng mặt vẫn nhận được');
  });

  it('bot nhận hoa thì lên bảng; hết tuần nằm trong năm hạng đầu và đủ số thì có quà', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    const bot = server.game.arenaBots.nameOf(499);
    c.send(C2S.FRIEND_ADD, { name: bot });
    session().flowers.random = () => 0.99; // bot không gửi lại
    session().metrics.add('flowersSent', 3000);
    for (let i = 0; i < 3; i += 1) c.send(C2S.FLOWER_GIVE, { name: bot, num: 99 });
    const now = await update(c);
    assert.deepEqual([now.sent[0].name, now.got.some((r) => r.name === bot && r.count === 297)], ['naruto', true]);
    await at(new Date(2026, 11, 21, 8).getTime(), async () => {
      c = await reloadWith(c, 'naruto', () => {});
      assert.deepEqual(session().flowers.mail, [true, false]);
      for (let i = 0; i < 2; i += 1) c.send(C2S.FLOWER_PRIZE);
      await settle(c);
      assert.deepEqual([session().flowers.mail, count(THING.CARD_S)], [[], 10]);
      assert.deepEqual((await update(c)).mine, [0, 0]);
    });
  });
});

describe('mua chung và trại chiêu mộ', () => {
  it('đăng ký đầu tuần, thứ Sáu mới mua được, càng đông càng rẻ', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    const info = async () => { c.send(C2S.GROUP_BUY_OPEN); await settle(c); const r = last(c, S2C.GROUP_BUY_INFO); r.ints(4); const [signed, state, price, lowest, most, , each] = r.ints(7); return { signed, state, price, lowest, most, each, items: readAward(r) }; };
    c.send(C2S.GROUP_BUY);
    const before = await info();
    assert.deepEqual([before.state, before.items.length], [0, 4]);
    for (let i = 0; i < 2; i += 1) c.send(C2S.GROUP_BUY_SIGN);
    c.send(C2S.GROUP_BUY);
    const signed = await info();
    assert.deepEqual([signed.state, signed.signed], [1, before.signed + 1]);
    await at(new Date(2026, 11, 18, 10).getTime(), async () => {
      const friday = await info();
      assert.ok(friday.signed > signed.signed && friday.signed <= friday.most);
      const { gold } = saved('naruto');
      for (let i = 0; i < 2; i += 1) c.send(C2S.GROUP_BUY);
      const done = await info();
      assert.deepEqual([done.state, gold - saved('naruto').gold], [2, friday.price - friday.each * friday.signed]);
    });
  });

  it('trại đổi nhẫn giả bằng cuộn đỏ: ba thẻ lớn, sách nhẫn giả, thiếu cuộn thì bù nguyên bảo và được hoàn cuộn', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    const { settings, data } = server.game;
    settings.save('camp', { ...settings.get('camp'), kinRate: 0.8, stars: [{ ninja: MATE, cost: 500 }, { ninja: 0, cost: 900 }, { ninja: 0, cost: 700 }], book: [{ ninja: ELITE_MATE, cost: 300 }, { ninja: VETERAN, cost: 1000 }] });
    const listed = () => last(c, S2C.CAMP_BOOK).list((r) => r.ints(3));
    try {
      c.send(C2S.CAMP_OPEN);
      c.send(C2S.CAMP_BOOK);
      await settle(c);
      const r = last(c, S2C.CAMP_INFO);
      const [starts, ends] = r.ints(2);
      assert.equal(Math.round((ends - starts) / 86_400), 14);
      assert.deepEqual(r.list(() => r.ints(3))[0], [MATE, 500, 500], 'người không đòi đồng đội thì chỉ có một giá');
      assert.ok(data.recruits.get(VETERAN).requires.length);
      assert.deepEqual(listed(), [[ELITE_MATE, 300, 300], [VETERAN, 800, 1000]], 'mã, giá khi đủ đồng đội, giá trên thẻ');

      session().character.level = 120;
      give(CAMP_ITEM, 1000);
      c.send(C2S.CAMP_RECRUIT, { type: 0, fighterid: VETERAN });
      await settle(c);
      assert.ok(!session().team.owned.has(VETERAN), 'chưa có đồng đội cần có thì không được giá rẻ');
      const { gold } = saved('naruto');
      for (let i = 0; i < 2; i += 1) c.send(C2S.CAMP_RECRUIT, { type: 1, fighterid: VETERAN });
      c.send(C2S.CAMP_RECRUIT, { type: 1, fighterid: 999 });
      await settle(c);
      assert.deepEqual([session().team.owned.has(VETERAN), count(CAMP_ITEM), session().character.gold], [true, 0, gold], 'đủ cuộn thì không tốn nguyên bảo');

      c.send(C2S.CAMP_RECRUIT, { type: 1, fighterid: MATE });
      await settle(c);
      assert.deepEqual([session().team.owned.has(MATE), gold - session().character.gold], [true, 500]);
      assert.deepEqual(last(c, S2C.CAMP_UPDATE).ints(2), [500, 100]);
      for (let i = 0; i < 2; i += 1) c.send(C2S.CAMP_COLLECT);
      await settle(c);
      assert.equal(count(CAMP_ITEM), 100);
    } finally {
      settings.reset('camp');
    }
  });

  it('đợt mở kéo dài hai tuần, bắt đầu từ đợt 16-30/12/2026 của bản gốc', () => {
    const date = (time) => { const d = new Date(time); return [d.getMonth() + 1, d.getDate()]; };
    const of = (...when) => { const { no, starts, ends } = seasonOf(new Date(...when).getTime()); return [no, date(starts), date(ends)]; };
    assert.deepEqual(of(2026, 11, 16), [0, [12, 16], [12, 30]]);
    assert.deepEqual(of(2026, 11, 29, 23, 59), [0, [12, 16], [12, 30]]);
    assert.deepEqual(of(2026, 11, 30), [1, [12, 30], [1, 13]]);
    assert.deepEqual(of(2026, 11, 15, 12), [-1, [12, 2], [12, 16]]);
  });

  it('cuộn đỏ rơi ở ải và phó bản theo tỉ lệ, boss thế giới thì chắc chắn có, chưa đủ cấp thì không', async () => {
    await newPlayer('naruto');
    const camp = (level, roll) => new RecruitCamp({ character: { level }, game: server.game, features: null }, { random: () => roll });
    const amounts = (c) => [c.finds(), c.bossGift()].map((list) => list.map(({ item, count: n }) => [item.id, n]));
    assert.deepEqual(amounts(camp(60, 0.4)), [[[CAMP_ITEM, 180]], [[CAMP_ITEM, 1000]]]);
    assert.deepEqual(amounts(camp(60, 0.6)), [[], [[CAMP_ITEM, 1000]]]);
    assert.deepEqual(amounts(camp(39, 0.4)), [[], []]);
  });
});

describe('thẻ của Sách nhẫn giả', () => {
  it('đọc lại đúng ảnh PNG vừa ghi, và dựng thẻ giữ khung cùng chữ ghi hạng', () => {
    const [width, height] = [40, 60];
    const rgba = Buffer.alloc(width * height * 4, 255);
    for (let i = 0; i < width * height; i += 1) rgba.set([i % 256, 10, 20], i * 4);
    const frame = decodePng(encodePng(width, height, RGBA, rgba));
    assert.deepEqual([frame.width, frame.height, frame.rgba.equals(rgba)], [width, height, true]);
    const bust = { width: 10, height: 10, rgba: Buffer.alloc(400, 200) };
    const at = (card, x, y) => [...decodePng(card).rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
    const own = (x, y) => [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
    const [ranked, plain] = [true, false].map((keeps) => buildCard(frame, bust, keeps));
    assert.deepEqual([at(ranked, 2, 2), at(ranked, 20, 50)], [own(2, 2), own(20, 50)]);
    assert.notDeepEqual(at(plain, 20, 50), own(20, 50));
    assert.notDeepEqual(at(ranked, 20, 12), own(20, 12), 'phần trên là ảnh của người đó');
  });
});
