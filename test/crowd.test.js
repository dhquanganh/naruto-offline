import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { TOWN } from '../src/game/data/world.js';
import { Reader, readBattle, readObject, readSystemMessage } from './game-client.js';
import { cell, last, lastJson, newPlayer, reloadWith, server, session, settle, toTraining, wait } from './game-player.js';

const players = (c, from = 0) => c.history.slice(from).filter((m) => m.cmd === S2C.OBJECT_APPEAR).map((m) => readObject(m.body)).filter((o) => o.type === 1);
const gone = (c, from) => c.history.slice(from).filter((m) => m.cmd === S2C.OBJECT_DISAPPEAR).map((m) => new Reader(m.body)).map((r) => [r.byte(), r.int()]).filter(([type]) => type === 1).map(([, uid]) => uid);
const grown = (c, name, level = 30) => reloadWith(c, name, () => sql('UPDATE characters SET level = ? WHERE name = ?').run(level, name));
/** Hai người cùng đứng trong làng. */
async function pair(level) {
  const a = await grown(await newPlayer('naruto'), 'naruto', level);
  const b = await grown(await newPlayer('sasuke'), 'sasuke', level);
  await settle(a);
  return [a, b];
}
const status = (c) => { const r = last(c, S2C.DUEL_STATUS); return r && [r.int(), r.str()]; };
const uidOf = (c, name) => players(c).findLast((p) => p.name === name).uid;
const lastWarning = (c) => readSystemMessage(c.history.findLast((m) => m.cmd === S2C.SYSTEM_MESSAGE).body).index;

describe('nhìn thấy nhau', () => {
  it('cùng ở trong làng thì thấy nhau, thấy nhau đi lại, và biến mất khi rời đi', async () => {
    const [a, b] = await pair();
    const seen = players(a).at(-1);
    assert.deepEqual([seen.name, seen.level, seen.busy, players(b).at(-1).name], ['sasuke', 30, false, 'naruto']);
    const spot = cell(...server.game.places.get(TOWN).map.nearest([12, 9]));
    b.send(C2S.MOVE, spot);
    await settle(b);
    await settle(a);
    const move = last(a, S2C.OBJECT_MOVE);
    assert.deepEqual([move.int(), move.byte(), move.byte(), move.int(), move.int()], [seen.uid, 1, 4, spot.x, spot.y]);
    assert.notEqual(move.int(), 0, 'giờ tới nơi bằng 0 thì client để người đó chạy tại chỗ');
    const before = a.history.length;
    await toTraining(b);
    await settle(a);
    assert.deepEqual(gone(a, before), [seen.uid]);
    const alone = players(b).length;
    b.send(C2S.LEAVE_SCENE);
    await settle(b);
    await settle(a);
    assert.equal(players(b).length, alone + 1, 'về làng thì lại thấy');
    assert.equal(players(a, before).length, 1);
    const last2 = a.history.length;
    await b.close();
    await wait(30);
    await settle(a);
    assert.equal(gone(a, last2).length, 1);
  });

  it('đang đi thì người khác chỉ nhận các ô sắp tới, dừng giữa chừng thì nhận chỗ dừng', async () => {
    const [a, b] = await pair();
    const { map } = server.game.places.get(TOWN);
    const steps = [[12, 9], [13, 9], [14, 9]].map((at) => cell(...map.nearest(at)));
    const goals = (from) => a.history.slice(from).filter((m) => m.cmd === S2C.OBJECT_MOVE).map((m) => new Reader(m.body)).map((r) => { r.int(); r.byte(); r.byte(); return [r.int(), r.int()]; });
    const before = a.history.length;
    for (const [i, step] of steps.entries()) {
      if (i) b.send(C2S.MOVE_END, { x: steps[i - 1].x - 7, y: steps[i - 1].y }); // client báo chỗ đang đứng rồi mới báo ô kế
      b.send(C2S.MOVE, step);
    }
    b.send(C2S.MOVE_END, steps[2]);
    await settle(b);
    await wait(800);
    await settle(a);
    assert.deepEqual(goals(before), steps.map(({ x, y }) => [x, y]), 'không giật lùi, tới nơi rồi thì không báo lại');
    const later = a.history.length;
    const middle = { x: steps[2].x - 20, y: steps[2].y };
    b.send(C2S.MOVE_END, middle);
    await settle(b);
    await wait(800);
    await settle(a);
    assert.deepEqual(goals(later), [[middle.x, middle.y]]);
  });

  it('ẩn người khác thì thôi nhận tin, hiện lại thì thấy đủ; lựa chọn được nhớ', async () => {
    const [a, b] = await pair();
    a.send(C2S.HIDE_OTHERS, { hide: true });
    await settle(a);
    const before = a.history.length;
    b.send(C2S.MOVE, cell(...server.game.places.get(TOWN).map.nearest([12, 9])));
    await settle(b);
    await settle(a);
    assert.ok(!a.history.slice(before).some((m) => m.cmd === S2C.OBJECT_MOVE));
    a.send(C2S.HIDE_OTHERS, { hide: false });
    await settle(a);
    assert.deepEqual(players(a, before).map((p) => p.name), ['sasuke']);
    a.send(C2S.HIDE_OTHERS, { hide: true });
    await settle(a);
    const again = await reloadWith(a, 'naruto', () => {});
    assert.deepEqual([session().alone, players(again).length], [true, 0]);
  });
});

