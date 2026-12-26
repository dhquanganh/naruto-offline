import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { weekStart } from '../src/game/calendar.js';
import { C2S, S2C } from '../src/game/commands.js';
import { NPC } from '../src/game/data/npcs.js';
import { LORD, STATUE, TIMES, TOURNAMENT } from '../src/game/data/tournament.js';
import { cupRank, cupShare, isCupRank } from '../src/game/cup-bots.js';
import { readBattle, readObject } from './game-client.js';
import { at, last, newPlayer, reloadWith, server, session, settle } from './game-player.js';
import { PASSWORD } from './helpers.js';

const WEEK = weekStart(new Date(2026, 11, 16, 12).getTime());
const during = (offset, work) => at(WEEK + offset, work);
const grown = (c, name = 'naruto') => reloadWith(c, name, () => sql('UPDATE characters SET level = 60 WHERE name = ?').run(name));
const cup = () => server.game.tournament;
const say = (c, command, id = NPC.CHAMPION) => c.send(C2S.CLICK_NPC, { id: [...session().npcs.values()].find((n) => n.id === id).uid, command, input: '' });
const firstOpponent = (c) => { const r = last(c, S2C.ARENA_OPPONENTS); r.int(); return r.str(); };
/** Bấm Xem lại: client mở trang này ở cửa sổ mới, dùng chung đăng nhập. */
async function press(id, name = 'naruto') {
  const { body: { token } } = await server.app.api('POST', '/auth/login', { body: { username: name, password: PASSWORD } });
  const res = await fetch(`${server.app.url}/xem-tran?id=${id}`, { headers: { authorization: `Bearer ${token}` } });
  return res.text();
}
/** Xem hết một bản ghi, trả về mọi gói trận đấu đã nhận. */
async function watchAll(c) {
  const seen = [readBattle(await c.expect(S2C.BATTLE_DATA))];
  while (!seen.at(-1).result && seen.length < 400) {
    c.send(C2S.BATTLE_NEXT_ROUND, { idx: seen.length });
    seen.push(readBattle(await c.expect(S2C.BATTLE_DATA)));
  }
  return seen;
}

afterEach(() => cup().stop());

describe('xem lại trận đấu', () => {
  it('trận đấu trường: bấm Xem lại thì phát lại đúng từng lượt, không thưởng, xong thì đánh tiếp được', async () => {
    const c = await grown(await newPlayer('naruto'));
    c.send(C2S.ARENA);
    await settle(c);
    c.send(C2S.ARENA_CHALLENGE, { guid: firstOpponent(c), iswanted: false });
    const first = readBattle(await c.expect(S2C.BATTLE_DATA));
    c.send(C2S.BATTLE_NEXT_ROUND, { idx: 1 });
    const turn = readBattle(await c.expect(S2C.BATTLE_DATA));
    c.send(C2S.BATTLE_SKIP);
    await settle(c);
    assert.equal(session().battle, null);
    const report = JSON.parse(c.history.findLast((m) => m.cmd === S2C.ARENA_REPORT).body.toString());
    assert.ok(report.seq > 0);

    c.inbox.length = 0;
    const before = sql('SELECT fame, exp, silver FROM characters').get();
    assert.match(await press(report.seq), /close\.js/);
    const seen = await watchAll(c);
    assert.deepEqual(seen[0].start, first.start, 'người xem vẫn đứng ở bên của mình');
    assert.deepEqual(seen[1].turn, turn.turn);
    assert.equal(seen.at(-1).result.result, report.suc, 'bỏ qua phần xem thì bản ghi vẫn đủ tới hết trận');
    await settle(c);
    assert.deepEqual([session().battle, session().duel, sql('SELECT fame, exp, silver FROM characters').get()], [null, null, before]);

    await press(report.seq);
    await c.expect(S2C.BATTLE_DATA);
    assert.match(await press(report.seq), /đang bận/);
    c.send(C2S.BATTLE_USE_SKILL, { idx: 0, powerup: false });
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).launch.skill, 0, 'chỉ xem, nút chiêu không có tác dụng');
    c.send(C2S.BATTLE_SKIP);
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, report.suc);
    await press(report.seq);
    c.send(C2S.BATTLE_ESCAPE);
    await settle(c);
    assert.equal(session().battle, null, 'thoát giữa chừng cũng được');
  });

  it('không có bản ghi, chưa vào game, chưa đăng nhập thì báo lý do', async () => {
    const c = await newPlayer('naruto');
    assert.match(await press(0), /không có bản ghi/);
    assert.match(await press('abc'), /không có bản ghi/);
    await c.close();
    assert.match(await press(1), /vào game trước/);
    const res = await fetch(`${server.app.url}/xem-tran?id=1`, { redirect: 'manual' });
    assert.equal(res.headers.get('location'), '/launcher/login.php');
  });
});

