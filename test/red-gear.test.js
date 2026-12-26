import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gearBadges, talentBadges } from '../src/game/battle/badges.js';
import { Battle } from '../src/game/battle/battle.js';
import { traitDrains } from '../src/game/battle/drains.js';
import { encodeStart, encodeTurn } from '../src/game/battle/encode.js';
import { suitTrait } from '../src/game/battle/traits.js';
import { BOSS_POISON_MAX } from '../src/game/formulas.js';
import { readBattle } from './game-client.js';

const row = (id, extra) => ({ id, name: `Buff ${id}`, tips: '', icon: id, location: 0, effectId: 0, func: 0, stacks: false, ...extra });
const talent = (id, tips = '', extra = {}) => ({ id, name: `Thiên phú ${id}`, icon: id, tips, needs: [], kekkei: 0, ...extra });
const data = {
  buffs: new Map([
    row(3, { icon: 9002 }), row(9003), row(9014), row(9015, { icon: 9016 }), row(9016), row(9034),
    row(20, { icon: 71, func: 23, name: 'Tăng bạo kích' }), row(100_020, { icon: 71, func: 23, name: 'Cộng dồn bạo kích' }),
    row(3000, { icon: 500, tips: 'Izanagi, tỷ lệ kích hoạt' }), row(3001, { icon: 500, tips: 'Phòng thủ Nhẫn thuật tăng, phong ấn bị động' }), row(3002, { icon: 501 }), row(3003, { icon: 502, name: 'NotSpecified' }),
  ].map((b) => [b.id, b])),
  talents: new Map([
    talent(305, 'Bạo kích +50 mỗi khi kỹ năng kích hoạt, tối đa 100', { icon: 71 }), talent(2010, 'Phòng thủ Nhẫn thuật tăng, phong ấn bị động. Thời gian hiệu lực - 5 lượt', { icon: 500 }),
    talent(4001, 'Cho toàn đội: Chính xác +2000', { icon: 501 }), talent(4002, 'Máu +10%', { icon: 502 }), talent(4003, 'Không rõ', { icon: 501 }),
  ].map((t) => [t.id, t])),
};
const gear = (id) => suitTrait({ id, tips: '' }).traits;
const SKILL = { id: 7, name: 'Chiêu', icon: 1, tips: '', action: 51, hurtAction: 0, hurtEffect: 0, distance: 0, castDistance: 0, cooldown: 1, cost: 0, power: 1, effects: [] };
const GUARD = { id: 8, name: 'Chặn', icon: 1, tips: '', action: 51, distance: 0, cooldown: 1, chance: 10_000, kind: 1, effects: [] };
const fighter = (battleId, extra = {}) => ({
  battleId, name: `N${battleId}`, school: 0, appr: 1, level: 1, hp: 10_000, chakra: 0, speed: 100, attack: [1000, 1000, 1000], defense: [0, 0, 0], specialAttack: 0, specialDefense: 0,
  crit: 0, toughness: 0, hit: 10_000, dodge: 0, block: 0, pierce: 0, lethal: 0, distance: 0, attackDistance: 0, hitEffect: 0, loadout: [], traits: {}, ...extra,
});
/** Bên đỏ đánh trước. roll: số ngẫu nhiên dùng cho cả trận. */
const duel = ({ red = {}, blue = {}, roll = 0.5, drains } = {}) => {
  const random = Array.isArray(roll) ? () => (roll.length > 1 ? roll.shift() : roll[0]) : () => roll;
  return new Battle({ red: [fighter(1, { speed: 200, ...red })], blue: [fighter(1001, blue)], data, random, drains });
};
const worn = (id, extra = {}) => ({ traits: { self: gear(id), team: {} }, ...extra });
const hit = (turn) => turn.action.suites.flat().filter((f) => f.kind === 'injured').map((f) => f.damage);
const suck = (turn) => turn.action.suites.flat().filter((f) => f.kind === 'suck').map((f) => f.value);
const withSkill = (battle) => { battle.auto = true; return battle; };

