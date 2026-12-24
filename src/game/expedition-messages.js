import { S2C } from './commands.js';
import { awardObject } from './messages.js';

/**
 * Mọi chiến dịch, gom theo trang của client. list: [{ id, group, open, level, classes: [{ level, open, passed, entered, reward, items, maps }] }].
 * maps: [{ seq, no, res, boss, visited }].
 */
export const expeditionInfo = (list, resets, { itemObject }) => [
  S2C.EXPEDITIONS,
  {
    resettime: resets,
    groups: [...Map.groupBy(list, (e) => e.group)].map(([id, members]) => ({
      id,
      campaigns: members.map((e) => ({
        id: e.id, valid: e.open, openLevel: e.level,
        classes: e.classes.map((c) => ({
          classLevel: c.level, valid: c.open, passed: c.passed, fe: !c.entered, award: awardObject(c.reward, c.items, itemObject),
          maps: c.maps.map((m) => ({ seq: m.seq, mapno: m.no, res: String(m.res), boss: m.boss, visited: m.visited })),
        })),
      })),
    })),
  },
];
export const expeditionEntered = (id, level, { hp, bought, limit }) => [S2C.EXPEDITION_SCENE, { id, classLevel: level, hpEssence: hp, bhet: bought, bhec: limit }];
export const expeditionUnlocked = (id, level) => [S2C.EXPEDITION_UNLOCKED, { id, classLevel: level }];
/** grade: 3 là thấp nhất, 7 là cao nhất. */
export const expeditionPassed = ({ grade, score, exp, bonusExp, reward, items, first }, { itemObject }) => [
  S2C.EXPEDITION_PASSED,
  { evaluation: grade, exp: String(exp), addExp: String(bonusExp), award: awardObject(reward, items, itemObject), first, point: score },
];
/** prizes: bốn phần thưởng của một hàng thẻ, cái thứ pos là cái người chơi lật được. */
export const cardsFlipped = (row, pos, prizes, { itemObject }) => [
  S2C.EXPEDITION_CARDS,
  { cardType: row, pos, awards: prizes.map((p) => awardObject(p.reward, p.items, itemObject)) },
];