describe('giải liên server: bot, bản ghi và tượng nhà vô địch', () => {
  it('bot dự giải mạnh dần đều theo cài đặt, không phải bot của đấu trường', async () => {
    assert.deepEqual([isCupRank(500), isCupRank(cupRank(0, 0.5)), cupShare(cupRank(7, 0.85))], [false, true, 0.85]);
    const rules = { ...TOURNAMENT, prizes: TOURNAMENT.prizes.map(() => ({ prize: { reward: { gift: 1 }, items: [] } })) }; // bộ dữ liệu giả không có những món thật
    server.game.settings.save('tournament', { ...rules, weakest: 0.3, strongest: 0.8 });
    await during(TIMES.signUpEnds + 1000, async () => {
      const { arenaBots } = server.game;
      const shares = cup().results().field.map((f) => cupShare(arenaBots.rankOfGuid(f.guid))).sort((a, b) => a - b);
      assert.deepEqual([shares.length, shares[0], shares.at(-1)], [64, 0.3, 0.8]);
      assert.equal(new Set(cup().results().field.map((f) => f.name)).size, 64, 'không ai trùng tên');
      assert.ok(cup().results().field.every((f) => f.level === 120));
      const [weak, strong] = [0.3, 1].map((share) => arenaBots.get(cupRank(3, share)).score);
      assert.ok(strong > weak);
    });
    server.game.settings.reset('tournament');
    assert.throws(() => server.game.settings.save('tournament', { ...rules, weakest: 0.9, strongest: 0.8 }), /không được yếu hơn/);
  });

  it('mọi trận đều có bản ghi, kể cả trận của người khác; bản ghi cũ bị dọn', async () => {
    const c = await grown(await newPlayer('naruto'));
    c.send(C2S.TOURNAMENT_SIGN_UP);
    await settle(c);
    await during(TIMES.stages[4] + 60_000, async () => {
      const results = cup().results();
      const ids = [...results.rounds.flat().map((m) => m[3]), ...results.reports.flat()];
      assert.ok(ids.every((id) => id > 0) && new Set(ids).size === ids.length);
      assert.deepEqual(results.reports.map((r) => r.length), results.games.map((g) => g.length));
      c.send(C2S.TOURNAMENT_RECORD);
      await settle(c);
      const r = last(c, S2C.TOURNAMENT_RECORD);
      r.int();
      const mine = r.list(() => { r.str(); r.str(); r.int(); return r.list(() => r.ints(2)[1]); }).flat();
      assert.ok(mine.length > 0 && mine.every((id) => ids.includes(id)));
      c.inbox.length = 0;
      await press(results.reports.at(-1)[0]);
      const seen = await watchAll(c);
      assert.equal(seen.at(-1).result.result, results.games.at(-1)[0], 'trận chung kết phát ra đúng kết quả');
      assert.ok(seen[0].start.red.length && seen[0].start.blue.length);
    });
    await during(3 * 7 * 86_400_000 + TIMES.signUpEnds + 1000, () => {
      cup().results();
      const weeks = sql('SELECT DISTINCT made_at FROM replays').all();
      assert.equal(weeks.length, 1);
    });
  });

  it('chưa có kỳ nào thì tính sẵn kỳ trước ở sau lưng rồi dựng tượng; bấm vào xem được chung kết và đội hình', async () => {
    const c = await newPlayer('naruto');
    assert.equal(cup().champion(), null);
    await new Promise((done) => { cup().prepare(done); });
    const champion = cup().champion();
    assert.ok(champion.fighter.name && champion.second.name !== champion.fighter.name && champion.final.length >= 2);
    session().championChanged();
    await settle(c);
    const statues = () => c.history.filter((m) => m.cmd === S2C.OBJECT_APPEAR).map((m) => readObject(m.body)).filter((o) => o.type === 2 && o.id === NPC.CHAMPION);
    assert.deepEqual([statues().length, STATUE.apprs.includes(statues()[0].appr), statues()[0].name], [1, true, `Vô địch: ${champion.fighter.name}`]);
    session().championChanged();
    await settle(c);
    assert.equal([...session().npcs.values()].filter((n) => n.id === NPC.CHAMPION).length, 1, 'thay tượng chứ không dựng thêm');

    say(c, '@main');
    assert.match((await c.json(S2C.NPC_DIALOG)).options, /Xem lại trận chung kết.*Đội hình nhà vô địch/);
    say(c, '@tournament_champion');
    assert.match((await c.json(S2C.NPC_DIALOG)).tell, new RegExp(`^${champion.fighter.name}, cấp 120, ra trận cùng .+ và .+\\.$`));
    say(c, '@tournament_final');
    const { options } = await c.json(S2C.NPC_DIALOG);
    assert.equal(options.match(/Xem ván/g).length, champion.final.length);
    c.inbox.length = 0;
    say(c, '@tournament_final_1');
    assert.ok((await watchAll(c)).length > 1);
    const again = await reloadWith(c, 'naruto', () => {});
    assert.ok([...session().npcs.values()].some((n) => n.id === NPC.CHAMPION), 'vào lại vẫn còn tượng');
    await again.close();
  });

  it('nhà vô địch là người chơi: có danh hiệu một lần mỗi kỳ, vào game thì cả server biết', async () => {
    const other = await newPlayer('sasuke');
    let c = await newPlayer('naruto');
    await new Promise((done) => { cup().prepare(done); });
    const { last: before } = cup();
    const seat = before.results.bracket.at(-1);
    before.results.field[before.results.seeds[seat - 1]] = { ...before.results.field[0], guid: session().character.id, name: 'naruto', zone: 'S1 Làng Lá' };
    const state = JSON.parse(sql("SELECT data FROM world_state WHERE name = 'tournament'").get().data);
    sql("UPDATE world_state SET data = ? WHERE name = 'tournament'").run(JSON.stringify({ ...state, last: before }));
    server.game.data.boosts.set(LORD.boost, { id: LORD.boost, name: 'Chúa tể', icon: 1, location: 0, effect: 0, kind: 22_004, level: 1, timing: 1, seconds: 1000, clearing: 0, scope: 0, effects: [{ type: 37, value: 100 }] });
    const news = () => other.history.filter((m) => m.cmd === S2C.ANNOUNCEMENT).map((m) => JSON.parse(m.body.toString()).msg).filter((t) => t.includes('Quán quân liên server'));
    c = await reloadWith(c, 'naruto', () => {});
    await settle(other);
    assert.equal(news().length, 1);
    const holds = () => session().team.boosts.active.some((b) => b.id === LORD.boost);
    assert.equal(holds(), true);
    session().team.boosts.clear(LORD.boost);
    session().championChanged();
    assert.equal(holds(), false, 'mỗi kỳ chỉ trao một lần');
    server.game.data.boosts.delete(LORD.boost);
    await settle(c);
  });
});
