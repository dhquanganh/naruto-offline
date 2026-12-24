import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { CHAPTERS, STAGES, stageKey } from '../src/game/data/chapters.js';
import { NPC } from '../src/game/data/npcs.js';
import { QUESTS } from '../src/game/data/quests.js';
import { SWORD } from './fixtures.js';
import { Reader, readBattle, readChapterRank, readNewTask, readObject, readTaskList, readTaskUpdate, readWorldPoint } from './game-client.js';
import { cell, inTown, newPlayer, saved, server, signIn, talk, win } from './game-player.js';

const MAIN = QUESTS.filter((q) => q.main);

const claim = async (c, id) => {
  c.send(C2S.CLAIM_QUEST, { id });
  assert.equal((await c.json(S2C.DELETE_TASK)).id, id);
  return readNewTask(await c.expect(S2C.ADD_TASK));
};
const done = async (c, id) => {
  const u = readTaskUpdate(await c.expect(S2C.UPDATE_TASK));
  assert.deepEqual([u.id, u.states[0].state >= u.states[0].goal], [id, true]);
};
const questRows = () => sql('SELECT quest_id, progress, done FROM character_quests ORDER BY quest_id').all().map((r) => Object.values(r));
const starRows = () => sql('SELECT stage_id, stars FROM character_stages ORDER BY stage_id').all().map((r) => Object.values(r));

/** Đi tới nhiệm vụ chính cho trước bằng cách ghi thẳng tiến độ, rồi đăng nhập lại. */
async function at(questId, { stars = {}, level = 20 } = {}) {
  const c = await newPlayer('naruto');
  await c.close();
  const { id } = saved('naruto');
  for (const q of MAIN.slice(0, MAIN.findIndex((m) => m.id === questId))) {
    sql('INSERT INTO character_quests VALUES (?, ?, 0, 1)').run(id, q.id);
    if (q.objective.stage) sql('INSERT INTO character_stages VALUES (?, ?, 3)').run(id, q.objective.stage);
  }
  for (const [stage, count] of Object.entries(stars)) sql('INSERT OR REPLACE INTO character_stages VALUES (?, ?, ?)').run(id, stage, count);
  sql('UPDATE characters SET level = ?').run(level);
  const again = await signIn('naruto');
  again.send(C2S.ENTER_GAME);
  await again.expect(S2C.WORLD_MAP_END);
  const points = again.history.filter((m) => m.cmd === S2C.WORLD_MAP_POINT).map((m) => readWorldPoint(m.body));
  again.chapters = new Map(points.map((p) => [p.seq, p]));
  await inTown(again);
  again.tasks = readTaskList(await again.expect(S2C.TASK_LIST));
  return again;
}

/** Vào ải và đọc quái đầu tiên. */
async function enter(c, id) {
  c.send(C2S.ENTER_STAGE, { id });
  const scene = await c.json(S2C.SCENE_INFO);
  assert.deepEqual([scene.no, scene.dup, scene.dupId, scene.ui], [id, true, id, 2]);
  await c.expect(S2C.SELF_OBJECT);
  return readObject(await c.expect(S2C.OBJECT_APPEAR));
}
const drama = async (c, id) => {
  assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, id);
  c.send(C2S.DRAMA_COMPLETE, { dId: id });
};
/** Đứng cạnh quái rồi đánh thắng. */
const beat = (c, foe) => {
  c.send(C2S.MOVE_END, { x: foe.x + 50, y: foe.y, at: '0', pet: false });
  return win(c, foe.uid);
};
/** Phân cảnh tự gọi trận đấu, nhân vật đứng xa cũng được. */
const beatInDrama = (c, foe) => win(c, foe.uid, C2S.DRAMA_BATTLE);

/** Cho mọi quái của ải máu nhiều tới mức không thể hạ trong lúc chạy fn. */
async function withToughFoes(id, fn) {
  const { foes } = server.game.places.get(stageKey(id));
  const normal = foes.map((f) => f.tough);
  foes.forEach((f) => { f.tough = 1e4; });
  try {
    await fn();
  } finally {
    foes.forEach((f, i) => { f.tough = normal[i]; });
  }
}

