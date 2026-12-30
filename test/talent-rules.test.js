import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { BattleEffects } from '../src/game/art/battle-effects.js';
import { Battle, HEAL_EFFECT } from '../src/game/battle/battle.js';
import { markDrains } from '../src/game/battle/drains.js';
import { combine, traitsOf } from '../src/game/battle/traits.js';

const FUNCS = { 26: 29, 30: 33, 80: 10_101, 101: 1103, 10_001: 10_001, 10_002: 10_003, 10_011: 14, 10_038: 46, 10_048: 10_001, 10_051: 10_100, 10_060: 1002, 30_000: 10_104, 30_001: 10_103, 100_028: 31, 100_048: 45 };
const buffs = new Map(Object.entries(FUNCS).map(([id, func]) => [Number(id), { id: Number(id), name: `Buff ${id}`, tips: '', icon: Number(id), location: 0, effectId: 0, func, stacks: Number(id) >= 100_000 }]));
const data = { buffs, talents: new Map() };
const HP = 1_000_000;
const BASE = { name: 'A', school: 0, appr: 1, level: 1, hp: HP, chakra: 0, speed: 100, attack: [1000, 1000, 1000], defense: [0, 0, 0], specialAttack: 0, specialDefense: 0, crit: 0, toughness: 0, hit: 10_000, dodge: 0, block: 0, pierce: 0, lethal: 0, distance: 0, attackDistance: 0, hitEffect: 0, slots: [], talents: [], loadout: [], traits: {} };
const self = (own, team = {}) => ({ traits: { self: own, team } });
const effect = (type, more) => ({ type, buff: 0, value: 0, rounds: 1, chance: 10_000, onEnemy: false, cap: 0, proc: 0, effectId: 0, ...more });
const skill = (effects, more = {}) => ({ skill: { id: 7, name: 'Chiêu', icon: 1, tips: '', action: 51, hurtAction: 0, hurtEffect: 0, distance: 0, castDistance: 0, cooldown: 1, cost: 0, power: 1, effects, ...more } });
/** Đỏ đánh trước. random mặc định 0.5: mọi tỉ lệ từ 50% trở xuống đều trượt. */
const duel = (red = {}, blue = {}, { random = () => 0.5, arts = [], drains } = {}) => new Battle({
  drains,
  red: [red].flat().map((f, i) => ({ ...BASE, battleId: i + 1, speed: 200, ...f })), blue: [blue].flat().map((f, i) => ({ ...BASE, battleId: 1001 + i, ...f })), data, arts, random,
});
const kinds = (turn) => turn.action.suites.flat().map((f) => f.kind);
const dealt = (turn) => turn.action.suites.flat().filter((f) => f.kind === 'injured').reduce((sum, f) => sum + f.damage, 0);
const cast = (b, turnNo = 0) => { for (let i = 0; i < turnNo; i += 1) b.nextTurn(); b.queueSkill(0); return b.nextTurn(); };
/** Kết quả những đòn của bên đỏ. */
const redTurns = (b, count) => Array.from({ length: count * 2 }, () => b.nextTurn()).filter((t) => t.isRed);

describe('đọc thiên phú', () => {
  const talents = new Map([
    [301, 'Chống đỡ+50 mỗi khi kỹ năng kích hoạt, tối đa 500'], [1104, 'Kháng khống chế +2,5% mỗi khi kỹ năng kích hoạt; tối đa +25%<br>Lưu ý: Choáng'], [904, 'Phòng thủ đặc biệt +4% mỗi khi kỹ năng kích hoạt, tối đa 40%'],
    [1001, 'Tỷ lệ khống chế +1% mỗi khi kỹ năng kích hoạt; tối đa +10%.'], [2060, 'Chakra ban đầu +300<br>Cho toàn đội: Chống đỡ +2000.'], [2018, 'chỉ trong PvP'], [2069, 'x'],
  ].map(([id, tips]) => [id, { id, tips }]));
  const stack = (id) => traitsOf([id], talents).team.onSkill[0];

  it('cộng dồn theo kỹ năng: viết liền dấu cộng, phần trăm lẻ, dấu chấm phẩy đều đọc được', () => {
    assert.deepEqual(stack(301), { stat: 'block', per: 50, max: 500 });
    assert.deepEqual(stack(1104), { stat: 'resistControl', per: 0.025, max: 0.25 }, 'kháng khống chế không phải dẻo dai');
    assert.deepEqual(stack(904), { stat: 'specialDefense', per: 0.04, max: 0.4 });
    assert.deepEqual(stack(1001), { stat: 'controlHit', per: 0.01, max: 0.1 });
    assert.deepEqual(traitsOf([2060], talents).team, { toughness: 2000 }, 'dòng buff của game là dẻo dai');
  });

  it('phần "chỉ trong PvP" chỉ có ở trận với bot và người chơi khác', () => {
    assert.deepEqual([traitsOf([2018], talents).self, traitsOf([2018], talents, true).self], [{}, { critEvery: 2 }]);
    assert.deepEqual([traitsOf([2069], talents).self.lethal, traitsOf([2069], talents, true).self.lethal], [undefined, 5000]);
  });
});

