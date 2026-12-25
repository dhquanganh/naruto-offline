/** Danh sách [mã vật phẩm, số lượng] trong các bảng quà -> [{ item, count }]. Món mà bảng dữ liệu không có thì bỏ qua. */
export const thingsOf = (game, list = []) => list.map(([id, count]) => ({ item: game.data.items.get(id), count })).filter((i) => i.item);
/** Phần thưởng { reward, items } với vật phẩm đã tra ra. */
export const prizeOf = (game, { reward = {}, items }) => ({ reward, items: thingsOf(game, items) });
