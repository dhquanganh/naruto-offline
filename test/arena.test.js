import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { Arena, pointsLost, pointsWon, refreshPrice } from '../src/game/arena.js';
import { pointsOf, profileOf, titleOf } from '../src/game/arena-bots.js';
import { LOOK, boostWorks } from '../src/game/boosts.js';
import { C2S, S2C } from '../src/game/commands.js';
import { BOT_COUNT, ELITE_BOTS, START_POINTS } from '../src/game/data/arena.js';
import { today } from '../src/game/features.js';
import { MAX_LEVEL } from '../src/game/formulas.js';
import { fosterCap } from '../src/game/foster.js';
import { MAX_RANK } from '../src/game/gates.js';
import { Reader, readBattle } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'arena'").get().data);
const FRESH = { points: START_POINTS, fights: 1, streak: 0, fame: 0, wantedFame: 0, fameBought: 0, healed: 0, refreshes: 0, bestStreak: 0, claimed: [], hp: {}, opponents: [], wanted: null, freshAt: 0, prize: 0, reports: [] };
const player = async ({ arena = null, items = {}, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    for (const [item, count] of Object.entries(items)) sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, Number(item), count);
    if (arena) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'arena', ?)").run(id, JSON.stringify({ ...FRESH, day: today(), hpAt: Date.now(), seenAt: Date.now(), ...arena }));
  });
const readBoost = (r) => { const id = r.int(); r.ints(10); r.str(); r.list(() => [r.int(), r.float()]); return id; };
const readCard = (r) => {
  const card = { guid: r.str(), name: r.str(), title: r.str(), sex: r.int(), appr: r.int(), school: r.int(), level: r.int(), score: r.int(), place: r.int() };
  r.int();
  Object.assign(card, { points: r.int(), boost: readBoost(r) });
  readBoost(r);
  r.int();
  return { ...card, won: r.int(), lost: r.int(), beaten: r.int(), dressed: r.int() };
};
async function open(c) {
  c.send(C2S.ARENA);
  c.send(C2S.SKILL_INFO); // trả lời gói này là đã làm xong mọi lệnh trước đó
  await c.expect(S2C.SKILL_INFO);
  const r = new Reader(c.history.findLast((m) => m.cmd === S2C.ARENA_OPPONENTS).body);
  const info = { opponents: r.list(() => readCard(r)), wanted: readCard(r) };
  const [wait, refreshes, fame, wantedFame, famePrice, fameMax, sweepFame, fameBought, streak] = r.ints(9);
  return { ...info, wait, refreshes, fame, wantedFame, famePrice, fameMax, sweepFame, fameBought, streak, hp: r.list(() => r.int()) };
}
async function fight(c, cmd, data, look = () => {}) {
  c.send(cmd, data);
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  look(server.game.players().find((s) => s.battle).battle);
  c.send(C2S.BATTLE_SKIP);
  const award = await c.json(S2C.ARENA_AWARD);
  return { start, award, ...readBattle(await c.expect(S2C.BATTLE_DATA)).result };
}

