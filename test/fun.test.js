import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { BETS, BOARD, CELL_WEIGHTS, DICE_BOXES, HOLIDAY_LOGIN, REALM, REALM_CELLS, THANKS_DAYS, THANKS_PACKS, THING } from '../src/game/data/fun.js';
import { isRight } from '../src/game/events/dice.js';
import { pickCell } from '../src/game/events/realm.js';
import { roll, scoreOf } from '../src/game/events/slot.js';
import { Reader, readItem } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const session = (name = 'naruto') => server.game.players().find((s) => s.character.name === name);
const last = (c, cmd) => { const m = c.history.findLast((h) => h.cmd === cmd); return m && new Reader(m.body); };
const readAward = (r) => {
  r.ints(2); r.str(); r.ints(17);
  const items = r.list(() => { const { id } = readItem(r); return [id, r.int()]; });
  r.ints(2);
  return items;
};
const give = (id, count) => session().team.inventory.add(server.game.data.items.get(id), count);
const count = (id) => session().team.inventory.count(id);
const at = async (time, work) => { const { clock } = server.game; server.game.clock = () => time; try { return await work(); } finally { server.game.clock = clock; } };
const DAY = 86_400_000;
const rich = (c, vip = 0) => reloadWith(c, 'naruto', () => sql('UPDATE characters SET gold = 100000, level = 60, vip_exp = ?').run(vip));

describe('tìm mỹ vị', () => {
  it('bàn có đủ hai mươi tư ô, ô nào cũng có tỉ lệ; Blink quay thêm ba ô, Bonus sáng năm ô liền nhau', () => {
    assert.equal(BOARD.length, 24);
    assert.ok(BOARD.every((cell) => CELL_WEIGHTS[cell] > 0 && (typeof cell === 'string' || !cell || BETS.includes(cell))));
    for (let i = 0; i < 3000; i += 1) {
      const cells = roll();
      assert.equal(cells.length, { blink: 4, bonus: 6, train: 6 }[BOARD[cells[0]]] ?? 1);
      if (cells.length === 6) for (let k = 2; k < 6; k += 1) assert.equal(cells[k], (cells[k - 1] + 23) % 24);
    }
    const bets = [1, 0, 0, 0, 0, 2, 0, 3];
    assert.deepEqual([scoreOf([17], bets), scoreOf([0], bets), scoreOf([19, 2, 1, 0, 23, 22], bets), scoreOf([6], bets)], [500, 100, 220, 0]);
  });

  it('đặt lệnh, đoán trúng gấp đôi, đoán sai còn một nửa, đổi điểm ở cửa hàng riêng', async () => {
    let c = await newPlayer('naruto');
    c = await rich(c);
    give(THING.FOOD_ORDER, 10);
    const { slot } = session();
    const cellAt = (index) => (BOARD.slice(0, index).reduce((s, x) => s + CELL_WEIGHTS[x], 0) + 0.01) / BOARD.reduce((s, x) => s + CELL_WEIGHTS[x], 0);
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
    assert.equal(REALM_CELLS.length, 18);
    const rate = (blessing) => Array.from({ length: 4000 }, () => REALM_CELLS[pickCell(blessing)][3]).filter(Boolean).length / 4000;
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
    assert.equal(DICE_BOXES.length, 10);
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
    assert.equal(saved('naruto').gold, gold - THANKS_PACKS[0].price);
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
    assert.equal(THANKS_PACKS.length, 12);
    assert.ok(THANKS_PACKS.every((p, i) => p.days.length === THANKS_DAYS && (!i || p.price > THANKS_PACKS[i - 1].price)));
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
    assert.equal(HOLIDAY_LOGIN.length, 7);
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
