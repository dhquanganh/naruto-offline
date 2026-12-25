import { TABLES_FILE } from '../game/data/tables.js';

/** Thư mục tài nguyên riêng của một tài khoản. Chỉ bảng dữ liệu là khác nhau, xem game/dictionary.js; còn lại đều lấy ở thư mục chung. */
export const personalResources = (gameRoot, userId) => `/${gameRoot}/u-${userId}/Resource/`;
const PERSONAL = /^\/([\w-]+)\/u-([\w-]+)(\/Resource\/.+)$/;

export function personalFiles(game) {
  return async (req, res, next) => {
    const [, root, userId, rest] = PERSONAL.exec(req.path) ?? [];
    if (!root) return next();
    req.url = `/${root}${rest}`;
    const steps = rest === `/Resource/${TABLES_FILE}` && game?.stepsOf(userId);
    if (!steps) return next();
    game.buffs.served(userId); // ghi trước khi dựng: buff tạo trong lúc đang dựng thì coi như client chưa biết
    return res.set('Cache-Control', 'no-store').type('swf').send(await game.dictionary.fileFor(steps));
  };
}