describe('đồ đỏ: mỗi món một luật riêng', () => {
  it('Kubikiribocho: 25% hồi 20% sát thương, mỗi hiệp hồi 5% máu hiện tại', () => {
    const lucky = duel({ red: worn(9001, { startHp: 5000 }), roll: 0.2 }).nextTurn();
    assert.equal(lucky.ticks[0].value, 250);
    assert.deepEqual(suck(lucky), [Math.round(hit(lucky)[0] * 0.2)]);
    assert.deepEqual(suck(duel({ red: worn(9001, { startHp: 5000 }), roll: 0.3 }).nextTurn()), []);
  });

  it('Samehada: hồi 10 chakra, 25% hút 10% chakra của đối thủ, tối đa 75', () => {
    const chakra = (roll) => duel({ red: worn(9002), blue: { chakra: 500 }, roll }).nextTurn().ticks.filter((t) => t.type === 'energy').map((t) => t.value);
    assert.deepEqual([chakra(0.2), chakra(0.3)], [[10, 50], [10]]);
  });

  it('Nuibari: 35% bỏ qua phòng thủ nhưng không bỏ qua né tránh', () => {
    const tank = { defense: [900, 900, 900] };
    const damageAt = (roll) => hit(duel({ red: worn(9003), blue: tank, roll }).nextTurn())[0];
    assert.ok(damageAt(0.34) > 5 * damageAt(0.36));
    assert.deepEqual(hit(duel({ red: worn(9003, { hit: 0 }), blue: { ...tank, dodge: 10_000 }, roll: 0.1 }).nextTurn()), []);
  });

  it('Kabutowari: bỏ qua kỹ năng bị động chặn đòn', () => {
    const blue = { loadout: [{ passive: GUARD }] };
    assert.deepEqual(hit(duel({ blue }).nextTurn()), []);
    assert.equal(hit(duel({ red: worn(9004), blue }).nextTurn()).length, 1);
  });

  it('Shibuki: chậm hơn thì né đòn mở màn, và 5% sống sót với 1 máu', () => {
    const battle = duel({ blue: worn(9005) });
    assert.deepEqual(hit(battle.nextTurn()), []);
    battle.nextTurn();
    assert.equal(hit(battle.nextTurn()).length, 1, 'chỉ né đòn đầu');
    assert.equal(hit(duel({ blue: worn(9005, { speed: 300 }) }).nextTurn()).length, 1, 'nhanh hơn thì không né');
    const fatal = (roll) => { const b = duel({ red: { attack: [1e6, 0, 0] }, blue: { traits: { self: { lastStand: 0.05 }, team: {} } }, roll }); b.nextTurn(); return b.blue.hp; };
    assert.deepEqual([fatal(0.04), fatal(0.06)], [1, 0]);
  });

  it('Kiba: 15% đánh thêm một lần, client nhận hai phần trong một lượt', () => {
    const battle = duel({ red: worn(9006), roll: 0.1 });
    const turn = battle.nextTurn();
    assert.ok(turn.prior && hit(turn.prior).length === 1 && hit(turn).length === 1);
    const { round } = readBattle(encodeTurn(battle, turn, battle.red, false));
    assert.deepEqual([round.length, round[0].check.blue.hp - round[1].check.blue.hp], [2, hit(turn)[0]]);
    assert.equal(duel({ red: worn(9006), roll: 0.2 }).nextTurn().prior, null);
  });

  it('Hiramekarei: 40% tăng 25% công tuyệt kỹ, chỉ khi dùng kỹ năng', () => {
    const strike = (id, roll, loadout) => hit(withSkill(duel({ red: { ...(id && worn(id)), attack: [0, 0, 0], specialAttack: 4000, loadout }, roll })).nextTurn())[0];
    const skill = [{ skill: SKILL }];
    assert.equal(strike(9007, 0.39, skill), Math.round(strike(null, 0.39, skill) * 1.25));
    assert.equal(strike(9007, 0.41, skill), strike(null, 0.41, skill));
    assert.equal(strike(9007, 0.39, []), strike(null, 0.39, []));
  });

  it('Hồ Lô Son hút 10% nhưng không quá 10.000, Lưỡi Kiếm Kage 25% không quá 25.000', () => {
    const heal = (id, attack) => suck(duel({ red: worn(id, { hp: 1e6, startHp: 1, attack: [attack, 0, 0] }), blue: { hp: 1e9 } }).nextTurn())[0];
    assert.deepEqual([heal(9013, 1000), heal(9013, 1e6)], [100, 10_000]);
    assert.deepEqual([heal(10_001, 1000), heal(10_001, 1e6)], [250, 25_000]);
  });

  it('Sợi Chỉ Vàng và Manda: dùng kỹ năng thì lượt sau đối thủ mất 5% hoặc 3% máu, đúng một lần', () => {
    for (const [id, share] of [[9014, 0.05], [9034, 0.03]]) {
      const battle = withSkill(duel({ red: worn(id, { attack: [10, 0, 0], loadout: [{ skill: { ...SKILL, cooldown: 9 } }] }), blue: { hp: 100_000, attack: [0, 0, 0] } }));
      const first = battle.nextTurn();
      assert.ok(first.end.some((f) => f.kind === 'buffAdd' && f.buff.id === id && f.red === false), 'hiện icon trên đối thủ');
      assert.deepEqual(battle.nextTurn().ticks, [{ type: 'hp', value: -100_000 * share }]);
      battle.nextTurn();
      assert.deepEqual(battle.nextTurn().ticks, []);
    }
  });

  it('ngoài PvP chỉ còn độc của Manda có tác dụng, và chỉ mô tả của những món kia ghi là chỉ trong PvP', () => {
    const share = (id) => {
      const battle = withSkill(duel({ red: worn(id, { attack: [10, 0, 0], loadout: [{ skill: { ...SKILL, cooldown: 9 } }] }), blue: { hp: 100_000, attack: [0, 0, 0] }, drains: { red: false, blue: true } }));
      battle.nextTurn();
      return battle.nextTurn().ticks;
    };
    assert.deepEqual([share(9034), share(9014)], [[{ type: 'hp', value: -3000 }], []]);
    assert.deepEqual([9034, 9014, 9016, 9001].map((id) => traitDrains({ self: gear(id) })), [false, true, true, false]);
  });

  it('độc Manda lên boss thế giới tính trên máu thật nhưng mỗi lần trừ tối đa 50 triệu', () => {
    const poison = (hp, boss = {}) => {
      const battle = withSkill(duel({ red: worn(9034, { attack: [10, 0, 0], loadout: [{ skill: { ...SKILL, cooldown: 9 } }] }), blue: { hp, attack: [0, 0, 0], ...boss }, drains: { red: false, blue: true } }));
      battle.nextTurn();
      return battle.nextTurn().ticks[0].value;
    };
    const boss = { rateHp: 9_000_000, poisonMax: BOSS_POISON_MAX };
    assert.deepEqual([poison(1e10, boss), poison(1e9, boss), poison(1e10)], [-50_000_000, -30_000_000, -300_000_000]);
  });

  it('Bình Hổ Phách: phản 20% và có thể đốt người đánh tới 10% máu', () => {
    const battle = duel({ red: { hp: 100_000 }, blue: worn(9016), roll: 0.2 });
    const turn = battle.nextTurn();
    assert.ok(turn.action.suites.flat().some((f) => f.kind === 'reflect' && f.value === -Math.round(hit(turn)[0] * 0.2)));
    assert.ok(turn.end.some((f) => f.kind === 'buffAdd' && f.buff.id === 9015 && f.red));
    battle.nextTurn();
    assert.deepEqual(battle.nextTurn().ticks, [{ type: 'hp', value: -2000 }]);
  });

  it('kiếm của Kage: hồi 20% máu tối đa khi đánh trúng, và 30 chakra khi đánh thường', () => {
    const mend = (roll) => duel({ red: worn(10_002, { startHp: 1 }), roll }).nextTurn().end.find((f) => f.kind === 'hp')?.value;
    assert.deepEqual([mend(0.05), mend(0.5)], [2000, undefined]);
    assert.equal(duel({ red: worn(10_003) }).nextTurn().end.find((f) => f.kind === 'energy').value, 30);
  });

  it('Thất Tinh Kiếm, Quạt Ba Tiêu, bộ Cóc và Katsuyu cộng đúng thứ ghi trong mô tả', () => {
    assert.deepEqual([9011, 9012, 9040, 9046].map(gear), [{ controlHit: 0.15 }, { attackRate: 0.15, specialAttackRate: 0.15 }, { skillDamage: 0.15 }, { critDamage: 0.15 }]);
    const damageOf = (red) => hit(withSkill(duel({ red })).nextTurn())[0];
    const skill = { loadout: [{ skill: SKILL }] };
    assert.equal(damageOf(worn(9040, skill)), Math.round(damageOf(skill) * 1.15));
    assert.equal(damageOf(worn(9046, { crit: 10_000 })), Math.round(damageOf({ crit: 10_000 }) * 1.15));
  });
});

