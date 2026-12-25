import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { writeAward } from './messages.js';

/** Đọc bởi RaidChapterInfo, RaidDiffInfo và RaidSectionInfo. */
export function raidChapter({ id, difficulties }, { writeItem }) {
  const w = new BinaryWriter().int(id);
  w.list(difficulties, (_, d) => {
    w.int(d.difficulty).list(d.sections, (__, s) => {
      w.int(s.id).bool(s.open).ints(s.stars, 0, 0, 0); // ba số cuối là lượt đánh trong ngày, client không dùng
      writeAward(w, s.pass, [], writeItem);
      writeAward(w, {}, s.drops, writeItem);
      return w.list(s.players, (___, p) => w.str(p.name).str('').int(p.appr));
    });
    return writeAward(w, d.prize.reward, d.prize.items, writeItem).bool(d.claimed);
  });
  return [S2C.RAID_CHAPTER, w.end()];
}

export const raidsBegin = () => [S2C.RAIDS_BEGIN, Buffer.alloc(0)];
export const raidsEnd = () => [S2C.RAIDS_END, Buffer.alloc(0)];
export const raidStars = (id, stars) => [S2C.RAID_STARS, new BinaryWriter().ints(id, stars).end()];
export const raidChestTaken = (id, difficulty) => [S2C.RAID_CHEST_TAKEN, new BinaryWriter().ints(id, difficulty).end()];
export const raidSweepStarted = (id, count) => [S2C.RAID_SWEEP_STARTED, new BinaryWriter().ints(id, count, 0, 0).bool(false).end()];
export const raidSweepStopped = () => [S2C.RAID_SWEEP_STOPPED, Buffer.alloc(0)];