describe('bot của đấu trường', () => {
  it('càng lên cao càng mạnh, cấp và điểm càng cao; mười người đầu vượt hẳn', () => {
    const ranks = [1, 5, 10, 11, 50, 100, 200, 300, 400, 500];
    const falls = (list) => list.every((v, i) => i === 0 || v <= list[i - 1]);
    assert.ok(falls(ranks.map(pointsOf)) && falls(ranks.map((r) => profileOf(r).level)) && falls(ranks.map((r) => profileOf(r).growth)));
    assert.deepEqual([profileOf(1).level, profileOf(ELITE_BOTS).level, profileOf(1).growth], [120, 120, 1]);
    assert.ok(profileOf(11).growth < 0.9);
    const { arenaBots } = server.game;
    const powers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 100, 300, 500].map((r) => arenaBots.get(r).score);
    assert.ok(falls(powers), String(powers));
    assert.ok(pointsOf(BOT_COUNT) > START_POINTS);
  });

  it('mười người đầu nâng hết mức mọi thứ mà người chơi cũng nâng được, có đủ bùa bán ở Cửa hàng', () => {
    const { arenaBots, data, recruitable } = server.game;
    const { session } = arenaBots.get(ELITE_BOTS);
    const { team, kekkei, gates, foster } = session;
    for (const id of team.formation.filter(Boolean)) {
      if (id !== 1) assert.equal(id, recruitable.stepsFrom(id).findLast(recruitable.canUse), 'bậc cao nhất');
      assert.equal(kekkei.levelOf(id), kekkei.maxLevel);
      assert.ok(gates.ranksOf(id).every((rank) => rank === MAX_RANK + 1), 'bát môn');
      assert.deepEqual(foster.pointsOf(id), Array(4).fill(fosterCap(MAX_LEVEL)));
      for (const { item, level, quality } of team.inventory.wornBy(id)) assert.deepEqual([level, quality], [MAX_LEVEL, Math.max(...item.qualities)]);
    }
    const ids = team.inventory.in('worn').map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, 'mỗi món một mã');
    const active = team.boosts.active.map((b) => data.boosts.get(b.id));
    const sold = data.sales.Buffshop.map(({ id }) => data.boosts.get(data.items.get(id)?.boost)).filter((b) => boostWorks(b) && !b.effects.some((e) => e.type === LOOK));
    for (const b of sold) assert.ok(active.some((own) => own.kind === b.kind && own.level >= b.level), b.name);
    const forms = new Set([...data.transforms.forms.values()].flatMap((f) => [f.boost, f.upgradeBoost]));
    const extra = active.filter((b) => !sold.includes(b) && !forms.has(b.id)).map((b) => b.id);
    assert.deepEqual(extra, [titleOf(pointsOf(ELITE_BOTS))].filter((id) => data.boosts.has(id)), 'ngoài bùa Cửa hàng chỉ có danh hiệu đấu trường và hình biến thân');
    assert.ok(!arenaBots.get(ELITE_BOTS + 1).session.kekkei, 'hạng 11 trở xuống giữ như cũ');
  });

  it('mỗi hạng một người cố định, tên không trùng, ra trận bằng đúng đồ và chỉ số của mình', () => {
    const { arenaBots } = server.game;
    const names = Array.from({ length: BOT_COUNT }, (_, i) => arenaBots.get(i + 1).name);
    assert.equal(new Set(names).size, BOT_COUNT);
    assert.equal(arenaBots.rankOfName(names[41]), 42);
    assert.deepEqual([arenaBots.rankOfGuid('bot-7'), arenaBots.rankOfGuid('bot-0'), arenaBots.rankOfGuid('bot-501'), arenaBots.rankOfGuid('x')], [7, 0, 0, 0]);
    const [fighter] = arenaBots.fighters(1);
    const own = arenaBots.get(1).session.team.battleSpecs({ pvp: true })[0];
    assert.deepEqual([fighter.hp, fighter.attack, fighter.defense], [own.hp, own.attack, own.defense], 'không ai được cộng thẳng chỉ số');
    assert.ok(arenaBots.get(1).session.team.inventory.in('worn').length > 0);
  });

  it('từ cấp 50 ai cũng mang linh thú, cấp càng cao thú càng mạnh', () => {
    const { arenaBots, data: { pets } } = server.game;
    const pet = (rank) => arenaBots.get(rank).session.pets.state.list.map((p) => pets.kinds.get(p.kind)[p.level - 1].props[0].value + (p.kind % 1000) / 10);
    const mean = (ranks) => { const all = ranks.flatMap(pet); return all.reduce((a, b) => a + b, 0) / all.length; };
    const byLevel = Object.groupBy(Array.from({ length: BOT_COUNT }, (_, i) => i + 1), (rank) => Math.floor(arenaBots.get(rank).level / 10));
    for (const [tens, ranks] of Object.entries(byLevel)) for (const rank of ranks) assert.equal(pet(rank).length, Number(tens) >= 5 ? arenaBots.get(rank).session.team.members.length : 0, `hạng ${rank}`);
    const means = [5, 7, 9, 12].map((tens) => mean(byLevel[tens]));
    assert.ok(means.every((v, i) => !i || v >= means[i - 1]) && means[3] > means[0], String(means));
    assert.deepEqual(new Set(arenaBots.get(1).session.pets.state.list.map((p) => [p.kind, p.level].join())), new Set(['20005,3']), 'mạnh nhất thì mang con mạnh nhất');
    assert.ok(arenaBots.fighters(1).every((f) => f.pet?.appr === 50_000), 'ra trận thì thú đi cùng');
  });
});

