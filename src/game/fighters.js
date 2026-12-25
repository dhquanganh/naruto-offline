/* Quái chọn được ở trang quản lý: một nhẫn giả hoặc một con quái trong bảng của game. Hai bảng có mã trùng nhau nên phải ghi kèm loại. */

const TABLES = { ninja: 'ninjas', quai: 'monsters' };
export const fighterKey = (kind, id) => `${kind}:${id}`;

/** { kind, record } của một mã như "ninja:1020" hay "quai:203", null nếu bảng của game không có. */
export function fighterOf(key, data) {
  const [kind, id] = String(key).split(':');
  const record = Object.hasOwn(TABLES, kind) ? data[TABLES[kind]].get(Number(id)) : undefined;
  return record ? { kind, record } : null;
}