describe('luật của thiên phú trong trận', () => {
  it('hai thiên phú cùng cộng dồn một chỉ số thì mỗi cái có mức tối đa riêng', () => {
    const rules = [{ stat: 'crit', per: 300, max: 600 }, { stat: 'crit', per: 100, max: 200 }];
    const b = duel([{ ...self({}, { onSkill: rules }), loadout: [skill([])] }, {}]);
    for (let i = 0; i < 4; i += 1) { cast(b); b.nextTurn(); }
    assert.deepEqual(b.teams.red.map((f) => f.stat('crit')), [800, 800], 'cả đội cùng được cộng');
  });

  it('kháng khống chế cộng dồn làm giảm tỉ lệ bị choáng; nhiều nguồn cộng lại quá 100% thì miễn nhiễm', () => {
    const stun = { loadout: [skill([effect(3, { buff: 10_001, onEnemy: true, chance: 6000 })])] };
    const stunned = (blue, flat = 0) => { const b = duel(stun, blue); if (flat) b.blue.addBuff(buffs.get(101), { value: flat, rounds: 5 }); cast(b); return b.nextTurn().action === null; };
    assert.equal(stunned({}), true);
    assert.equal(stunned(self({ resistControl: 0.15 })), false, '60% còn 45%');
    assert.equal(stunned({}, 1500), false, 'bảng ghi 1500 cũng là 15%');
    assert.equal(stunned(self({ resistControl: 0.7 }), 0.6), false);
    const b = duel({ ...self({}, { onSkill: [{ stat: 'resistControl', per: 0.1, max: 0.2 }] }), loadout: [skill([])] }, stun);
    cast(b);
    assert.ok(Math.abs(b.red.ward('resistControl') - 0.1) < 1e-9);
  });

  it('cứ hai lượt chắc chắn bạo kích, né hoặc chặn một đòn, nếu chỉ số hơn đối thủ', () => {
    const crits = (red, blue) => redTurns(duel(red, blue), 4).map((t) => t.action.suites[0][0].crit);
    assert.deepEqual(crits({ ...self({ critEvery: 2 }), crit: 100 }, {}), [false, true, false, true]);
    assert.deepEqual(crits({ ...self({ critEvery: 2 }), crit: 100 }, { toughness: 100 }), [false, false, false, false]);
    assert.deepEqual(redTurns(duel({ hit: 12_000 }, { ...self({ dodgeEvery: 2 }), dodge: 2500 }), 4).map((t) => kinds(t)[0]), ['injured', 'avoid', 'injured', 'avoid']);
    assert.deepEqual(redTurns(duel({}, { ...self({ blockEvery: 2 }), block: 100 }), 4).map((t) => t.action.suites[0][0].blocked), [false, true, false, true]);
  });

  it('bốn lượt đầu chắc chắn chặn, giáp chakra có từ lượt thứ năm', () => {
    const b = duel({}, { ...self({ sureBlock: 4, chakraShield: 0.05, chakraShieldMax: 0.3, chakraShieldFrom: 5 }), chakra: 1000 });
    assert.deepEqual(redTurns(b, 6).map((t) => [t.action.suites[0][0].blocked, dealt(t)]), [...Array(4).fill([true, 500]), [false, 700], [false, 700]]);
  });

  it('né mọi đòn trong ba lượt; "bỏ qua né tránh" thì vẫn trúng', () => {
    const guard = self({ evadeAll: 3 });
    assert.deepEqual(redTurns(duel({}, guard), 4).map((t) => kinds(t)[0]), ['avoid', 'avoid', 'avoid', 'injured']);
    assert.deepEqual(redTurns(duel({ ...self({ ignoreDodge: 5 }), hit: 0 }, { ...guard, dodge: 9000 }), 2).map((t) => kinds(t)[0]), ['injured', 'injured']);
  });

  it('đỡ đòn chí mạng bằng toàn bộ chakra, tối đa hai lần, dưới 50 chakra thì thôi', () => {
    const b = duel({}, { ...self({ fatalShields: 2, fatalShieldChakra: 50 }), hp: 500, chakra: 60 });
    assert.deepEqual([kinds(b.nextTurn()), b.blue.hp, b.blue.energy], [['avoid'], 500, 0]);
    b.nextTurn();
    b.nextTurn();
    assert.equal(b.result, 0, 'hết chakra thì gục');
    const combo = duel({ loadout: [skill([effect(5, { value: 1, rounds: 3 })])] }, { ...self({ fatalShields: 2, fatalShieldChakra: 50 }), hp: 500, chakra: 60 });
    assert.deepEqual([kinds(cast(combo)), combo.blue.shields], [['avoid', 'avoid', 'avoid'], 1], 'cả đòn liên hoàn tính một lần');
  });

  it('đảo ngược mất máu: độc, chảy máu và mất máu mỗi lượt đều thành hồi máu', () => {
    const b = duel(self({ bleedHeals: true }), self({ auraHp: 0.03 }));
    b.red.hp = HP / 2;
    b.red.poison = 0.06;
    assert.deepEqual(b.nextTurn().ticks.map((t) => t.value), [60_000, 30_000]);
  });

  it('đối thủ mỗi 30 chakra tiêu cho kỹ năng thì mất 1% máu', () => {
    const b = duel({ chakra: 100, loadout: [skill([], { cost: 65 })] }, self({ skillBurn: 0.01, skillBurnChakra: 30 }));
    const turn = cast(b);
    assert.equal(turn.end.find((f) => f.kind === 'hp').value, -20_000);
  });

  it('tăng tỉ lệ Izanagi và Hồi sinh; hồi sinh thì hồi thêm máu và hết hồi chiêu', () => {
    const izanagi = duel({}, self({ izanagiChance: 0.4 }));
    izanagi.blue.addBuff(buffs.get(30_000), { value: 0.5, rounds: 5, chance: 1500 });
    izanagi.nextTurn();
    assert.equal(izanagi.blue.hp, HP, '15% + 40% là vừa đủ kích hoạt');
    const rebirth = duel({}, { ...self({ rebirthChance: 0.4, rebirthBonus: 0.25 }), hp: 1000 });
    rebirth.blue.addBuff(buffs.get(30_001), { value: 0.25, rounds: 5, chance: 1500 });
    rebirth.nextTurn();
    assert.equal(rebirth.blue.hp, 500);
    const immortal = { passive: { id: 1, name: 'Bất tử', kind: 4, chance: 10_000, cooldown: 2, effects: [], action: 0, distance: 0 } };
    const reset = duel({}, { ...self({ reviveBonus: 0.3, reviveReset: true }), hp: 1000, loadout: [immortal, skill([])] });
    reset.blue.skills[0].readyIn = 5;
    reset.nextTurn();
    assert.deepEqual([reset.blue.hp, reset.blue.skills[0].readyIn], [301, 0]);
  });

  it('thiên phú Thiên của Pain: cuối lượt nào của mình cũng hết hồi chiêu một kỹ năng, suốt cả trận', () => {
    const b = duel({ ...self({ resetCooldown: true }), loadout: [skill([]), skill([], { id: 8 })] }, {});
    for (let round = 0; round < 12; round += 1) {
      for (const slot of b.red.skills) slot.readyIn = 9;
      const turn = b.nextTurn();
      assert.equal(turn.end.filter((f) => f.red && f.kind === 'clearCooldown').length, 1, `lượt ${round + 1}`);
      assert.equal(b.red.skills.filter((s) => s.readyIn === 0).length, 1);
      b.nextTurn(); // lượt của đối thủ thì không
      assert.ok(b.red.skills.some((s) => s.readyIn > 0));
    }
  });

  it('gai: càng ít máu phản lại càng nhiều; làm yếu dần: công giảm 5% mỗi lượt, tối đa ba lần', () => {
    const b = duel({}, self({ thorns: 0.05 }));
    b.nextTurn();
    assert.equal(HP - b.red.hp, 50, 'ít nhất 5%');
    b.blue.hp = HP / 4;
    b.nextTurn();
    const before = b.red.hp;
    b.nextTurn();
    assert.ok(before - b.red.hp > 750);
    assert.deepEqual(redTurns(duel({}, self({ witherAttack: 0.05, witherMax: 3 })), 5).map(dealt), [950, 900, 850, 850, 850]);
  });

  it('nhiều lớp giảm sát thương nhân với nhau, lớp nào cũng còn tác dụng', () => {
    const layered = combine(...Array(6).fill({ damageTaken: -0.23 }), { damageTaken: -0.15 });
    assert.ok(Math.abs(1 + layered.damageTaken - 0.77 ** 6 * 0.85) < 1e-9);
    const b = duel({}, self({ damageTaken: -0.5 }));
    b.blue.addBuff({ ...buffs.get(30), id: 10_053, func: 10_102 }, { value: 0.5, rounds: 5 });
    assert.equal(dealt(b.nextTurn()), 250);
  });

  it('công theo chakra; thể thuật gấp đôi cả khi đánh lẫn khi bị đánh', () => {
    assert.equal(dealt(duel({ ...self({ attackPerChakra: 0.002, attackPerChakraMax: 1 }), chakra: 250 }).nextTurn()), 1500);
    assert.equal(dealt(duel({ ...self({ attackPerChakra: 0.002, attackPerChakraMax: 1 }), chakra: 9999 }).nextTurn()), 2000);
    assert.equal(dealt(duel(self({ bodyDouble: true }), { defense: [500, 0, 0] }).nextTurn()), 1500, 'công 2000 trừ thủ 500');
    assert.equal(dealt(duel({}, self({ bodyDouble: true })).nextTurn()), 2000);
    assert.equal(dealt(duel({ school: 1 }, self({ bodyDouble: true })).nextTurn()), 1000, 'nhẫn thuật thì không');
  });

  it('da độc: có thể dính thêm một hiệu ứng xấu; phong ấn khi nhiều chakra hơn', () => {
    const cursed = duel({}, self({ toxicSkin: 0.06, toxicCurse: 1 }));
    const turn = cursed.nextTurn();
    assert.deepEqual(turn.end.filter((f) => f.kind === 'buffAdd').map((f) => [f.red, f.buff.id]), [[true, 10_011]]);
    const seal = duel({ ...self({ sealChance: 1 }), chakra: 50 });
    seal.nextTurn();
    assert.equal(seal.nextTurn().action, null);
    const poor = duel(self({ sealChance: 1 }), { chakra: 50 });
    poor.nextTurn();
    assert.ok(poor.nextTurn().action);
  });

  it('trạng thái ngẫu nhiên và đánh dấu chỉ kéo dài ba lượt', () => {
    const b = duel({ ...self({ randomStance: 0.15, stanceRounds: 3 }), specialDefense: 1000 });
    assert.equal(b.red.stat('specialDefense'), 1150);
    redTurns(b, 4);
    assert.equal(b.red.stat('specialDefense'), 1000);
    const marked = duel(self({ markDamage: 0.05, markMax: 3 }));
    redTurns(marked, 4);
    assert.equal(marked.blue.marks, 3);
    marked.blue.markedAt = -99;
    marked.nextTurn();
    marked.blue.markedAt = -99;
    marked.nextTurn();
    assert.equal(marked.blue.marks, 0);
  });

  it('tất cả chỉ số +10% cho cả đội, trừ tốc độ', () => {
    const rates = Object.fromEntries(['hp', 'attack', 'defense', 'specialAttack', 'specialDefense', 'crit', 'hit', 'block'].map((k) => [`${k}Rate`, 0.1]));
    const { red } = duel({ ...self({}, rates), defense: [100, 100, 100], specialAttack: 100, specialDefense: 100, crit: 100, block: 100 });
    assert.deepEqual([red.maxHp, red.base.attack0, red.base.defense0, red.base.specialAttack, red.base.specialDefense, red.base.crit, red.base.hit, red.base.block, red.base.speed], [1_100_000, 1100, 110, 110, 110, 110, 11_000, 110, 200]);
  });

  describe('công tăng dần theo hiệp', () => {
    const naruto = (more = {}) => ({ ...self({}, { attackPerRound: 0.01 }), specialAttack: 1000, ...more });
    const attack = (f) => ['attack0', 'attack1', 'attack2', 'specialAttack'].map((key) => Math.round(f.stat(key)));
    const same = (value) => Array(4).fill(value);
    /** Con số hiện trên icon công, theo từng lần client nhận được. */
    const shown = (turns, red = true) => turns.flatMap((t) => t.end).filter((e) => e.red === red && (e.buff?.id ?? e.id) === 100_048).map((e) => (e.kind === 'buffAdd' ? Math.floor(e.buff.value) : 'gỡ'));
    const rounds = (b, count) => Array.from({ length: count * 2 }, () => b.nextTurn());

    it('thiên phú của Naruto cho cả đội, ở mọi trận', () => {
      const talents = new Map([[2073, { id: 2073, tips: '' }]]);
      for (const pvp of [false, true]) assert.equal(traitsOf([2073], talents, pvp).team.attackPerRound, 0.01);
    });

    it('mỗi hiệp +1% mọi loại công, không giới hạn, và báo cho client mỗi hiệp một lần', () => {
      const b = duel(naruto(), { hp: 1e12, attack: [0, 0, 0] });
      assert.deepEqual(attack(b.red), same(1000));
      b.nextTurn();
      assert.deepEqual(attack(b.red), same(1000), 'chưa hết hiệp đầu');
      const first = [b.nextTurn(), ...rounds(b, 2)];
      assert.deepEqual([attack(b.red), shown(first)], [same(1030), [1, 2, 3]]);
      const later = rounds(b, 117);
      assert.deepEqual([attack(b.red), shown(later).at(-1)], [same(2200), 120], 'quá 100% vẫn tăng và vẫn ghi đúng số');
      assert.equal(b.blue.stat('attack0'), 0);
    });

    it('hạ đối thủ thì vẫn giữ, chính mình gục thì người vào sau tính lại từ đầu', () => {
      const b = duel([naruto({ hp: 5000 }), {}], [{ hp: 2500, attack: [0, 0, 0] }, { hp: 1e9, attack: [2000, 0, 0] }]);
      while (b.current.blue === 0) b.nextTurn();
      const kept = b.red.stood;
      assert.ok(kept > 0);
      assert.equal(b.red.stat('attack0'), 1000 * (1 + kept / 100));
      while (b.current.red === 0) b.nextTurn();
      assert.deepEqual([b.red.stood, attack(b.red)[0]], [0, 1000]);
      const next = rounds(b, 2);
      assert.deepEqual([attack(b.red)[0], shown(next)], [1020, [1, 2]], 'đồng đội cũng được tăng');
    });

    it('chết rồi hồi sinh thì mất cộng dồn, trụ lại với 1 máu thì không', () => {
      const immortal = { passive: { id: 1, name: 'Bất Tử', kind: 4, chance: 10_000, cooldown: 9, effects: [], action: 0, distance: 0 } };
      const reborn = duel(naruto({ hp: 2500, loadout: [immortal] }), { hp: 1e9 });
      const turns = rounds(reborn, 3);
      assert.deepEqual([shown(turns), reborn.red.stood], [[1, 2, 'gỡ'], 0]);
      const steady = duel(naruto({ hp: 2500, ...self({ surviveNormal: true }, { attackPerRound: 0.01 }) }), { hp: 1e9 });
      rounds(steady, 4);
      assert.equal(steady.red.stood, 4);
    });
  });

  it('gục vì bị phản đòn cũng tự nổ được', () => {
    const bomb = { passive: { id: 2, name: 'Tự hủy', kind: 5, chance: 10_000, cooldown: 1, effects: [effect(11, { value: 4 })], action: 0, distance: 0 } };
    const b = duel([{ hp: 10, loadout: [bomb] }, {}], self({ reflect: 1 }));
    const turn = b.nextTurn();
    assert.deepEqual([turn.change.redDead, turn.end.find((f) => f.kind === 'hp' && !f.red).value], [true, -4000]);
  });
});

