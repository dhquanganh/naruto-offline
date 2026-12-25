/** Quà trong các bảng -> [{ item, count }]. list: [[mã vật phẩm, số lượng]] hoặc { mã: số lượng }. Món mà bảng dữ liệu không có thì bỏ qua. */
export const thingsOf = (game, list = []) =>
  (Array.isArray(list) ? list : Object.entries(list)).map(([id, count]) => ({ item: game.data.items.get(Number(id)), count })).filter((i) => i.item);
/** Phần thưởng { reward, items } với vật phẩm đã tra ra. */
export const prizeOf = (game, { reward = {}, items }) => ({ reward, items: thingsOf(game, items) });
