import { HttpError } from '../utils/http-error.js';

export function notFound() {
  throw new HttpError(404, 'NOT_FOUND', 'Không có nội dung ở địa chỉ này');
}

// Lỗi do thư viện đọc body ném ra khi client gửi sai.
const BODY_ERRORS = {
  'entity.parse.failed': [400, 'BAD_BODY', 'Dữ liệu gửi lên sai định dạng'],
  'entity.too.large': [413, 'BODY_TOO_LARGE', 'Dữ liệu gửi lên quá lớn'],
};

function toHttpError(err) {
  if (err instanceof HttpError) return err;
  if (BODY_ERRORS[err.type]) return new HttpError(...BODY_ERRORS[err.type]);
  if (err.status >= 400 && err.status < 500) return new HttpError(err.status, 'BAD_REQUEST', 'Yêu cầu không hợp lệ');
  return null;
}

// Express nhận ra middleware xử lý lỗi nhờ đủ 4 tham số.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  let known = toHttpError(err);
  if (!known) {
    console.error(`${req.method} ${req.path}`, err);
    known = new HttpError(500, 'INTERNAL', 'Máy chủ gặp lỗi, xem chi tiết ở cửa sổ chạy server');
  }
  const { status, code, message, details } = known;
  res.status(status);
  if (req.originalUrl.startsWith('/api/v1/')) return res.json({ error: { code, message, details } });
  if (req.accepts(['html', 'text']) === 'html') return res.render('error', { title: 'Có lỗi', status, message });
  return res.type('text').send(message);
}
