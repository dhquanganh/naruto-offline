/*
 * Thang thăng cấp: mọi nhẫn giả đều đi được từ hạng của mình tới SSS+50, mỗi hạng 50 bậc. Bảng gốc cho mỗi người dừng ở một chỗ khác nhau
 * (Ebisu không nâng được, Hinata tới B+10, Itachi tới SS+25, Madara tới SSS+30). Các bậc có sẵn giữ nguyên mã, giá và chỉ số; phần còn thiếu
 * được dựng thêm ở đây và gửi cho client qua dictionary.js.
 */
export const RANKS = { 3: 'C', 4: 'B', 5: 'A', 6: 'S', 7: 'SS', 8: 'SSS' };
const FIRST_RANK = 3;
export const TOP_RANK = 8;
export const TOP_STEP = 50;
export const LADDER_END = `${RANKS[TOP_RANK]}+${TOP_STEP}`;

const NEW_ID = 40_000_000;
export const stepId = (root, rank, step) => NEW_ID + root * 1000 + (rank - FIRST_RANK) * (TOP_STEP + 1) + step;
/** Bậc dựng thêm, không có trong file của client. */
export const isNewStep = (id) => id >= NEW_ID;

/** Hệ số tấn công cao nhất và máu ở bậc +50 của mỗi hạng: mỗi bậc mạnh thêm chừng 1%. */
const GOALS = { 3: [490, 10_000], 4: [780, 17_000], 5: [1230, 28_000], 6: [1950, 50_000], 7: [3100, 100_000], 8: [5000, 170_000] };
/** Bậc cuối của một nhẫn giả bình thường trong bảng gốc. Ai hơn hay kém mức này thì ở các hạng sau vẫn hơn kém, nhưng ít dần. */
const USUAL_END = { 4: [528, 11_000], 5: [900, 18_750], 6: [1260, 31_500], 7: [1932, 64_400], 8: [3500, 110_000] };
/** Chỉ số phụ tối thiểu ở bậc +50 của mỗi hạng. forte: hai ba tỉ lệ sở trường của người đó. */
const EXTRAS = { speed: { 4: 5500, 5: 6500, 6: 8000, 7: 10_000, 8: 12_500 }, chakra: { 5: 15, 6: 30, 7: 60, 8: 200 }, forte: { 6: 1500, 7: 3000, 8: 5000 } };
const RATIOS = ['crit', 'toughness', 'hit', 'dodge', 'block', 'pierce', 'lethal'];
const FORTE_OF_SCHOOL = [['block', 'toughness', 'hit'], ['crit', 'pierce', 'hit'], ['dodge', 'hit', 'crit']];
const FORTES = 3;
const BASE_HIT = 10_000; // chính xác tính từ mức này

/** Cấp nhân vật cần có ở bậc +50 của mỗi hạng. */
const LEVELS = { 3: 30, 4: 50, 5: 65, 6: 85, 7: 105, 8: 120 };
const SCROLL = { 3: 250_501, 4: 250_501, 5: 250_502, 6: 250_503, 7: 250_504, 8: 250_506 };
const [CARDS, FAME] = [22, 6]; // mã tiền trong bảng của game
/**
 * Giá theo công thức của bảng gốc: bậc k tốn 2k-1 cuộn (SSS: k cuộn; hạng C cũng vậy vì là của người mới chơi), số thẻ và uy danh tăng đều. known: bảng gốc có tới bậc nào; từ đó trở đi
 * giá chỉ tăng bằng một phần tư nhịp cũ, nếu không thì 50 bậc sẽ đắt gấp mấy chục lần. mates: [hạng, số đồng đội phải có].
 */
