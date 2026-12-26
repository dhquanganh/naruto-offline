import { sql } from '../config/db.js';

/*
 * Bản ghi các trận đấu để xem lại. owner: của giải đấu hay của nhân vật nào; made_at: lúc đánh, với giải đấu là đầu tuần của kỳ đó;
 * red, blue: mã nhân vật hai bên; packets: các gói tin của trận, đã nén.
 */
export const save = ({ owner, madeAt, red, blue, packets }) =>
  Number(sql('INSERT INTO replays (owner, made_at, red, blue, packets) VALUES (?, ?, ?, ?, ?)').run(owner, madeAt, red, blue, packets).lastInsertRowid);
/** Bản ghi mang mã này, undefined nếu không có hoặc đã cũ nên bị xóa. */
export const find = (id) => sql('SELECT red, blue, packets FROM replays WHERE id = ?').get(id);
export const removeBefore = (owner, time) => sql('DELETE FROM replays WHERE owner = ? AND made_at < ?').run(owner, time);
/** Chỉ giữ những bản mới nhất của một nhân vật. */
export const keepLatest = (owner, count) =>
  sql('DELETE FROM replays WHERE owner = ? AND id NOT IN (SELECT id FROM replays WHERE owner = ? ORDER BY id DESC LIMIT ?)').run(owner, owner, count);
