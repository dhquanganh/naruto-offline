/** Tên trong bảng của game có kèm thẻ màu, bỏ đi để đưa vào câu chữ. */
export const plainName = (name) => name.replace(/<[^>]*>/g, '').trim();

const ENTITIES = { '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&amp;': '&' };
/** Đổi chữ HTML của game thành chữ thường cho trang quản lý, giữ chỗ xuống dòng. */
export const plainText = (html) => html.normalize('NFC').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&(nbsp|lt|gt|amp);/g, (code) => ENTITIES[code]).trim();