describe('luật của kỹ năng', () => {
  it('kỹ năng bị động gây choáng thì choáng đối thủ, không phải chính mình', () => {
    const shield = { passive: { id: 3, name: 'Khiên Sa', kind: 2, chance: 10_000, cooldown: 4, effects: [effect(3, { buff: 10_001, onEnemy: true }), effect(3, { buff: 30, value: 500 })], action: 0, distance: 0 } };
    const b = duel({}, { loadout: [shield] });
    assert.deepEqual(kinds(b.nextTurn()), ['passive']);
    assert.deepEqual([b.red.stunned, b.blue.stunned, b.blue.stat('block')], [true, false, 500]);
  });

  it('hút chakra: một lần mỗi chiêu dù nhiều nhịp, theo phần trăm và theo tỉ lệ ghi trong bảng', () => {
    const steal = (effects, random) => { const b = duel({ loadout: [skill(effects)] }, { chakra: 200 }, random && { random }); cast(b); return 200 - b.blue.energy; };
    assert.equal(steal([effect(5, { value: 0.3, rounds: 3 }), effect(8, { value: 50, onEnemy: true })]), 50);
    assert.equal(steal([effect(8, { value: 0.3, onEnemy: true })]), 60, '30% của 200');
    assert.equal(steal([effect(8, { value: 42, chance: 2500, onEnemy: true })]), 0, 'tỉ lệ 25% mà gieo ra 50');
  });

  it('buff ghi 0 lượt chỉ có hiệu lực một lượt; buff cộng dồn thì cho cả đội', () => {
    const b = duel([{ loadout: [skill([effect(3, { buff: 26, value: 10_000, rounds: 0 }), effect(3, { buff: 100_028, value: 190, rounds: 0 })])] }, {}]);
    cast(b);
    assert.equal(b.red.stat('dodge'), 10_000);
    b.nextTurn();
    b.nextTurn();
    assert.equal(b.red.stat('dodge'), 0);
    assert.deepEqual(b.teams.red.map((f) => f.stat('hit')), [10_190, 10_190]);
    b.red.hp = 1;
    b.nextTurn();
    assert.ok(b.nextTurn().begin.some((f) => f.kind === 'buffAdd' && f.buff.id === 100_028), 'người vào sau cũng hiện icon');
  });

  it('cấm thuật tăng sát thương một lượt thì chỉ tăng đúng một đòn', () => {
    const art = { id: 1, name: 'Tiên thuật', icon: 1, tips: '', cooldown: 8, effectId: 0, effects: [effect(3, { buff: 80, value: 0.5, rounds: 1 })] };
    const b = duel({}, {}, { arts: [art] });
    b.queueArt(0);
    b.nextTurn();
    b.nextTurn();
    assert.equal(b.blue.hp, HP - 1000 - 500, 'lượt sau của đối thủ vẫn còn');
    assert.equal(b.red.buffs.length, 0);
  });

  it('phần chakra chỉ có khi bấm đúng QTE', () => {
    const heal = { loadout: [skill([effect(2, { value: 30 }), effect(2, { value: 10, chance: 0 })], { power: 0 })] };
    const energy = (qte) => { const b = duel(heal); b.queueSkill(0, qte); b.nextTurn(); return b.red.energy; };
    assert.equal(energy(true) - energy(false), 10);
  });
});