describe('nhiệm vụ', () => {
  it('nhân vật mới xem phân cảnh mở màn, có nhiệm vụ đầu tiên, NPC có dấu báo', async () => {
    const c = await newPlayer('naruto');
    assert.ok(c.npcs[NPC.HOKAGE].effect > 0);
    assert.equal(c.npcs[NPC.IRUKA].effect, 0);
    assert.ok(!c.npcs[NPC.TSUNADE], 'Tsunade chưa về làng');
    assert.ok(Object.values(c.npcs).every((n) => n.interactive && n.reach > 0 && !n.notice));
    const uis = new Reader(c.history.find((m) => m.cmd === S2C.OPENED_UIS).body);
    const opened = uis.list(() => ({ id: uis.int(), guides: uis.list(() => uis.int()) }));
    assert.ok(opened.some((u) => u.id === 18), 'bảng Nhiệm vụ phải mở được để nhận thưởng');
    assert.ok(opened.some((u) => u.id === 106), 'bảng sao của chương');
    assert.ok(opened.every((u) => u.guides.includes(1)), 'nếu không, màn hướng dẫn của client khóa bảng');
    const [task, ...rest] = readTaskList(c.history.find((m) => m.cmd === S2C.TASK_LIST).body);
    assert.deepEqual([task.id, task.kind, rest.length], [4000, 0, 0]);
    assert.equal(task.trace, `Gặp <Hokage Đệ Tam|key="1">[10001,3:${NPC.HOKAGE}]`);
  });

  it('nói chuyện, xem phân cảnh, nhận thưởng, mở nhiệm vụ sau; không nhận sớm hay nhận hai lần được', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.CLAIM_QUEST, { id: 4000 });
    assert.deepEqual((await talk(c, NPC.NARUTO)).labels, ['Tạm biệt']);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.DELETE_TASK));

    assert.match((await talk(c, NPC.HOKAGE, 0)).tell, /Jiraiya/);
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 168);
    c.send(C2S.DRAMA_COMPLETE, { dId: 99 });
    c.send(C2S.CLAIM_QUEST, { id: 4000 });
    await talk(c, NPC.NARUTO);
    assert.deepEqual(questRows(), [], 'phân cảnh phải diễn xong mới tính');
    c.send(C2S.DRAMA_COMPLETE, { dId: 168 });
    await done(c, 4000);
    await c.expect(S2C.OBJECT_DISAPPEAR);
    const hokage = readObject(await c.expect(S2C.OBJECT_APPEAR));
    assert.deepEqual([hokage.id, hokage.effect], [NPC.HOKAGE, 0]);
    assert.equal((await claim(c, 4000)).id, 2);
    c.send(C2S.CLAIM_QUEST, { id: 4000 });
    assert.doesNotMatch((await talk(c, NPC.HOKAGE)).tell, /Jiraiya/);
    assert.ok(saved('naruto').silver > 0);
    assert.deepEqual(questRows(), [[4000, 0, 1]]);
  });

  it('phân cảnh ở nơi khác: đi tới đó xem rồi quay về làng', async () => {
    const c = await at(15);
    await talk(c, NPC.HOKAGE, 0);
    assert.equal((await c.json(S2C.SCENE_INFO)).no, 2008);
    await drama(c, 15);
    await done(c, 15);
    await inTown(c);
  });

  it('Tsunade thay chỗ Hokage Đệ Tam khi cốt truyện tới đó', async () => {
    const c = await at(90, { level: 58 });
    await talk(c, NPC.HOKAGE, 0);
    await drama(c, 90);
    await inTown(c);
    c.send(C2S.CLAIM_QUEST, { id: 90 });
    await c.expect(S2C.ADD_TASK);
    const npc = readObject(await c.expect(S2C.OBJECT_APPEAR));
    assert.deepEqual([npc.id, npc.effect > 0], [NPC.TSUNADE, true]);
    c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.HOKAGE].uid, command: '@main', input: '' });
    c.send(C2S.CLICK_NPC, { id: npc.uid, command: '@main', input: '' });
    assert.equal((await c.json(S2C.NPC_DIALOG)).id, npc.uid, 'NPC đã rời đi thì không trả lời nữa');
  });

  it('nhiệm vụ luyện tập đếm số trận thắng và làm lại được', async () => {
    const c = await at(5);
    assert.deepEqual(c.tasks.map((t) => [t.id, t.kind]), [[5, 0], [9103, 1], [9100, 1]]);
    c.send(C2S.CALL_FUNCTION, { guide: 'quest_9100' });
    await c.expect(S2C.SELF_OBJECT);
    const counts = [];
    const nearest = { 1000: cell(9, 6), 1001: cell(18, 6), 1002: cell(21, 10) };
    for (const [uid, spot] of Object.entries(nearest)) {
      c.send(C2S.MOVE_END, spot);
      const { blue } = await win(c, undefined, C2S.CALL_FUNCTION, { guide: 'quest_9100' });
      assert.equal(blue[0].id, 1_000_000 + Number(uid), 'bấm nhiệm vụ thì đánh quái gần nhất');
      counts.push(readTaskUpdate(await c.expect(S2C.UPDATE_TASK)).states[0]);
    }
    assert.deepEqual(counts.map((n) => n.state), [1, 2, 3]);
    assert.deepEqual(counts[2], { key: 1, type: 1, state: 3, goal: 3 });
    const again = await claim(c, 9100);
    assert.deepEqual([again.id, again.states[0].state], [9100, 0]);
    assert.deepEqual(questRows().at(-1), [9100, 0, 0]);
  });

  it('chuỗi nhiệm vụ liền mạch, mọi nơi và NPC được nhắc tới đều tồn tại', () => {
    const { places, pace } = server.game;
    const ids = new Set(QUESTS.map((q) => q.id));
    assert.equal(ids.size, QUESTS.length);
    for (const q of QUESTS) {
      const { npc, place, at: spot, stage, acts } = q.objective;
      assert.ok(!q.after || ids.has(q.after), q.name);
      if (npc) assert.ok(places.get('town').npcs.some((n) => n.id === npc), q.name);
      if (spot) assert.ok(places.get(spot).npcs.some((n) => n.id === npc), q.name);
      if (place) assert.ok(places.has(place), q.name);
      if (stage) assert.ok(STAGES.has(stage), q.name);
      if (acts) assert.ok(acts.length && acts.every((a) => a.dramas && (stage || a.foes)), q.name);
      if (q.main) assert.ok(pace.get(q.id).exp > 0, q.name);
    }
    const order = [...STAGES.keys()];
    const targets = [...new Set(MAIN.filter((q) => q.objective.stage).map((q) => q.objective.stage))];
    assert.deepEqual(targets, targets.toSorted((a, b) => order.indexOf(a) - order.indexOf(b)), 'cốt truyện đi đúng thứ tự các ải');
    for (const c of CHAPTERS) assert.ok(targets.includes(c.stages.at(-1).id), `${c.title} có nhiệm vụ Thủ Lĩnh`);
  });
});

