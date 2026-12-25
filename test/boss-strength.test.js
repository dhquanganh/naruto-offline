import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Battle } from '../src/game/battle/battle.js';
import { bossRateHp, bossStats, expectedStrength } from '../src/game/formulas.js';

const BOSS = { name: 'Boss', school: 0, appr: 1, crit: 4000, toughness: 0, hit: 10_000, dodge: 0, block: 0, pierce: 0, lethal: 2000, speed: 100, chakra: 0, slots: [], talents: [] };
const fighter = (battleId, extra = {}) => ({
  ...BOSS, battleId, level: 1, crit: 0, lethal: 0, hp: 1_000_000, attack: [1000, 1000, 1000], defense: [0, 0, 0], specialAttack: 0, specialDefense: 0, distance: 0, attackDistance: 0, hitEffect: 0, loadout: [], traits: {}, ...extra,
});
const duel = (red, blue) => new Battle({ red: [fighter(1, { speed: 200, ...red })], blue: [fighter(1001, blue)], data: { buffs: new Map(), talents: new Map() }, random: () => 0.5 });
const hits = (turn) => turn.action.suites.flat().map((f) => f.damage ?? f.kind);

describe('sức mạnh của boss thế giới', () => {
  const at = (strength, level = 120) => bossStats({ ...BOSS, level }, strength);

  it('đội mạnh hơn mức dự kiến thì boss mạnh theo, không có trần như quái trong ải', () => {
    const usual = expectedStrength(120);
    const [base, triple, huge] = [at(usual), at(usual * 3), at(usual * 9)];
    assert.ok(triple.hp > base.hp * 3 && huge.hp > triple.hp * 3, `${base.hp} ${triple.hp} ${huge.hp}`);
    assert.ok(Math.abs(triple.attack[0] / base.attack[0] - 3) < 0.01 && triple.defense[0] > base.defense[0] * 2);
    assert.ok(at(1).hp < base.hp, 'đội yếu thì boss vẫn yếu theo');
    assert.ok(at(1e6).hp < 2 ** 31, 'vừa số 32 bit của client');
    assert.ok([...Object.values(huge).flat()].filter((v) => typeof v === 'number').every(Number.isInteger));
  });

  it('nổi giận từ lượt 30: đòn mạnh dần và không né mãi được', () => {
    const { rage } = at(4);
    const battle = duel({ hp: 1e9 }, { hp: 1e9, rage });
    const dealt = Array.from({ length: 50 }, () => battle.nextTurn()).filter((t) => !t.isRed).map((t) => hits(t)[0]);
    assert.deepEqual([dealt[0], dealt[14], dealt[24]], [1000, 1000, 2000], 'lượt 2, 30 và 50');

    const nimble = duel({ hp: 1e9, dodge: 10_000 }, { hp: 1e9, rage });
    const tries = Array.from({ length: 60 }, () => nimble.nextTurn()).filter((t) => !t.isRed).map((t) => hits(t)[0]);
    assert.ok(tries.slice(0, 15).every((h) => h === 'avoid') && tries.at(-1) > 0, tries.join(' '));
  });

  it('đòn trừ theo phần trăm máu tối đa chỉ tính trên 5% máu của boss', () => {
    const maxHp = 100_000_000;
    const battle = duel({ attack: [0, 0, 0], traits: { self: { auraHp: 0.03 }, team: {} } }, { hp: maxHp, rateHp: bossRateHp(maxHp) });
    battle.nextTurn();
    assert.equal(battle.nextTurn().ticks[0].value, -150_000);
  });

  it('da độc: đánh trúng nhiều nhịp cũng chỉ mất 6% máu một lần, ở đầu lượt sau', () => {
    const skill = { id: 7, name: 'Chiêu', icon: 1, tips: '', action: 51, hurtAction: 0, hurtEffect: 0, distance: 0, castDistance: 0, cooldown: 1, cost: 0, power: 1, effects: [{ type: 5, value: 1, rounds: 6 }] };
    const battle = duel({ traits: { self: { toxicSkin: 0.06 }, team: {} }, attack: [0, 0, 0] }, { loadout: [{ skill }] });
    battle.nextTurn();
    const struck = battle.nextTurn();
    assert.equal(hits(struck).length, 6);
    assert.ok(struck.end.every((f) => f.kind !== 'hp'), 'chưa mất máu ngay');
    const before = battle.blue.hp;
    battle.nextTurn();
    const next = battle.nextTurn();
    assert.equal(next.ticks[0].value, -60_000);
    assert.ok(before - battle.blue.hp >= 60_000);
  });
});
