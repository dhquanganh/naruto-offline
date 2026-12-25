/** Tên trong bảng của game có kèm thẻ màu, bỏ đi để đưa vào câu chữ. */
export const plainName = (name) => name.replace(/<[^>]*>/g, '').trim();