describe('máy dùng cấm thuật', () => {
  const art = (id, effects, cooldown = 5) => ({ id, name: `Cấm thuật ${id}`, icon: 1, tips: '', cooldown, effectId: 0, effects });
  const REVIVE = art(1, [effect(3, { buff: 30_001, value: 0.3, rounds: 5, proc: 10_000 })]);
  const HEAL = art(2, [effect(9, { value: 1000, cap: 400_000 })]);
  const CHAKRA = art(3, [effect(2, { value: 200 })]);
  const RAGE = art(4, [effect(3, { buff: 10_055, value: 0.4, onEnemy: true })]);
  const GUARD = art(5, [effect(3, { buff: 30, value: 500, rounds: 1 })], 8);
  buffs.set(10_055, { id: 10_055, name: 'Dính đòn mạnh hơn', tips: '', icon: 1, location: 0, effectId: 0, func: 1003, stacks: false });
  const versus = (foeArts, blue = {}, arts = []) => new Battle({ red: [{ ...BASE, battleId: 1, speed: 200, attack: [0, 0, 0] }], blue: [{ ...BASE, battleId: 1001, ...blue }], data, arts, foeArts, random: () => 0.5 });
  /** Cấm thuật bên xanh dùng ở lượt kế tiếp của họ. */
  const used = (b) => { let t; do t = b.nextTurn(); while (t.isRed); return t.art?.art.id ?? 0; };

  it('sắp chết thì hồi máu trước, mất ít máu thì đặt sẵn hồi sinh, khỏe thì để dành', () => {
    const b = versus([REVIVE, HEAL], { chakra: 300 });
    assert.equal(used(b), 0, 'đầy máu thì chưa cần');
    b.blue.hp = HP * 0.6;
    assert.equal(used(b), 1);
    b.blue.hp = HP * 0.3;
    const before = b.blue.hp;
    assert.equal(used(b), 2);
    assert.ok(b.blue.hp - before >= 300_000);
    assert.equal(used(b), 0, 'đang hồi chiêu và đang có sẵn hồi sinh');
  });

  it('hồi chakra khi thiếu cho kỹ năng, tăng sát thương khi sắp ra chiêu, mỗi lượt một cấm thuật', () => {
    const b = versus([CHAKRA, RAGE], { loadout: [skill([], { cost: 50, cooldown: 9 })] });
    assert.equal(used(b), 3, 'chưa đủ chakra');
    assert.equal(used(b), 0, 'chiêu đang hồi thì thôi');
    const ready = versus([CHAKRA, RAGE], { chakra: 50, loadout: [skill([], { cost: 50, cooldown: 9 })] });
    assert.equal(used(ready), 4);
    assert.equal(ready.blue.skills[0].readyIn > 0, true, 'dùng cùng lượt với chiêu');
  });

  it('chờ hồi chiêu rồi mới dùng lại, bị phong ấn cấm thuật thì không dùng được', () => {
    const b = versus([GUARD]);
    assert.deepEqual(Array.from({ length: 10 }, () => used(b)).map((id, i) => (id ? i : null)).filter((i) => i !== null), [0, 8]);
    const sealed = new Battle({ red: [{ ...BASE, battleId: 1, speed: 200, ...self({ sealArts: 99 }) }], blue: [{ ...BASE, battleId: 1001 }], data, foeArts: [GUARD], random: () => 0.5 });
    assert.equal(used(sealed), 0);
  });

  it('người chơi tự bấm cấm thuật của mình; bỏ qua phần xem thì máy bấm giúp, trừ khi đối thủ là quái', () => {
    const uses = (foeArts, finish) => {
      const b = versus(foeArts, {}, [GUARD]);
      let count = 0;
      const queue = b.queueArt;
      b.queueArt = (index, side) => { if (side === 'red') count += 1; return queue.call(b, index, side); };
      b.maxTurns = 12;
      if (finish) b.finish();
      else for (b.auto = true; b.result === null;) b.nextTurn();
      return count;
    };
    assert.equal(uses([GUARD], false), 0);
    assert.ok(uses([GUARD], true) > 0);
    assert.equal(uses(null, true), 0);
  });
});