describe('đấu trường', () => {
  it('người mới đứng cuối, có năm đối thủ quanh hạng mình và một người bị truy nã', async () => {
    const c = await player();
    const board = await open(c);
    assert.equal(board.opponents.length, 5);
    assert.ok(board.opponents.every((o) => o.guid.startsWith('bot-') && o.score > 0 && o.title));
    assert.deepEqual(board.hp, [100, 0, 0]);
    assert.ok(board.wanted.place < Math.min(...board.opponents.map((o) => o.place)));
    assert.equal(board.fameMax, 60 * 300);
    const status = new Reader(c.history.findLast((m) => m.cmd === S2C.ARENA).body);
    assert.equal(status.int(), BOT_COUNT + 1);
  });

  it('chưa đủ cấp thì không vào được', async () => {
    const c = await player({ level: 19 });
    c.send(C2S.ARENA);
    assert.equal((await c.json(S2C.MESSAGE_BOX)).title, 'Chưa đủ cấp');
  });

  it('thắng thì lên điểm, thua thì mất; máu giữ lại cho trận sau', async () => {
    const c = await player({ level: 120, arena: { fights: 0 } });
    const { opponents } = await open(c);
    const target = opponents[0];
    const { result, award, start } = await fight(c, C2S.ARENA_CHALLENGE, { guid: target.guid, iswanted: false });
    assert.equal(start.blue.length, 3);
    const after = state();
    assert.equal(award.winpt, result === 0 ? target.won : -target.lost);
    assert.equal(after.points, START_POINTS + award.winpt);
    assert.deepEqual([after.fights, after.streak, after.opponents.filter((o) => o.beaten).length], [1, Number(result === 0), Number(result === 0)]);
    assert.ok(after.hp[1] <= 100);
    assert.equal((await c.json(S2C.ARENA_REPORT)).againstName, target.name);
    if (result === 0) {
      c.send(C2S.ARENA_CHALLENGE, { guid: target.guid, iswanted: false });
      await c.expect(S2C.FIGHT_REFUSED);
    }
  });

  it('hạ người có trong bảng xếp hạng; hết máu thì không đánh được', async () => {
    const c = await player({ arena: { hp: { 1: 1 } } });
    const { result } = await fight(c, C2S.ARENA_CHALLENGE_RANKED, { attack: 'bot-1' }, (battle) => assert.deepEqual(battle.drains, { red: true, blue: true }, 'PvP thì rút được phần trăm máu'));
    assert.notEqual(result, 0, 'hạng nhất không dễ thế');
    assert.equal(state().hp[1], 0);
    c.send(C2S.ARENA_CHALLENGE_RANKED, { attack: 'bot-1' });
    await c.expect(S2C.FIGHT_REFUSED);
    c.send(C2S.ARENA_CHALLENGE_RANKED, { attack: 'bot-400' });
    await c.expect(S2C.FIGHT_REFUSED);
  });

  it('bảng xếp hạng chèn người chơi vào đúng chỗ', async () => {
    const c = await player({ arena: { points: pointsOf(3) } });
    c.send(C2S.ARENA_RANKING);
    const r = new Reader(await c.expect(S2C.ARENA_RANKING));
    assert.equal(r.int(), 50);
    const first = readCard(r);
    assert.deepEqual([first.place, first.guid], [1, 'bot-1']);
    const arena = await open(c);
    assert.ok(arena.opponents.every((o) => o.place !== 3), 'hạng ba là của người chơi');
  });

  it('hồi máu bằng thuốc, đổi đối thủ tốn tiền, danh hiệu cộng chỉ số', async () => {
    const c = await player({ gold: 5, items: { 119002: 1 }, arena: { points: 2000, hp: { 1: 50 } } });
    await open(c);
    c.send(C2S.ARENA_HEAL, { pos: 1 });
    c.send(C2S.ARENA_REFRESH);
    c.send(C2S.ARENA_REFRESH); // lần hai giá 4, không đủ
    const board = await open(c);
    assert.deepEqual([board.hp[0], board.refreshes, saved('naruto').gold], [80, 1, 3]);
    assert.deepEqual([refreshPrice(0), refreshPrice(3)], [2, 8]);
    const session = { game: server.game, features: { get: () => ({ ...FRESH, day: today(), points: 2000, hpAt: 0, seenAt: 0 }), set() {} } };
    assert.deepEqual(new Arena(session).bonusOf(), { hp: 100 * (titleOf(2000) - 3000) });
  });

  it('xem được thông tin một bot, kèm đồ đang mặc', async () => {
    const c = await player();
    const bot = server.game.arenaBots.get(1);
    c.send(C2S.OTHER_ROLE, { name: bot.name });
    const r = new Reader(await c.expect(S2C.OTHER_ROLE));
    assert.equal(r.str(), bot.name);
  });

  it('điểm được nhiều hơn khi hạ người mạnh hơn', () => {
    assert.ok(pointsWon(1000, 3000) > pointsWon(1000, 1000) && pointsWon(3000, 1000) < pointsWon(1000, 1000));
    assert.ok(pointsLost(1000, 3000) < pointsLost(1000, 1000));
  });

  it('chuỗi thắng và thưởng hạng: nhận một lần', async () => {
    const c = await player({ arena: { bestStreak: 5, prize: 400 } });
    c.send(C2S.ARENA_STREAK, { prizeid: 1 });
    c.send(C2S.ARENA_STREAK, { prizeid: 1 });
    c.send(C2S.ARENA_STREAK, { prizeid: 2 });
    c.send(C2S.ARENA_PRIZE);
    c.send(C2S.ARENA_PRIZE);
    await open(c);
    assert.deepEqual([state().claimed, state().prize, saved('naruto').gift], [[1], 0, 10]);
  });

  it('sang ngày mới thì chốt thưởng theo hạng; vắng mặt lâu thì bị bot thách đấu', () => {
    const states = new Map([['arena', { ...FRESH, points: pointsOf(200), day: '2000-01-01', hpAt: 0, seenAt: 0 }]]);
    const said = [];
    const bot = server.game.arenaBots.get(1);
    const session = {
      game: server.game, character: { level: 60, id: 'a', name: 'A', sex: 0, heroId: 1 }, team: bot.session.team, look: 1, hero: bot.hero, send() {}, notify: (title) => said.push(title),
      features: { get: (key, fallback) => structuredClone(states.get(key) ?? fallback), set: (key, value) => states.set(key, value) },
    };
    session.team.sendWallet = () => {};
    const arena = new Arena(session, { now: () => 25 * 3_600_000, random: () => 0.5 });
    arena.catchUp();
    assert.deepEqual([said.length, arena.state.reports.length], [1, 3]);
    assert.ok(arena.state.reports.every((r) => !r.own && r.replay > 0), 'xem lại được trận đánh lúc mình vắng mặt');
    arena.send();
    assert.ok(arena.state.prize > 0 && arena.state.day === today());
  });
});

