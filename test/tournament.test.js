import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { QUALIFIER, TIMES, TOURNAMENT } from '../src/game/data/tournament.js';
import { weekStart } from '../src/game/metrics.js';
import { Reader } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const BETS = TOURNAMENT.bets.map(({ low, middle, high }) => [low, middle, high]);
const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const session = (name = 'naruto') => server.game.players().find((s) => s.character.name === name);
const last = (c, cmd) => { const m = c.history.findLast((h) => h.cmd === cmd); return m && new Reader(m.body); };
const WEEK = weekStart(new Date(2026, 11, 16, 12).getTime());
const at = async (offset, work) => { const { clock } = server.game; server.game.clock = () => WEEK + offset; try { return await work(); } finally { server.game.clock = clock; } };
const grown = (c, name = 'naruto') => reloadWith(c, name, () => sql('UPDATE characters SET level = 60, gold = 5000 WHERE name = ?').run(name));
const MINUTE = 60_000;
const fighter = (r) => {
  const [guid, name] = [r.str(), r.str()];
  r.ints(3); r.str();
  const zone = r.str();
  r.ints(3);
  return { guid, name, zone, record: r.list(() => { r.str(); r.str(); r.int(); return r.list(() => r.ints(2)[0]); }) };
};
const betting = (r) => { const state = r.int(); if (state === 1) return { state, options: r.list(() => r.int()) }; return state === 2 ? { state, name: r.str(), zone: r.str(), money: r.int() } : { state }; };
const bracket = (c) => {
  const r = last(c, S2C.TOURNAMENT_BRACKET);
  const [stage] = r.ints(2);
  return { stage, fighters: r.list(() => fighter(r)), slots: r.list(() => r.int()), games: r.list(() => r.list(() => r.ints(2)[0])), bet: betting(r), states: r.list(() => r.ints(2)[0]) };
};

describe('giải đấu liên server', () => {
  it('chưa đủ cấp thì không có nút; ghi danh từ cấp 50, một lần', async () => {
    let c = await newPlayer('naruto');
    await settle(c);
    assert.equal(last(c, S2C.TOURNAMENT_TIMES), undefined);
    c.send(C2S.TOURNAMENT_SIGN_UP);
    await settle(c);
    assert.equal(server.game.tournament.signed(session().character.id), false);
    c = await grown(c);
    await settle(c);
    assert.ok(last(c, S2C.TOURNAMENT_TIMES));
    c.send(C2S.TOURNAMENT_OPEN);
    for (let i = 0; i < 2; i += 1) c.send(C2S.TOURNAMENT_SIGN_UP);
    await settle(c);
    const r = last(c, S2C.TOURNAMENT_SIGN_UP);
    assert.deepEqual([r.int() >= 1, r.bool()], [true, true]);
  });

  it('vòng loại: thua ba trận thì bị loại, mỗi vòng xem trận của mình, đoán đúng được gấp đôi', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    c.send(C2S.TOURNAMENT_SIGN_UP);
    await settle(c);
    await at(TIMES.signUpEnds + MINUTE, async () => {
      c.send(C2S.TOURNAMENT_OPEN);
      await settle(c);
      const results = server.game.tournament.results();
      assert.equal(results.field.length, QUALIFIER.field);
      const losses = results.field.map((_, i) => results.rounds.flat().filter(([a, b, w]) => (a === i || b === i) && w !== i).length);
      assert.ok(losses.every((n) => n <= QUALIFIER.losses) && results.rounds.length <= QUALIFIER.rounds);
      const r = last(c, S2C.TOURNAMENT_QUALIFIER);
      assert.equal(r.int(), 1);
      const [red, blue] = [fighter(r), fighter(r)];
      assert.ok([red.name, blue.name].includes('naruto'));
      assert.deepEqual(betting(r), { state: 1, options: BETS[0] });
      const { winner } = server.game.tournament.matchOf(results, 0, red.guid);
      const { gold, gift } = saved('naruto');
      for (const type of [1, 0]) c.send(C2S.TOURNAMENT_BET, { guid: results.field[winner].guid, type });
      c.send(C2S.TOURNAMENT_BET, { guid: 'khong co', type: 0 });
      await settle(c);
      assert.equal(gold + gift - saved('naruto').gold - saved('naruto').gift, BETS[0][1], 'mỗi trận đặt một lần');
      session().tournament.giftBefore = saved('naruto').gift;
    });
    await at(TIMES.signUpEnds + TIMES.round + MINUTE, async () => {
      const { giftBefore } = session().tournament;
      for (let i = 0; i < 2; i += 1) c.send(C2S.TOURNAMENT_OPEN);
      c.send(C2S.TOURNAMENT_BETS);
      c.send(C2S.TOURNAMENT_RECORD);
      await settle(c);
      assert.equal(saved('naruto').gift - giftBefore, BETS[0][1] * 2);
      const bets = last(c, S2C.TOURNAMENT_BETS);
      assert.deepEqual(bets.list(() => { bets.str(); bets.str(); const round = bets.int(); const won = bets.bool(); const money = bets.int(); bets.list(() => bets.int()); return [round, won, money]; }), [[0, true, BETS[0][1]]]);
      const record = last(c, S2C.TOURNAMENT_RECORD);
      assert.equal(record.int(), 1);
      assert.equal(record.list(() => { record.str(); record.str(); const round = record.int(); record.list(() => record.ints(2)); return round; }).length, 1);
    });
  });

  it('vòng chung kết hé lộ dần từng vòng; xong giải thì nhận thưởng một lần', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    c.send(C2S.TOURNAMENT_SIGN_UP);
    await settle(c);
    for (const [stage, known] of [[1, 32], [2, 48], [5, 62]]) {
      await at(TIMES.stages[stage - 1] - MINUTE, async () => {
        c.send(C2S.TOURNAMENT_OPEN);
        await settle(c);
        const b = bracket(c);
        assert.deepEqual([b.stage, b.fighters.length, b.slots.length, b.slots.filter(Boolean).length, b.states.length, b.bet.options], [stage, 32, 63, known, 5, BETS[stage]]);
        assert.ok(b.games.slice(32, known).every((g) => g.length >= 2 && g.length <= 3));
        assert.equal(session().tournament.hasPrize, false);
      });
    }
    await at(TIMES.stages[4] + MINUTE, async () => {
      c.send(C2S.TOURNAMENT_OPEN);
      await settle(c);
      const b = bracket(c);
      assert.ok(b.slots[62] === b.slots[60] || b.slots[62] === b.slots[61]);
      assert.equal(b.bet.state, 0);
      assert.equal(session().tournament.hasPrize, true);
      const depth = server.game.tournament.depthOf(server.game.tournament.results(), session().character.id);
      const { gift } = saved('naruto');
      for (let i = 0; i < 2; i += 1) c.send(C2S.TOURNAMENT_PRIZE);
      c.send(C2S.TOURNAMENT_WORTH);
      c.send(C2S.TOURNAMENT_ZONES);
      await settle(c);
      assert.equal(saved('naruto').gift - gift, TOURNAMENT.prizes[depth + 1].prize.reward.gift);
      const worth = last(c, S2C.TOURNAMENT_WORTH);
      assert.equal(worth.list(() => { worth.str(); worth.str(); return worth.int(); }).length, 20);
    });
    await at(7 * 86_400_000 + MINUTE, async () => {
      assert.equal(session().tournament.hasPrize, false, 'đã nhận rồi');
      assert.equal(server.game.tournament.signed(session().character.id), false, 'kỳ mới ghi danh lại');
    });
  });
});
