/** Lỗi dự kiến trước, thông báo an toàn để hiện cho người dùng. */
export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