const PRICES = {
  3: { known: 10, cards: [5, 5], fame: [400, 400] },
  4: { known: 10, cards: [10, 11], fame: [1500, 1500] },
  5: { known: 15, cards: [30, 40], fame: [5000, 2500], mates: [4, 4] },
  6: { known: 20, cards: [60, 28], fame: [10_000, 5000], mates: [5, 3] },
  7: { known: 25, cards: [80, 10], fame: [12_000, 7500], mates: [6, 2] },
  8: { known: 30, cards: [1120, 140], fame: [1_080_000, 120_000], mates: [6, 3] },
};
const PRICE_SLOWDOWN = 4;
const ONE_EACH = new Set([FIRST_RANK, TOP_RANK]);
const [SAGE_ESSENCE, BEAST_ESSENCE] = [250_701, 250_702];
/** Lên hẳn một hạng: tốn gấp đôi bậc +50 của hạng dưới, hai hạng cuối thêm tinh túy. */
const RANK_UP = { times: 2, items: { 7: { id: SAGE_ESSENCE, count: 50 }, 8: { id: BEAST_ESSENCE, count: 200 } } };
const SSS_ESSENCE = 100; // mỗi bậc SSS thêm chừng này Tinh túy vĩ thú

const plain = (name) => name.replace(/<[^>]*>/g, '').trim();
const LABEL = /\s*\(([A-Z]+)(?:\+\d+)?\)$/;
const COLORS = { 3: '00FF00', 4: '0099FF', 5: '9966FF', 6: 'FFFF00', 7: 'FFFF00', 8: 'FF7000' };
export const colored = (text, rank) => `<font face="Tahoma" color="#${COLORS[rank]}" size="11">${text}</font>`;

const mainRate = ({ rates }) => Math.max(...Object.values(rates));
const between = (from, to, t) => from + (to - from) * t;

function priceOf(rank, step) {
  const { known, cards, fame } = PRICES[rank];
  const pace = step <= known ? step : known + (step - known) / PRICE_SLOWDOWN;
  const items = [{ id: SCROLL[rank], count: Math.round(ONE_EACH.has(rank) ? pace : 2 * pace - 1) }];
  if (rank === TOP_RANK) items.push({ id: BEAST_ESSENCE, count: Math.round(pace) * SSS_ESSENCE });
  const amount = ([first, each]) => Math.round(first + each * (pace - 1));
  return { items, costs: [{ type: CARDS, amount: amount(cards) }, { type: FAME, amount: amount(fame) }] };
}

function rankUpPrice(rank) {
  const { items, costs } = priceOf(rank - 1, TOP_STEP);
  const essence = RANK_UP.items[rank];
  return {
    items: [...items.map((i) => ({ ...i, count: i.count * RANK_UP.times })), ...(essence ? [essence] : [])],
    costs: costs.map((c) => ({ ...c, amount: c.amount * RANK_UP.times })),
  };
}

/** Ba tỉ lệ sở trường: những gì người đó đang có cao nhất, thiếu thì lấy theo hệ. */
function fortesOf(ninja) {
  const over = (key) => ninja[key] - (key === 'hit' ? BASE_HIT : 0);
  const own = RATIOS.filter((key) => over(key) > 0).sort((a, b) => over(b) - over(a));
  return [...new Set([...own, ...(FORTE_OF_SCHOOL[ninja.school] ?? FORTE_OF_SCHOOL[0])])].slice(0, FORTES);
}