describe('hoạt ảnh trong trận', () => {
  const withRow = (id, effectId, run) => {
    const row = buffs.get(id);
    row.effectId = effectId;
    try { run(); } finally { row.effectId = 0; }
  };

  it('Izanagi: đòn bị hấp thụ thì hiện hiệu ứng thay cho cú trúng đòn, lúc thi triển thì không', () => withRow(30_000, -20_001, () => {
    const izanagi = { id: 1, name: 'Izanagi', icon: 1, tips: '', cooldown: 7, effectId: 30, effects: [effect(3, { buff: 30_000, value: 0.5, rounds: 5, proc: 10_000 })] };
    const b = duel({ hp: HP }, {}, { arts: [izanagi] });
    b.queueArt(0);
    const cast = b.nextTurn();
    assert.deepEqual([cast.art.art.effectId, cast.art.feedback.map((f) => [f.kind, f.buff.effectId])], [30, [['buffAdd', 0]]]);
    b.red.hp = HP / 2;
    const [hit] = b.nextTurn().action.suites[0];
    assert.deepEqual(hit, { red: true, kind: 'absorb', value: 500, effectId: -20_001 });
    assert.equal(b.red.hp, HP / 2 + 500);
  }));

  it('hồi sinh bằng buff có hiệu ứng riêng, bằng kỹ năng bị động thì dùng hiệu ứng hồi máu', () => withRow(30_001, -20_002, () => {
    const revive = (blue, prepare = () => {}) => { const b = duel({}, { hp: 10, ...blue }); prepare(b); return b.nextTurn().end.find((f) => f.kind === 'revive').effectId; };
    assert.equal(revive({}, (b) => b.blue.addBuff(buffs.get(30_001), { value: 0.5, rounds: 5, chance: 10_000 })), -20_002);
    assert.equal(revive({ loadout: [{ passive: { id: 1, name: 'Bất tử', kind: 4, chance: 10_000, cooldown: 2, effects: [], action: 0, distance: 0 } }] }), HEAL_EFFECT);
  }));

  it('hiệu ứng bám theo người chỉ đi với buff, máu và chakra chỉ dùng loại diễn một lần', () => {
    const b = duel({ loadout: [skill([effect(1, { value: 0.1, effectId: 10_004 }), effect(2, { value: 5, effectId: -10_180 }), effect(3, { buff: 20, value: 0.1, effectId: 10_105 })], { power: 0 })] });
    buffs.set(20, { id: 20, name: 'Bạo kích', tips: '', icon: 1, location: 0, effectId: 0, func: 23, stacks: false });
    b.red.hp = HP / 2;
    const { end } = cast(b);
    const of = (kind) => end.find((f) => f.kind === kind);
    assert.deepEqual([of('hp').effectId, of('energy').effectId, of('buffAdd').buff.effectId], [HEAL_EFFECT, -10_180, 10_105]);
  });

  it('gói mở trận chỉ kể những hoạt ảnh của trận đó và có file', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'naruto-effects-'));
    try {
      for (const id of ['buff/18', 'buff/10105', 'buff/20001', 'hit/-10', 'hit/-10001', 'hit/-20001']) {
        await mkdir(path.join(dir, 'effects', id), { recursive: true });
        await writeFile(path.join(dir, 'effects', id, `${path.basename(id)}.swf`), 'x');
      }
      await mkdir(path.join(dir, 'effects/buff/10003'), { recursive: true }); // thư mục trống
      const art = { id: 1, effects: [effect(3, { buff: 30_000 })] };
      withRow(30_000, -20_001, () => {
        const b = duel({ hitEffect: -10_001, loadout: [skill([effect(3, { buff: 10_051, effectId: 18 }), effect(3, { buff: 10_002, effectId: 10_003 })])] }, {}, { arts: [art] });
        assert.deepEqual(new BattleEffects(dir).of(b).sort((x, y) => x - y), [-20_001, -10_001, -10, 18]);
      });
      assert.deepEqual(new BattleEffects(path.join(dir, 'không có')).of(duel()), []);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('rút phần trăm máu chỉ có tác dụng trong PvP', () => {
  const PVE = { drains: { red: false, blue: true } };
  const bleed = effect(3, { buff: 10_002, value: 0.1, rounds: 2, onEnemy: true });
  /** Máu bên xanh mất sau chừng ấy lượt, bên đỏ mở màn bằng kỹ năng. */
  const lost = (b, count = 6) => { b.queueSkill(0); for (let i = 0; i < count && b.result === null; i += 1) b.nextTurn(); return HP - b.blue.hp; };
  const calm = { attack: [0, 0, 0] };

  it('chảy máu của chiêu: đấu với người thì mất máu, đánh quái thì không, sát thương của chiêu vẫn đủ', () => {
    const red = { loadout: [skill([bleed, effect(3, { buff: 10_001, onEnemy: true })], { cooldown: 9 })] };
    const [pvp, pve] = [duel(red, calm), duel(red, calm, PVE)].map((b) => { const turn = cast(b); return { hit: dealt(turn), buffs: turn.end.filter((f) => f.kind === 'buffAdd').map((f) => f.buff.id), ticks: b.nextTurn().ticks }; });
    assert.deepEqual(pvp.buffs, [10_002, 10_001]);
    assert.deepEqual(pvp.ticks, [{ type: 'hp', value: -HP / 10 }]);
    assert.deepEqual([pve.buffs, pve.ticks, pve.hit], [[10_001], [], pvp.hit], 'choáng vẫn dính, chỉ bỏ chảy máu');
  });

  it('quái và boss vẫn rút được máu của người chơi', () => {
    const b = duel(calm, { ...calm, loadout: [skill([bleed], { cooldown: 9, power: 0.0001 })] }, PVE);
    for (let i = 0; i < 3; i += 1) b.nextTurn();
    assert.ok(b.red.hp <= HP * 0.9);
  });

  it('chiêu trừ thẳng phần trăm máu: đánh quái thì không giết ngay được, và không phí lượt vào chiêu chỉ có mỗi việc đó', () => {
    const kill = effect(1, { value: -1, onEnemy: true });
    assert.equal(lost(duel({ loadout: [skill([kill])] }, calm), 1), HP);
    assert.ok(lost(duel({ loadout: [skill([kill])] }, calm, PVE), 1) < HP / 100);

    const curse = { loadout: [skill([effect(1, { value: -0.3, onEnemy: true }), effect(1, { value: -0.15 })], { power: 0 })] };
    const pvp = duel(curse, calm);
    const pve = duel(curse, calm, PVE);
    for (const b of [pvp, pve]) cast(b);
    assert.deepEqual([pvp.blue.hp, pvp.red.hp], [HP * 0.7, HP * 0.85]);
    assert.ok(pve.blue.hp < HP, 'đánh thường thay cho chiêu');
    assert.equal(pve.red.hp, HP, 'không tự mất máu vô ích');
  });

  it('thiên phú và đồ đỏ rút máu cũng vậy', () => {
    const weak = { attack: [10, 0, 0], loadout: [skill([], { power: 0.0001 })] };
    const victim = { ...calm, chakra: 1000, loadout: [skill([], { cost: 60, power: 0.0001 })] };
    for (const traits of [{ auraHp: 0.03 }, { toxicSkin: 0.06 }, { skillBurn: 0.01, skillBurnChakra: 30 }, { venoms: [{ row: 9014, value: 0.05 }] }, { igniteChance: 1 }]) {
      const drained = (options) => lost(duel({ ...weak, ...self(traits) }, { ...victim, attack: [10, 0, 0] }, options));
      assert.ok(drained() >= HP * 0.01, JSON.stringify(traits));
      assert.ok(drained(PVE) < HP * 0.001, JSON.stringify(traits));
    }
  });

  it('mô tả của chiêu có rút máu được ghi thêm đúng một lần', () => {
    const { skill: draining } = skill([bleed]);
    const { skill: other } = skill([effect(1, { value: 0.5 }), effect(1, { value: -0.1 })]);
    const table = { skills: new Map([[1, draining], [2, other]]), buffs };
    markDrains(table);
    markDrains(table);
    assert.equal(draining.tips.split('trong PvP').length, 2);
    assert.equal(other.tips, '');
  });
});
