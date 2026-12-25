/** Mã loại tiền của client -> tên trong nhân vật. Trong bảng dữ liệu các mã này mang dấu trừ. */
export const CURRENCY = { 2: 'silver', 3: 'gold', 4: 'arcana', 5: 'gift', 6: 'fame', 12: 'gateChakra', 16: 'tribute', 22: 'cards', 24: 'points' };
export const CURRENCY_CODE = Object.fromEntries(Object.entries(CURRENCY).map(([code, name]) => [name, Number(code)]));
