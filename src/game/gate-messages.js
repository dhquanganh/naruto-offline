import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';

const CLOSED = 0;
const OPEN = 2;
const FIRST_ICON = 10; // hình của tám cổng nằm ở ui/dialog/baoshi/10 tới 17

/** Giống FighterBamen.parseBinary của client. gates: xem Gates.describe. */
export const writeGates = (w, { left, gates }) =>
  w.int(left).list(gates, (_, g) =>
    w.ints(g.pos, g.rank, g.exp, g.need, g.shards, g.type, g.value, g.open ? OPEN : CLOSED, g.type, g.next, g.open ? FIRST_ICON + g.pos : 0));

export const gatesChanged = (fightid, gates) => [S2C.GATES, writeGates(new BinaryWriter().int(fightid), gates).end()];
export const gateOpened = (fightid, pos) => [S2C.GATE_OPENED, { fightid, bamenelspos: pos, rst: 1 }];
export const gateResources = ({ chakra, shards }) => [S2C.GATE_RESOURCES, { chakela: chakra, fragment: shards }];

export const crystalGuid = ({ id }) => `crystal-${id}`;
export const furnace = ({ crystals, refiners, free }, { itemObject }) => [
  S2C.FURNACE,
  {
    sparlist: crystals.map((c, pos) => ({ ...itemObject({ item: c.item, pos }), guid: crystalGuid(c) })),
    freeclicknum: free, npcstate: refiners.map(Number), sparpt: [],
  },
];
export const crystalSold = (guid, rst) => [S2C.CRYSTAL_SOLD, { guid, rst }];
export const crystalPicked = (guid, rst) => [S2C.CRYSTAL_PICKED, { guid, rst }];
export const refineStopped = () => [S2C.REFINE_STOPPED, Buffer.alloc(0)];
