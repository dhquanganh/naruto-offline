/* Ngày và tuần theo giờ máy. Cộng theo lịch chứ không theo mili giây, để không lệch khi đổi giờ. */
export const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

export const twoDigits = (n) => String(n).padStart(2, '0');
/** 0 giờ của ngày cách đó days ngày. */
export const midnight = (time, days = 0) => { const d = new Date(time); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime(); };
/** 0 giờ thứ Hai của tuần chứa thời điểm này. */
export const weekStart = (time) => midnight(time, -((new Date(time).getDay() + 6) % 7));
/** Số thứ tự của tuần, để những thứ xoay vòng theo tuần biết tới lượt nào. */
export const weekNo = (time) => Math.round(weekStart(time) / WEEK_MS);