describe('icon trong trận', () => {
  it('thiên phú tìm đúng dòng buff theo icon và mô tả; không có dòng hoặc chưa có tác dụng thì không hiện', () => {
    const badges = talentBadges([305, 2010, 4001, 4002, 4003], data);
    assert.deepEqual(badges.map((b) => [b.id, b.aura, b.rounds]), [[3001, false, 5], [3002, true, 0]]);
    assert.deepEqual(gearBadges([9003, 9002, 9004].map((id) => ({ talent: talent(id) })), data).map((b) => b.id), [9003, 3]);
  });

  it('hiện ở lượt đầu, gỡ khi hết thời hạn, người vào sau không dính icon của người trước', () => {
    const badge = { id: 3001, icon: 500, location: 0, value: 0, chance: 0, rounds: 1, effectId: 0 };
    const battle = new Battle({ red: [fighter(1, { speed: 200, attack: [6000, 0, 0], badges: [badge] })], blue: [fighter(1001, { badges: [{ ...badge, id: 9003, rounds: 0 }] }), fighter(1002)], data, random: () => 0.5 });
    const first = battle.nextTurn();
    assert.deepEqual(first.begin.map((f) => [f.red, f.kind, f.buff.id]), [[true, 'buffAdd', 3001], [false, 'buffAdd', 9003]]);
    const { round } = readBattle(encodeTurn(battle, first, battle.red, false));
    assert.deepEqual(round[0].begin.map((f) => [f.isRed, f.buff, f.icon]), [[true, 3001, 500], [false, 9003, 500]]);
    assert.deepEqual(battle.nextTurn().begin, []);
    const third = battle.nextTurn(); // hiệp 2
    assert.deepEqual(third.begin.map((f) => [f.kind, f.id]), [['buffRemove', 3001]]);
    assert.ok(third.change?.blueDead && third.end.some((f) => f.kind === 'buffRemove' && f.id === 9003 && !f.red));
  });

  it('thiên phú của đồng đội có tác dụng cả đội thì ai cũng hiện; cộng dồn thì gửi lại để client tăng số', () => {
    const aura = { id: 3002, icon: 501, location: 0, value: 0, chance: 0, rounds: 0, effectId: 0, aura: true };
    const traits = { self: {}, team: { onSkill: [{ stat: 'crit', per: 50, max: 100 }] } };
    const battle = new Battle({ red: [fighter(1, { speed: 200, traits, loadout: [{ skill: SKILL }] }), fighter(2, { badges: [aura] })], blue: [fighter(1001, { hp: 1e9, attack: [0, 0, 0] })], data, random: () => 0.5 });
    battle.auto = true;
    const turns = Array.from({ length: 6 }, () => battle.nextTurn());
    assert.deepEqual(turns[0].begin.map((f) => f.buff.id), [3002]);
    assert.deepEqual(turns.flatMap((t) => t.end).filter((f) => f.kind === 'buffAdd').map((f) => [f.buff.id, f.buff.value]), [[100_020, 50], [100_020, 100]], 'đủ mức tối đa thì thôi');
  });

  it('bùa đang dùng của người chơi nằm trong gói mở trận', () => {
    const boost = { id: 5, kind: 2, icon: 77, location: 0, level: 1, timing: 1, seconds: 60, clearing: 0, scope: 0, effects: [{ type: 3, value: 500 }] };
    const { start } = readBattle(encodeStart(duel(), { player: { guid: '1', name: 'A', appr: 1, level: 9, boosts: [{ boost, left: 30 }] }, background: '7' }));
    assert.deepEqual(start.players[0].boosts, [{ id: 5, kind: 2, icon: 77, at: 0, effects: [[3, 500]] }]);
  });
});
