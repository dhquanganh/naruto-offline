import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { Achievements } from '../src/game/achievements.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ACHIEVEMENTS } from '../src/game/data/achievements.js';
import { expToNext } from '../src/game/formulas.js';
import { Reader } from './game-client.js';
import { NPC } from '../src/game/data/npcs.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const ALL = ACHIEVEMENTS.flatMap((g) => g.list);
const TASK = 900_000;
const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'achievements'").get().data);
const player = async ({ counts = null, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    if (counts) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'achievements', ?)").run(id, JSON.stringify({ counts, runs: {}, kinds: {}, claimed: [] }));
  });

/** Bộ đếm đứng riêng: mọi hệ thống khác đều trống. */
function counter() {
  const sent = [];
  const empty = { countByRank: () => [0, 0, 0, 0], book: { levels: [1, 1, 0, 0], entries: { art: [] }, hasTopSkill: false }, inventory: { in: () => [] }, formation: [1, 0, 0] };
  const session = {
    game: server.game, character: { level: 60 }, team: empty, gates: { topRank: 0 }, farm: { state: { fields: [1, 2, 3] } }, arena: { state: { fights: 0, points: 0 } }, transform: { state: { evolved: [] } },
    story: { campaign: { starsOf: () => 0 }, log: { isDone: () => false } }, elites: { hasPassed: () => false }, expeditions: { state: { best: {} } },
    features: { get: (_, fallback) => structuredClone(fallback), set() {} }, send: ([cmd]) => sent.push(cmd), rewards: [], reward(r) { this.rewards.push(r); },
  };
  const achievements = new Achievements(session);
  const progress = (id) => achievements.progress(ALL.find((a) => a.id === id));
  return { achievements, progress, session, sent };
}

describe('thành tựu', () => {
  it('mã không trùng, mốc và thưởng đều có, tiến độ nào cũng đọc được', () => {
    assert.equal(new Set(ALL.map((a) => a.id)).size, ALL.length);
    assert.ok(ALL.every((a) => a.goal > 0 && a.points > 0 && a.exp > 0 && a.silver > 0 && a.panel && a.name && a.desc));
    const { progress } = counter();
    assert.deepEqual(ALL.filter((a) => progress(a.id) >= a.goal).map((a) => a.id), [500, 510, 520, 1650, 1796]);
  });

  it('đếm tổng, chuỗi liên tiếp, kỷ lục và số loại', () => {
    const { achievements: a, progress } = counter();
    a.count('cat');
    a.count('cat', 5);
    a.count('không ai theo dõi');
    assert.deepEqual([progress(1730), progress(1731), a.state.counts['không ai theo dõi']], [1, 6, undefined]);
    for (const hit of [true, true, false, true]) a.streak('gestureHits', hit);
    assert.equal(progress(1632), 2, 'đứt chuỗi vẫn giữ kỷ lục');
    a.streak('gestureHits', true);
    a.streak('gestureHits', true);
    assert.equal(progress(1632), 3);
    a.best('crystalS', 4);
    a.best('crystalS', 2);
    assert.equal(progress(1690), 4);
    for (const kind of [1, 2, 2, 3]) a.collect('crystalKinds', kind);
    assert.equal(progress(1691), 3);
    a.earned({ silver: 60_000_000, exp: 5 });
    a.earned({ silver: 60_000_000 });
    assert.equal(progress(2030), 100_000_000);
  });

  it('chỉ hiện mục chờ nhận và mỗi nhóm một mục gần xong, đổi gì báo nấy', () => {
    const { achievements: a, sent } = counter();
    const shown = a.tasks().map((t) => t.quest.id - TASK);
    assert.equal(shown.length, 5 + ACHIEVEMENTS.length);
    a.count('cat'); // xong một mục, không phải mục đang gợi ý
    assert.ok(sent.includes(S2C.ADD_TASK));
    sent.length = 0;
    a.claim(TASK + 1730);
    assert.ok(sent.includes(S2C.DELETE_TASK) && a.isClaimed(1730));
    a.claim(TASK + 1730);
    a.claim(TASK + 1731);
    assert.deepEqual(a.state.claimed, [1730]);
  });

  it('vào game thì nằm ở nhánh Sự kiện, nhận được qua bảng Nhiệm vụ', async () => {
    const c = await player({ silver: 0, exp: 0 });
    const list = c.history.findLast((m) => m.cmd === S2C.TASK_LIST).body;
    assert.ok(list.includes(Buffer.from('Thành tựu: Nhân vật đạt cấp 40.')));
    c.send(C2S.CLAIM_QUEST, { id: TASK + 500 });
    c.send(C2S.CLAIM_QUEST, { id: TASK + 500 });
    c.send(C2S.CLAIM_QUEST, { id: TASK + 530 }); // chưa tới cấp 70
    await settle(c);
    assert.deepEqual([state().claimed, saved('naruto').silver, saved('naruto').exp], [[500], 100_000, Math.min(200_000, Math.round(expToNext(60) / 2))]);
  });

  it('dưới cấp 10 thì chưa hiện', async () => {
    const c = await player({ level: 9 });
    assert.equal(c.history.findLast((m) => m.cmd === S2C.TASK_LIST).body.includes(Buffer.from('Thành tựu:')), false);
  });

  it('việc làm trong game được đếm', async () => {
    const c = await player({ gold: 1000, counts: { cat: 99 } });
    c.send(C2S.FORTUNE_CAT);
    await settle(c);
    assert.equal(state().counts.cat, 100);
    assert.ok(state().counts['earned:silver'] > 0);
  });

  it('hỏi Iruka để xem đủ danh sách và nhận hết một lượt', async () => {
    const c = await player();
    const uid = c.npcs?.[NPC.IRUKA]?.uid ?? Object.values(c.npcs).find((n) => n.name === 'Iruka').uid;
    const ask = async (command) => { c.send(C2S.CLICK_NPC, { id: uid, command, input: '' }); return c.json(S2C.NPC_DIALOG); };
    const first = await ask('@call_achievements');
    assert.match(first.tell, new RegExp(`0/${ALL.length}`));
    assert.match(first.options, /@achievements_claim/);
    const page = await ask('@achievements_training_1');
    assert.match(page.options, /trang 3\//);
    assert.ok(page.tell.split('<br>').length <= 3 && page.options.split('<br>').length <= 3, 'khung hội thoại chỉ đủ ba dòng');
    assert.equal(c.history.some((m) => m.cmd === S2C.CLOSE_NPC_DIALOG), false, 'còn nói tiếp thì không được đóng');
    const after = await ask('@achievements_claim');
    assert.doesNotMatch(after.options, /@achievements_claim/);
    assert.deepEqual(state().claimed.sort((a, b) => a - b), [500, 510, 520, 1650, 1796]);
  });
});