describe('các chương', () => {
  it('bản đồ thế giới có làng và 18 chương; chỉ mở phần cốt truyện đã tới', async () => {
    const c = await at(4, { stars: { 131: 4 } });
    assert.equal(c.chapters.size, 19);
    const town = c.chapters.get(1);
    assert.deepEqual([town.mapNo, town.isChapter, town.open], [10001, false, true]);
    assert.deepEqual([...c.chapters.values()].filter((p) => p.isChapter && p.open).map((p) => p.seq), [10]);
    const { stages, prizes, claimed } = c.chapters.get(10);
    assert.deepEqual(stages.map((s) => s.open), [true, true, false, false, false, false, false, false, false]);
    assert.deepEqual([stages[0].stars, stages[0].maps, stages[0].foes[0].id], [4, [131], 10]);
    assert.deepEqual(stages[1].drops.map((d) => d.id), [SWORD], 'đồ rơi theo mã ải ghi trong bảng vật phẩm');
    assert.deepEqual([claimed, prizes.map((p) => p.stars)], [0, [18, 32, 45]]);
    assert.equal(c.tasks[0].trace, 'Vượt ải <Khoảng Rừng|key="1">[132,2:0]');
    assert.equal(new Set([...server.game.places.values()].map((p) => p.no)).size, server.game.places.size, 'số bản đồ không trùng');
  });

  it('không vào được ải chưa mở hoặc không có thật', async () => {
    const c = await at(4);
    for (const id of [133, 149, 5, undefined]) {
      c.send(C2S.ENTER_STAGE, { id });
      assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /ải trước/);
    }
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.SCENE_INFO));
  });

  it('trận đấu trong phân cảnh: thắng thì qua ải, có rương, mở ải sau', async () => {
    const c = await at(4);
    const foe = await enter(c, 132);
    assert.deepEqual([foe.type, foe.id], [3, 340], 'client tìm quái bằng mã này');
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 4);
    await beatInDrama(c, foe);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.STAGE_CLEARED), 'phân cảnh chưa diễn xong');
    c.send(C2S.DRAMA_COMPLETE, { dId: 4 });
    const { eva } = await c.json(S2C.STAGE_STARS);
    assert.ok(eva >= 1 && eva <= 5);
    assert.equal((await c.json(S2C.STAGE_CLEARED)).eva, eva);
    await done(c, 4);
    assert.deepEqual(starRows().at(-1), [132, eva]);
    c.send(C2S.OPEN_CHEST, {});
    const { awards } = await c.json(S2C.CHEST);
    assert.ok(Number(awards.silver) > 0 && awards.awards.some((a) => a.item.id === SWORD), 'lần đầu chắc chắn có món riêng của ải');
    await claim(c, 4);
    c.send(C2S.LEAVE_SCENE, { id: 0 });
    await inTown(c);
    assert.ok(!c.history.some((m) => m.cmd === S2C.STAGE_OPENED), 'ải sau còn phải chờ nhiệm vụ');
  });

  it('nhiệm vụ mới mở thì báo ải mới mở; đánh lại ải cũ không có phân cảnh', async () => {
    const c = await at(4013);
    await talk(c, NPC.HOKAGE, 0);
    await done(c, 4013);
    await claim(c, 4013);
    const [opened, latest] = [S2C.STAGE_OPENED, S2C.LATEST_STAGE].map((cmd) => JSON.parse(c.history.find((m) => m.cmd === cmd).body));
    assert.deepEqual([opened, latest], [{ pid: 10, id: 133 }, { dupId: 133 }]);
    const foe = await enter(c, 131);
    assert.equal(foe.id, 10);
    const silver = saved('naruto').silver;
    await beat(c, foe);
    await c.expect(S2C.STAGE_CLEARED);
    assert.ok(!c.inbox.some((m) => [S2C.PLAY_DRAMA, S2C.UPDATE_TASK].includes(m.cmd)));
    assert.ok(saved('naruto').silver > silver);
  });

  it('thua trận trong phân cảnh thì về làng, chưa qua ải', () =>
    withToughFoes(132, async () => {
      const c = await at(4, { level: 1 });
      const foe = await enter(c, 132);
      await c.expect(S2C.PLAY_DRAMA);
      c.send(C2S.DRAMA_BATTLE, { id: foe.uid, drama: 4 });
      await c.expect(S2C.BATTLE_DATA);
      c.send(C2S.BATTLE_SKIP);
      const { award } = await c.json(S2C.AWARD);
      assert.deepEqual([award.exp, award.silver], [0, '0'], 'không có gói này thì client kẹt ở màn hình K.O.');
      assert.notEqual(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, 0);
      c.send(C2S.DRAMA_COMPLETE, { dId: 4 });
      await inTown(c);
      assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /Quái/);
      assert.ok(!c.history.some((m) => [S2C.UPDATE_TASK, S2C.STAGE_CLEARED].includes(m.cmd)));
      await enter(c, 132);
    }));

  it('quái đứng ngoài phân cảnh: hạ hết mới qua, rồi tới phân cảnh kết thúc', async () => {
    const c = await at(19, { stars: { 150: 3 } });
    const clone = await enter(c, 152);
    const zabuza = readObject(await c.expect(S2C.OBJECT_APPEAR));
    await drama(c, 19);
    await beat(c, clone);
    c.send(C2S.LEAVE_SCENE, {});
    await inTown(c);
    assert.ok(!c.history.some((m) => m.cmd === S2C.STAGE_CLEARED), 'bỏ giữa chừng thì phải đánh lại');

    await enter(c, 152);
    await drama(c, 19);
    await beat(c, clone);
    await beat(c, zabuza);
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 1007);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.STAGE_CLEARED));
    c.send(C2S.DRAMA_COMPLETE, { dId: 1007 });
    await c.expect(S2C.STAGE_CLEARED);
    await done(c, 19);
  });

  it('ải nhiều màn: mỗi màn một phân cảnh và một đối thủ mới', async () => {
    const c = await at(1106);
    const teams = [];
    let foe = await enter(c, 138);
    for (const id of [1106, 1107, 1110, 1111]) {
      teams.push(foe.id);
      assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, id);
      await beatInDrama(c, foe);
      c.send(C2S.DRAMA_COMPLETE, { dId: id });
      if (id !== 1111) foe = readObject(await c.expect(S2C.OBJECT_APPEAR));
    }
    assert.deepEqual(teams, [342, 343, 345, 376]);
    await c.expect(S2C.STAGE_CLEARED);
    await done(c, 1106);
  });

  it('nhiệm vụ đánh ở khu vực riêng: đi thẳng từ bảng nhiệm vụ, nhận thưởng thì về làng', async () => {
    const c = await at(1104);
    c.send(C2S.CALL_FUNCTION, { guide: 'quest_1104' });
    assert.equal((await c.json(S2C.SCENE_INFO)).no, 2008);
    await c.expect(S2C.SELF_OBJECT);
    await c.expect(S2C.OBJECT_APPEAR); // Hokage
    const foe = readObject(await c.expect(S2C.OBJECT_APPEAR));
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 1104);
    await beatInDrama(c, foe);
    c.send(C2S.DRAMA_COMPLETE, { dId: 1104 });
    await done(c, 1104);
    c.send(C2S.CLAIM_QUEST, { id: 1104 });
    await inTown(c);
    assert.equal(readNewTask(await c.expect(S2C.ADD_TASK)).id, 1105);
  });

  it('gom đủ sao thì nhận thưởng từng mốc, mỗi mốc một lần', async () => {
    const stars = Object.fromEntries(CHAPTERS[0].stages.map((s) => [s.id, 4])); // 36/45 sao
    const c = await at(15, { stars });
    c.send(C2S.CLAIM_STARS, { id: 11 });
    c.send(C2S.CLAIM_STARS, { id: 10 });
    assert.deepEqual(await c.json(S2C.STARS_CLAIMED), { pid: 10, score: 18 });
    const { awards } = await c.json(S2C.AWARD_HINT);
    assert.ok(awards.gift > 0);
    c.send(C2S.CLAIM_STARS, { id: 10 });
    assert.deepEqual(await c.json(S2C.STARS_CLAIMED), { pid: 10, score: 32 });
    const { gift } = saved('naruto');
    c.send(C2S.CLAIM_STARS, { id: 10 });
    c.send(C2S.CHAPTER_RANK, { bigmappt: 11 });
    const rank = readChapterRank(await c.expect(S2C.CHAPTER_RANK));
    assert.deepEqual([rank.seq, rank.players, rank.state], [11, [], 0]);
    assert.equal(saved('naruto').gift, gift, 'chưa đủ mốc cuối');
    await c.close();
    assert.deepEqual({ ...sql('SELECT seq, claimed FROM character_chapters').get() }, { seq: 10, claimed: 32 });
  });

  it('qua trọn một chương thì lên bảng xếp hạng và nhận thưởng một lần', async () => {
    const c = await at(5301);
    const foe = await enter(c, 301);
    await drama(c, 1002);
    await drama(c, 1093);
    c.send(C2S.CLAIM_RANK, { bigmappt: 10 });
    await beat(c, foe);
    await c.expect(S2C.STAGE_CLEARED);
    const ask = async (cmd) => {
      c.send(cmd, { bigmappt: 10 });
      return readChapterRank(await c.expect(S2C.CHAPTER_RANK));
    };
    const ready = await ask(C2S.CHAPTER_RANK);
    assert.deepEqual([ready.players.map((p) => p.name), ready.mine, ready.state], [['naruto'], 1, 1]);
    assert.ok(Math.abs(ready.time - Date.now() / 1000) < 60);
    assert.ok(ready.items.length > 0);
    assert.equal((await ask(C2S.CLAIM_RANK)).state, 2);
    const count = () => sql('SELECT sum(count) AS n FROM items').get().n;
    const before = count();
    c.send(C2S.CLAIM_RANK, { bigmappt: 10 });
    assert.equal((await ask(C2S.CHAPTER_RANK)).state, 2);
    assert.equal(count(), before);
  });

  it('càn quét ải đã qua, không quét được ải chưa qua', async () => {
    const c = await at(4, { stars: { 131: 5 } });
    c.send(C2S.SWEEP, { id: 132, count: 1, sell: false });
    c.send(C2S.SWEEP, { id: 131, count: 3, sell: true });
    assert.deepEqual([(await c.json(S2C.SWEEP_STARTED)).id, (await c.json(S2C.SWEEP_STOPPED)).id], [131, 131]);
    const count = (cmd) => c.history.filter((m) => m.cmd === cmd).length;
    assert.deepEqual([count(S2C.AWARD), count(S2C.CHEST), count(S2C.SWEEP_STARTED)], [3, 3, 1]);
    assert.ok(saved('naruto').silver > 0);
    c.send(C2S.SWEEP, { id: 131, count: 1e9, sell: false });
    assert.equal((await c.json(S2C.SWEEP_STARTED)).count, 37, 'còn bao nhiêu tinh lực thì quét bấy nhiêu lượt');
    await c.expect(S2C.SWEEP_STOPPED);
    assert.equal(saved('naruto').vigour, 0);
    c.send(C2S.SWEEP, { id: 131, count: 1, sell: false });
    await c.expect(S2C.MESSAGE_BOX);
  });

  it('quái trong ải: mọi ải đều có chỗ đứng đi tới được', () => {
    for (const { stage, map, spawn, foes } of server.game.places.values()) {
      if (!stage) continue;
      const area = map.connected(spawn);
      assert.equal(map.background, '7', 'thiếu hình nền thì dùng hình có sẵn, nếu không trận đấu treo ở màn hình đen');
      for (const foe of foes) assert.ok(area.has(foe.at.join()), stage.name);
    }
  });
});
