import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';

// Linh thú dùng chung các gói này nhưng client không còn trang của nó, nên phần đó luôn là 0.
const base = (w, { exp, points, level }) => w.ints(exp, 0, points, 0, level, 1);

export const transformInfo = (state, cards, evolved) => [
  S2C.TRANSFORMS,
  base(new BinaryWriter(), state)
    .list(cards, (w, [appr, count]) => w.ints(Number(appr), count))
    .list(evolved, (w, appr) => w.ints(appr, 1))
    .end(),
];
export const transformBase = (state) => [S2C.TRANSFORM_BASE, base(new BinaryWriter(), state).end()];
export const transformCards = (appr, count) => [S2C.TRANSFORM_CARDS, new BinaryWriter().ints(appr, count).end()];
export const transformEvolved = (appr) => [S2C.TRANSFORM_EVOLVED, new BinaryWriter().ints(appr, 1).end()];
export const transformBonus = (props) => [S2C.TRANSFORM_BONUS, { type: 1, properties: props.map(({ type, value }) => ({ t: type, c: value })) }];
