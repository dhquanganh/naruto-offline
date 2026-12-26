import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { CAMP_ITEM } from '../src/game/data/camp.js';
import { fixRaidBackgrounds } from '../src/game/data/maps.js';
import { festivalAt } from '../src/game/festival.js';
import { HiddenRaids } from '../src/game/raid.js';
import { Reader, readBattle } from './game-client.js';
import { newPlayer, reloadWith, saved, server, settle } from './game-player.js';

const state = () => JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'raid'").get().data);
const player = async ({ raid = null, ...columns } = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 60, vigour: 200, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
    if (raid) sql("INSERT OR REPLACE INTO character_features VALUES (?, 'raid', ?)").run(id, JSON.stringify({ stars: {}, chests: [], ...raid }));
  });
/** Xử lý xong mọi lệnh đã gửi. */
async function win(c, id) {
  c.send(C2S.RAID_FIGHT, { id });
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  const award = await c.json(S2C.AWARD);
  return { start, award };
}
/** Những gói gửi cho một người ở cấp cho trước. */
function listFor(level) {
  const sent = [];
  const raids = new HiddenRaids({
    game: server.game, look: 1, character: { level, name: 'A' }, features: { get: () => ({ stars: {}, chests: [] }), set() {} }, send: (m) => sent.push(m),
  });
  raids.send();
  return sent.map(([cmd]) => cmd);
}

describe('phó bản ẩn', () => {
  it('đọc chương, độ khó, màn và quái từ bảng của game', () => {
    const { raids, monsters } = server.game.data;
    assert.deepEqual(raids.map((c) => [c.id, c.difficulties.map((d) => d.map((s) => s.id))]), [[1, [[1, 2]]], [2, [[12, 13], [24]]], [3, [[36]]]]);
    assert.deepEqual(raids[1].difficulties[1][0].foes, [600_004, 600_005]);
    assert.equal(raids[2].difficulties[0][0].openLevel, 50);
    assert.equal(monsters.get(600_000).level, 31);
  });

  it('màn nào thiếu hình nền thì dùng cảnh của màn trước, nếu không trận đấu treo ở màn hình đen', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'raid-'));
    const dir = path.join(root, 'ui/dialog/fightui/background');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, '3.jpg'), '');
    const raids = [{ difficulties: [[50, 3, 51, 3].map((background) => ({ background }))] }];
    await fixRaidBackgrounds(root, raids);
    assert.deepEqual(raids[0].difficulties[0].map((s) => s.background), [7, 3, 3, 3]);
    await rm(root, { recursive: true });
  });

  it('vào game là có danh sách; chưa tới cấp 31 thì chưa', async () => {
    const c = await player();
    assert.equal(c.history.filter((m) => m.cmd === S2C.RAID_CHAPTER).length, 3);
    const low = await reloadWith(c, 'naruto', () => sql('UPDATE characters SET level = 30').run());
    assert.equal(low.history.some((m) => m.cmd === S2C.RAID_CHAPTER), false);
  });

  it('thắng thì có sao, thưởng và mở màn kế tiếp', async () => {
    const c = await player();
    const { start, award } = await win(c, 1);
    assert.equal(start.blue[0].level, 31);
    assert.ok(award.award.exp > 0 && Number(award.award.silver) > 0);
    assert.deepEqual(award.award.awards.map((a) => a.item.id).filter((id) => id !== CAMP_ITEM), [festivalAt(server.game.data.festivals, server.game.clock()).coin, 250_090, 119_747], 'lần đầu được hết các món, kèm tiền sự kiện');
    await settle(c);
    assert.ok(state().stars[1] >= 1);
    assert.equal(saved('naruto').vigour, 195);
    await win(c, 2);
    await settle(c);
    assert.deepEqual(Object.keys(state().stars), ['1', '2']);
  });

  it('không nhảy cóc: màn, độ khó, chương và cấp đều phải đủ', async () => {
    const c = await player({ level: 45, raid: { stars: { 1: 5, 2: 5, 12: 3 } } });
    for (const id of [24, 36, 999]) c.send(C2S.RAID_FIGHT, { id }); // chưa qua màn 13; chương 3 chưa tới; không có
    await settle(c);
    assert.equal(c.history.some((m) => m.cmd === S2C.BATTLE_DATA), false);
    await win(c, 13);
    await settle(c);
    c.send(C2S.RAID_FIGHT, { id: 36 }); // chương 3 đòi cấp 50
    await settle(c);
    const { start } = await win(c, 24);
    assert.equal(start.blue.length, 2);
  });

  it('đủ sao thì mở được rương một lần', async () => {
    const c = await player({ raid: { stars: { 1: 5, 2: 4 } } });
    c.send(C2S.RAID_CHEST, { id: 1, difficulty: 0 });
    await settle(c);
    assert.equal(saved('naruto').gift, 0);
    const full = await reloadWith(c, 'naruto', () => sql("UPDATE character_features SET data = ? WHERE feature = 'raid'").run(JSON.stringify({ stars: { 1: 5, 2: 5 }, chests: [] })));
    full.send(C2S.RAID_CHEST, { id: 1, difficulty: 0 });
    full.send(C2S.RAID_CHEST, { id: 1, difficulty: 0 });
    await settle(full);
    assert.deepEqual([saved('naruto').gift, state().chests], [50, ['1-0']]);
  });

  it('càn quét cần đủ năm sao, tốn thể lực từng lượt', async () => {
    const c = await player({ vigour: 12, raid: { stars: { 1: 5, 2: 4 } } });
    c.send(C2S.RAID_SWEEP, { id: 2, count: 1, sell: false });
    c.send(C2S.RAID_SWEEP, { id: 1, count: 40, sell: false });
    await settle(c);
    const started = c.history.filter((m) => m.cmd === S2C.RAID_SWEEP_STARTED).map((m) => new Reader(m.body).ints(2));
    assert.deepEqual(started, [[1, 2]]);
    assert.equal(c.history.filter((m) => m.cmd === S2C.CHEST).length, 2);
    assert.equal(saved('naruto').vigour, 2);
  });

  it('danh sách gửi trọn trong một đợt, từ cấp 31', () => {
    assert.deepEqual(listFor(30), []);
    assert.deepEqual(listFor(31), [S2C.RAIDS_BEGIN, ...Array(3).fill(S2C.RAID_CHAPTER), S2C.RAIDS_END]);
  });
});