describe('đội hình và cấm thuật của bot', () => {
  const all = Array.from({ length: BOT_COUNT }, (_, i) => i + 1);

  it('đội hình đa dạng: nhẫn giả nào cũng có bot dùng, trong đội không trùng người, ai cũng ở bậc mà cấp đó lên được', () => {
    const { arenaBots, data, recruitable } = server.game;
    const used = new Map();
    for (const rank of all) {
      const { level, session: { team } } = arenaBots.get(rank);
      const mates = team.formation.slice(1).filter(Boolean);
      assert.equal(new Set(mates.map(recruitable.familyOf)).size, mates.length, 'không trùng người');
      for (const id of mates) {
        used.set(recruitable.familyOf(id), (used.get(recruitable.familyOf(id)) ?? 0) + 1);
        assert.ok((data.recruits.get(id)?.level ?? 0) <= level, `hạng ${rank}`);
      }
    }
    assert.equal(used.size, arenaBots.partners.length, 'nhẫn giả nào cũng có bot dùng');
  });

  it('bot mang đủ cấm thuật theo số ô đã mở, mỗi con một khác', () => {
    const { arenaBots } = server.game;
    const slots = (level) => (level < 15 ? 0 : level < 25 ? 1 : level < 40 ? 2 : 3);
    for (const rank of all) {
      const arts = arenaBots.artsOf(rank);
      assert.ok(arts.every(Boolean) && arts.length === Math.min(slots(arenaBots.get(rank).level), new Set(arts.map((a) => a.id)).size), `hạng ${rank}`);
      assert.ok(arts.length > 0);
    }
    assert.ok(new Set(all.map((rank) => arenaBots.artsOf(rank).map((a) => a.id).join())).size > 20);
  });

  it('vào trận: client nhận bùa và cấm thuật của bot; bot tự dùng cấm thuật và báo trước', async () => {
    const c = await player({ level: 120 });
    const { opponents } = await open(c);
    c.send(C2S.ARENA_CHALLENGE, { guid: opponents[0].guid, iswanted: false });
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    const [me, bot] = start.players;
    assert.deepEqual([start.players.length, bot.guid, bot.name], [2, opponents[0].guid, opponents[0].name]);
    assert.ok(bot.arts.length > 0 && me.guid !== bot.guid);
    assert.ok(start.blue.every((f) => f.guid === bot.guid) && start.red.every((f) => f.guid === me.guid));
    assert.deepEqual([start.pve, start.pvp], [true, false], 'không phải trận hai người cùng bấm');
    const seen = [];
    for (let i = 0; i < 80; i += 1) {
      c.send(C2S.BATTLE_NEXT_ROUND);
      const turn = readBattle(await c.expect(S2C.BATTLE_DATA));
      if (turn.launchArt) seen.push([turn.launchArt.isRed, turn.launchArt.art, turn.round[0].art?.id]);
      if (turn.result) break;
    }
    assert.ok(seen.length > 0, 'bot có dùng cấm thuật');
    for (const [isRed, id, used] of seen) assert.deepEqual([isRed, bot.arts.some((a) => a.id === id), used], [false, true, id]);
  });
});
