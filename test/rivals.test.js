import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { GUARD_TIMES, PATHS, SHIPS } from '../src/game/data/escort.js';
import * as featureModel from '../src/models/feature.model.js';
import { readBattle, readSystemMessage } from './game-client.js';
import { at, give, last, lastJson, newPlayer, reloadWith, saved, server, session, settle, wait } from './game-player.js';

const EVENING = new Date(2026, 11, 16, 21, 5).getTime();
const grown = (c, name, columns = {}) =>
  reloadWith(c, name, (id) => { for (const [key, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${key} = ? WHERE id = ?`).run(value, id); });
const stateOf = (name, feature) => featureModel.list(saved(name).id).get(feature);
const letters = (c) => c.history.filter((m) => m.cmd === S2C.SYSTEM_MESSAGE).map((m) => readSystemMessage(m.body)).filter((m) => m.type === 4);
const leave = async (c, name) => { await c.close(); while (session(name)) await wait(10); };
/** Vào trận rồi xem nhanh kết quả. Trả về { start, won }. */
async function fight(c, cmd, data) {
  c.send(cmd, data);
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  const { result } = readBattle(await c.expect(S2C.BATTLE_DATA)).result;
  await settle(c);
  return { start, won: result === 0 };
}

describe('đấu trường có người thật', () => {
  const ARENA = { points: 1000, fights: 3, streak: 0, day: new Date().toLocaleDateString('sv'), fame: 0, wantedFame: 0, fameBought: 0, healed: 0, refreshes: 0, bestStreak: 0, claimed: [], hp: {}, hpAt: Date.now(), opponents: [], wanted: null, freshAt: 0, prize: 0, reports: [], seenAt: Date.now() };
  const cards = (c) => { c.send(C2S.ARENA); return settle(c).then(() => session().arena.state.opponents); };

  it('gặp nhau trong danh sách đối thủ và trong bảng xếp hạng, người bị thách đấu cũng đổi điểm', async () => {
    const rival = await newPlayer('sasuke');
    const join = (id) => featureModel.save(id, 'arena', ARENA);
    const other = await reloadWith(rival, 'sasuke', (id) => { join(id); sql('UPDATE characters SET level = 60 WHERE id = ?').run(id); });
    const c = await reloadWith(await newPlayer('naruto'), 'naruto', (id) => { join(id); sql('UPDATE characters SET level = 60 WHERE id = ?').run(id); });
    const id = saved('sasuke').id;
    const opponents = await cards(c);
    assert.deepEqual(opponents.filter((o) => o.player), [{ player: id, beaten: false }]);
    assert.equal(opponents.length, 5);
    c.send(C2S.ARENA_RANKING);
    await settle(c);
    assert.ok(last(c, S2C.ARENA_RANKING));
    const { start, won } = await fight(c, C2S.ARENA_CHALLENGE, { guid: id, iswanted: false });
    assert.equal(start.blue[0].name, 'sasuke');
    await settle(other);
    const { points, reports } = stateOf('sasuke', 'arena');
    assert.ok(won ? points < 1000 : points === 1005);
    assert.deepEqual([reports.at(-1).name, reports.at(-1).own, reports.at(-1).won], ['naruto', false, !won]);
    assert.equal(session('sasuke').arena.state.points, points, 'người đang chơi thấy ngay');
  });

  it('vắng mặt thì điểm vẫn đổi, lúc vào lại có thư', async () => {
    let other = await reloadWith(await newPlayer('sasuke'), 'sasuke', (id) => { featureModel.save(id, 'arena', ARENA); sql('UPDATE characters SET level = 60 WHERE id = ?').run(id); });
    await leave(other, 'sasuke');
    const c = await grown(await newPlayer('naruto'), 'naruto');
    await cards(c);
    const { won } = await fight(c, C2S.ARENA_CHALLENGE, { guid: saved('sasuke').id, iswanted: false });
    const { points, away } = stateOf('sasuke', 'arena');
    assert.deepEqual([points - 1000, away > 0], [away, !won]);
    other = await reloadWith(other, 'sasuke', () => {});
    assert.deepEqual([session('sasuke').arena.state.away, session('sasuke').arena.state.points], [0, points]);
  });
});

describe('Đại chiến Làng Lá có người thật', () => {
  it('hai người vào hai phe, gặp nhau thì thành tích của cả hai cùng đổi', async () => {
    const a = await grown(await newPlayer('naruto'), 'naruto');
    const b = await grown(await newPlayer('sasuke'), 'sasuke');
    await at(EVENING, async () => {
      server.game.leafWar.round = null;
      for (const c of [a, b]) { c.send(C2S.LEAF_WAR); await settle(c); }
      const { me } = session().leafWar;
      assert.notEqual(me.camp, session('sasuke').leafWar.me.camp);
      const { random } = server.game.leafWar;
      server.game.leafWar.random = () => 0;
      const { start, won } = await fight(a, C2S.LEAF_WAR_FIGHT);
      server.game.leafWar.random = random;
      assert.equal(start.blue[0].name, 'sasuke');
      await settle(b);
      const [mine, theirs] = ['naruto', 'sasuke'].map((name) => stateOf(name, 'leafWar'));
      assert.deepEqual([mine.won, mine.lost, theirs.won, theirs.lost], won ? [1, 0, 0, 1] : [0, 1, 1, 0]);
      assert.deepEqual([mine.streak, theirs.streak], won ? [1, 0] : [0, 1]);
    });
  });
});

describe('Đại hải trình có người thật', () => {
  /** sasuke đang có thuyền chạy, naruto mở bảng. */
  async function sailing() {
    const owner = await grown(await newPlayer('sasuke'), 'sasuke', { silver: 0, fame: 0 });
    const c = await grown(await newPlayer('naruto'), 'naruto');
    session('sasuke').team.inventory.add(server.game.data.items.get(SHIPS[0].item), 1);
    owner.send(C2S.ESCORT_START, { ship: 1, path: 2 });
    await settle(owner);
    session('sasuke').escort.state.voyage.events = [];
    c.send(C2S.ESCORT_OPEN);
    await settle(c);
    return { c, owner, ship: () => session().escort.fleet.find((s) => s.path === 2) };
  }

  it('thấy thuyền của nhau, cướp được một lần, chủ thuyền nhận thư và mất một phần hàng', async () => {
    const { c, owner, ship } = await sailing();
    const { id } = saved('sasuke');
    assert.deepEqual([ship().player, ship().name, session().escort.fleet.length], [id, 'sasuke', PATHS.length]);
    const { won, start } = await fight(c, C2S.ESCORT_ROB, { guuid: id });
    assert.equal(start.blue[0].name, 'sasuke');
    await settle(owner);
    assert.equal(session('sasuke').escort.state.voyage.robbed, Number(won));
    assert.deepEqual([letters(owner).at(-1).index, letters(owner).at(-1).param[0]], [won ? 201 : 202, 'naruto']);
    const box = c.history.filter((m) => m.cmd === S2C.MESSAGE_BOX).length;
    c.send(C2S.ESCORT_ROB, { guuid: id });
    await settle(c);
    assert.deepEqual([c.history.filter((m) => m.cmd === S2C.MESSAGE_BOX).length, session().battle], [box + 1, null], 'mỗi thuyền chỉ gặp một lần');
  });

  it('chủ thuyền vắng mặt thì vẫn cướp được', async () => {
    const { c, owner } = await sailing();
    await leave(owner, 'sasuke');
    const { won } = await fight(c, C2S.ESCORT_ROB, { guuid: saved('sasuke').id });
    assert.equal(stateOf('sasuke', 'escort').voyage.robbed, Number(won));
  });

  it('mời bạn thật hộ tống: người kia nhận thư, đồng ý thì đi cùng và được chia uy danh', async () => {
    const owner = await grown(await newPlayer('naruto'), 'naruto');
    const guard = await grown(await newPlayer('sasuke'), 'sasuke', { fame: 0 });
    owner.send(C2S.FRIEND_ADD, { name: 'sasuke' });
    owner.send(C2S.GUARD_INVITE, { guardname: 'sasuke' });
    await settle(owner);
    assert.equal(letters(guard).length, 0, 'người kia chưa kết bạn lại');
    guard.send(C2S.FRIEND_ADD, { name: 'naruto' });
    await settle(guard);
    owner.send(C2S.FRIENDS);
    owner.send(C2S.GUARD_INVITE, { guardname: 'sasuke' });
    await settle(owner);
    await settle(guard);
    assert.deepEqual([letters(guard).at(-1).index, letters(guard).at(-1).param, lastJson(owner, S2C.GUARD_ANSWER)], [203, ['naruto'], undefined]);
    guard.send(C2S.GUARD_REPLY, { invitedname: 'naruto', isagree: true });
    await settle(guard);
    await settle(owner);
    assert.equal(lastJson(owner, S2C.GUARD_ANSWER).result, true);
    give(SHIPS[0].item, 1);
    owner.send(C2S.ESCORT_START, { ship: 1, path: 1 });
    await settle(owner);
    const { escort } = session();
    assert.deepEqual([escort.state.voyage.guard, escort.guardsLeft('sasuke')], ['sasuke', GUARD_TIMES - 1]);
    escort.state.voyage.start -= 3600;
    escort.advance();
    assert.equal(escort.state.voyage, null);
    assert.ok(session('sasuke').character.fame > 0);
    guard.send(C2S.GUARD_REPLY, { invitedname: 'naruto', isagree: true });
    await settle(guard);
    assert.equal(escort.guard, null, 'thư cũ không còn tác dụng');
  });

  it('có người hộ tống mạnh thì kẻ cướp bị đuổi', async () => {
    const { c, owner } = await sailing();
    session('sasuke').escort.state.voyage.guard = server.game.arenaBots.nameOf(1);
    session().escort.random = () => 0;
    c.send(C2S.ESCORT_ROB, { guuid: saved('sasuke').id });
    await settle(c);
    await settle(owner);
    assert.deepEqual([session().battle, letters(owner).at(-1).index, session('sasuke').escort.state.voyage.robbed], [null, 202, 0]);
  });
});