/** Dựng cả thang của một người. chain: các bậc có sẵn trong bảng, từ gốc trở lên. */
function climb(chain, { ninjas, recruits }) {
  const root = chain[0];
  const first = ninjas.get(root);
  const own = new Map(); // hạng -> các bậc có sẵn
  for (const id of chain) own.set(ninjas.get(id).rank, [...(own.get(ninjas.get(id).rank) ?? []), id]);
  const measure = (n) => [mainRate(n), n.hp];
  const endOf = (rank) => measure(ninjas.get(own.get(rank).at(-1)));
  const usual = own.get(first.rank).length > 1 && USUAL_END[first.rank];
  const edge = endOf(first.rank).map((v, i) => (usual ? v / usual[i] : 1));
  const goalOf = (rank) => GOALS[rank].map((goal, i) => Math.max(goal * edge[i] ** (0.5 ** (rank - first.rank + 1)), own.has(rank) ? endOf(rank)[i] * 1.1 : 0));
  const fortes = fortesOf(ninjas.get(chain.at(-1)));
  const sideOf = (n) => Object.fromEntries(['speed', 'chakra', ...fortes].map((key) => [key, n[key]]));
  const sideGoal = (key, rank) => (key === 'hit' ? BASE_HIT : 0) + ((EXTRAS[key] ?? EXTRAS.forte)[rank] ?? 0);

  const steps = [];
  let like = first; // bậc có sẵn gần nhất ở dưới: hình, kỹ năng, thiên phú theo người này
  let from; // mốc gần nhất đã biết sức; các bậc sau mạnh dần đều từ đó tới goal
  let level = recruits.get(root).level;
  for (let { rank } = first; rank <= TOP_RANK; rank += 1) {
    const known = own.get(rank) ?? [];
    const natural = rank === first.rank;
    const goal = goalOf(rank);
    const label = (known.length && LABEL.exec(plain(ninjas.get(known[0]).name))?.[1]) || RANKS[rank];
    if (!natural) from = { ...from, at: -1, level: Math.max(level, LEVELS[rank - 1]) };
    for (let step = 0; step <= TOP_STEP; step += 1) {
      const id = known[step] ?? stepId(root, rank, step);
      const original = known[step] ? ninjas.get(id) : null;
      const row = recruits.get(id);
      if (original) like = original;
      const title = `(${label}${step ? `+${step}` : ''})`;
      const name = original && (plain(original.name).endsWith(title) || !LABEL.test(plain(original.name))) ? original.name : colored(`${plain(like.name).replace(LABEL, '')} ${title}`, rank);
      if (original && natural) {
        level = Math.max(level, row?.level ?? 0);
        ninjas.set(id, { ...original, name });
        from = { at: step, power: measure(original), side: sideOf(original), level };
        steps.push(id);
        continue;
      }
      const t = (step - from.at) / (TOP_STEP - from.at);
      const power = goal.map((g, i) => Math.max(from.power[i] * (g / from.power[i]) ** t, original ? measure(original)[i] : 0));
      const [grow, tougher] = power.map((v, i) => v / measure(like)[i]);
      const side = Object.fromEntries(Object.entries(from.side).map(([key, v]) => [key, Math.max(like[key], Math.round(between(v, Math.max(v, sideGoal(key, rank)), t)))]));
      const ninja = {
        ...like, id, name, rank, like: like.id,
        hp: Math.round(like.hp * tougher),
        rates: Object.fromEntries(Object.entries(like.rates).map(([key, v]) => [key, Math.round(v * grow)])),
        ...side,
      };
      ninjas.set(id, ninja);
      const previous = steps.at(-1);
      if (original) {
        recruits.set(id, { ...row, requires: [previous, ...row.requires.filter((r) => !steps.includes(r))] });
        from = { ...from, at: step, power, side };
      } else {
        const { mates } = PRICES[rank];
        level = Math.max(level, Math.round(between(from.level, LEVELS[rank], t)));
        recruits.set(id, {
          id, listed: false, elite: 0, level, requires: [previous], ...(step ? priceOf(rank, step) : rankUpPrice(rank)),
          owned: { 3: 0, 4: 0, 5: 0, 6: 0, ...(mates && { [mates[0]]: mates[1] }) },
        });
      }
      steps.push(id);
    }
    from = { power: goal, side: sideOf(ninjas.get(steps.at(-1))) };
  }
  return steps;
}

/** Nối dài thang của mọi nhẫn giả. Sửa thẳng ba bảng ninjas, recruits, upgrades. */
export function extendLadders(data) {
  const { ninjas, recruits, upgrades } = data;
  const later = new Set(upgrades.values());
  const roots = [...ninjas.values()].filter((n) => RANKS[n.rank] && !later.has(n.id) && recruits.has(n.id)).map((n) => n.id);
  for (const root of roots) {
    const chain = [];
    for (let id = root; ninjas.has(id); id = upgrades.get(id)) chain.push(id);
    const steps = climb(chain, data);
    steps.forEach((id, i) => (i + 1 < steps.length ? upgrades.set(id, steps[i + 1]) : upgrades.delete(id)));
  }
  return data;
}
