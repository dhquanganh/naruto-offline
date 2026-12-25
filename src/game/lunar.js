/*
 * Âm lịch Việt Nam, đủ để tìm ngày dương của một ngày lễ. Tính theo điểm sóc và trung khí ở múi giờ +7 (thuật toán của Jean Meeus);
 * lịch có sẵn trong Node là âm lịch Trung Quốc và lệch một ngày ở vài năm.
 */
const ZONE = 7 / 24;
const MONTH = 29.530588853; // số ngày trung bình giữa hai lần sóc
const rad = (degrees) => (degrees * Math.PI) / 180;

/** Ngày Julius của một ngày dương lịch, và ngược lại. */
const julian = (year, month, day) => Math.floor(Date.UTC(year, month - 1, day) / 86_400_000) + 2_440_588;
const fromJulian = (jd) => {
  const date = new Date((jd - 2_440_588) * 86_400_000);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

/** Ngày (theo giờ Việt Nam) có lần sóc thứ k kể từ 1/1/1900. */
function newMoonDay(k) {
  const t = k / 1236.85;
  const [t2, t3] = [t * t, t * t * t];
  const mean = 2_415_020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3 + 0.00033 * Math.sin(rad(166.56 + 132.87 * t - 0.009173 * t2));
  const sun = rad(359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3);
  const moon = rad(306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3);
  const node = rad(21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3);
  const shift = (0.1734 - 0.000393 * t) * Math.sin(sun) + 0.0021 * Math.sin(2 * sun) - 0.4068 * Math.sin(moon) + 0.0161 * Math.sin(2 * moon) - 0.0004 * Math.sin(3 * moon)
    + 0.0104 * Math.sin(2 * node) - 0.0051 * Math.sin(sun + moon) - 0.0074 * Math.sin(sun - moon) + 0.0004 * Math.sin(2 * node + sun) - 0.0004 * Math.sin(2 * node - sun)
    - 0.0006 * Math.sin(2 * node + moon) + 0.001 * Math.sin(2 * node - moon) + 0.0005 * Math.sin(2 * moon + sun);
  const drift = -0.000278 + 0.000265 * t + 0.000262 * t2;
  return Math.floor(mean + shift - drift + 0.5 + ZONE);
}

/** Mặt trời đang ở cung thứ mấy (0 tới 11) lúc 0 giờ của ngày này. */
function sunSector(jd) {
  const t = (jd - 2_451_545.5 - ZONE) / 36_525;
  const anomaly = rad(357.5291 + 35_999.0503 * t - 0.0001559 * t * t);
  const mean = 280.46645 + 36_000.76983 * t + 0.0003032 * t * t;
  const centre = (1.9146 - 0.004817 * t) * Math.sin(anomaly) + (0.019993 - 0.000101 * t) * Math.sin(2 * anomaly) + 0.00029 * Math.sin(3 * anomaly);
  return Math.floor((((mean + centre) % 360) + 360) % 360 / 30);
}

/** Thứ tự lần sóc mở đầu tháng Một âm (tháng chứa đông chí) của năm dương này. */
function winterMonth(year) {
  const k = Math.floor((julian(year, 12, 31) - 2_415_021) / MONTH);
  return sunSector(newMoonDay(k)) >= 9 ? k - 1 : k;
}

/** Ngày dương của ngày mồng day tháng month năm âm lịch year; tháng nhuận thì lấy tháng đứng trước. */
export function solarOf(year, month, day) {
  const start = winterMonth(year - 1);
  const isLeapYear = newMoonDay(winterMonth(year)) - newMoonDay(start) > 365;
  let step = month + 1; // đếm từ tháng 11 âm của năm trước
  if (isLeapYear) {
    let leap = 1; // tháng nhuận là tháng đầu tiên không có trung khí
    while (sunSector(newMoonDay(start + leap)) !== sunSector(newMoonDay(start + leap + 1))) leap += 1;
    if (step >= leap) step += 1;
  }
  return fromJulian(newMoonDay(start + step) + day - 1);
}