describe('đấu tập', () => {
  const ask = async (a, b) => {
    a.send(C2S.DUEL_ASK, { cancelOrApply: 1, sceneid: uidOf(a, 'sasuke') });
    await settle(a);
    await settle(b);
  };

  it('mời, hủy, từ chối', async () => {
    const [a, b] = await pair();
    await ask(a, b);
    assert.deepEqual([status(a), status(b)], [[1, 'sasuke'], [2, 'naruto']]);
    a.send(C2S.DUEL_ASK, { cancelOrApply: 0, sceneid: 0 });
    await settle(a);
    await settle(b);
    assert.deepEqual([status(a)[0], status(b)[0]], [3, 3]);
    await ask(a, b);
    b.send(C2S.DUEL_ANSWER, { refuseOrStart: 0 });
    await settle(b);
    await settle(a);
    assert.equal(status(a)[0], 3);
    assert.equal(lastWarning(a), 667, 'câu "đã từ chối" trong bảng của game');
    assert.equal(session().battle, null);
  });

  it('nhận lời thì hai bên chung một trận, mỗi người bấm chiêu của mình, thắng bại ngược nhau', async () => {
    const [a, b] = await pair();
    await ask(a, b);
    b.send(C2S.DUEL_ANSWER, { refuseOrStart: 1 });
    const [first, second] = await Promise.all([a, b].map(async (c) => readBattle(await c.expect(S2C.BATTLE_DATA))));
    assert.deepEqual(first, second);
    const { start } = first;
    assert.deepEqual([start.pvp, start.pve, start.players.map((p) => p.name)], [true, false, ['naruto', 'sasuke']]);
    assert.deepEqual([start.red[0].guid, start.blue[0].guid], [session().character.id, session('sasuke').character.id]);
    a.send(C2S.BATTLE_PRELOADED);
    assert.equal(new Reader(await b.expect(S2C.BATTLE_PRELOADED)).str(), session().character.id);
    b.send(C2S.BATTLE_USE_SKILL, { idx: 0, powerup: false });
    const shown = await Promise.all([a, b].map(async (c) => readBattle(await c.expect(S2C.BATTLE_DATA)).launch));
    assert.deepEqual(shown, [{ isRed: false, skill: shown[0].skill, qte: false }, shown[0]]);
    assert.ok(shown[0].skill > 0);
    for (const c of [a, b]) c.send(C2S.BATTLE_AUTO, { enable: true });
    a.send(C2S.BATTLE_NEXT_ROUND, { idx: 0 });
    await settle(a);
    assert.ok(!a.inbox.some((m) => m.cmd === S2C.BATTLE_DATA), 'đợi cả hai diễn xong mới tính lượt kế');
    b.send(C2S.BATTLE_NEXT_ROUND, { idx: 0 });
    const results = [];
    for (let turn = 0; turn < 300 && !results.length; turn += 1) {
      const [x, y] = await Promise.all([a, b].map(async (c) => readBattle(await c.expect(S2C.BATTLE_DATA))));
      assert.deepEqual(x, y);
      if (x.result) results.push(x.result.result);
      else for (const c of [a, b]) c.send(C2S.BATTLE_NEXT_ROUND, { idx: turn + 1 });
    }
    assert.equal(results.length, 1);
    assert.deepEqual([session().battle, session('sasuke').battle, session().duel], [null, null, null]);
    assert.equal(players(a).length > 0 && a.history.some((m) => m.cmd === S2C.OBJECT_CHANGE && readObject(m.body).busy), true, 'người đứng gần thấy hai bên đang đánh');
  });

  it('đối thủ thoát giữa chừng thì đánh tiếp với máy tới hết trận', async () => {
    const [a, b] = await pair();
    await ask(a, b);
    b.send(C2S.DUEL_ANSWER, { refuseOrStart: 1 });
    await a.expect(S2C.BATTLE_DATA);
    a.send(C2S.BATTLE_PRELOADED);
    a.send(C2S.BATTLE_AUTO, { enable: true });
    a.send(C2S.BATTLE_NEXT_ROUND, { idx: 0 });
    await settle(a);
    await b.close();
    let done = false;
    for (let turn = 0; turn < 300 && !done; turn += 1) {
      done = Boolean(readBattle(await a.expect(S2C.BATTLE_DATA)).result);
      a.send(C2S.BATTLE_NEXT_ROUND, { idx: turn + 1 });
    }
    assert.ok(done);
    assert.equal(session().battle, null);
  });

  it('chưa đủ cấp, hay người kia không còn ở đó thì không mời được', async () => {
    const [a, b] = await pair(19);
    await ask(a, b);
    assert.equal(status(a), undefined);
    const again = await grown(a, 'naruto', 20);
    again.send(C2S.DUEL_ASK, { cancelOrApply: 1, sceneid: 12345 });
    await settle(again);
    assert.equal(lastWarning(again), 664);
    assert.equal(status(again), undefined);
  });
});
