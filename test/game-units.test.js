import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { BLUE_WIN, Battle, DRAW, RED_WIN } from '../src/game/battle/battle.js';
import { starsFor } from '../src/game/campaign.js';
import { BinaryWriter, FrameReader, INT_MAX, encodeFrame, hpUnit } from '../src/game/codec.js';
import { CHAPTERS, STAGES } from '../src/game/data/chapters.js';
import { QUESTS } from '../src/game/data/quests.js';
import { parseWalkable } from '../src/game/data/maps.js';
import { parseGameData, splitTables } from '../src/game/data/tables.js';
import { CHAKRA_PER_TURN, expToNext, monsterReward, ninjaStats, sparringStats, stageStats } from '../src/game/formulas.js';
import { REALM } from '../src/game/data/fun.js';
import { stageLoot } from '../src/game/loot.js';
import { clearReward, levelOf, planPace, questReward } from '../src/game/pace.js';
import { loadoutOf } from '../src/game/loadout.js';
import { traitsOf } from '../src/game/battle/traits.js';
import { TicketStore } from '../src/game/tickets.js';
import { stepId } from '../src/game/data/ladder.js';
import { COMPRESS_XML, MATE, MATE_NEXT, SCROLL } from './fixtures.js';

const data = parseGameData(splitTables(COMPRESS_XML));

describe('ghi gói tin', () => {
  it('đủ mọi kiểu, dài hơn vùng nhớ ban đầu vẫn đúng', () => {
    const long = 'Bạc'.repeat(500);
    const body = new BinaryWriter().int(-5).int(9e12).ushort(65_535).byte(-1).bool(true).float(1.5).str(long).list([1, 2], (w, n) => w.str(n)).end();
    const size = Buffer.byteLength(long);
    assert.deepEqual([body.readInt32LE(0), body.readInt32LE(4), body.readUInt16LE(8), body.readInt8(10), body.readInt8(11), body.readFloatLE(12), body.readInt32LE(16)], [-5, 2 ** 31 - 1, 65_535, -1, 1, 1.5, size]);
    assert.equal(body.toString('utf8', 20, 20 + size), long);
    assert.deepEqual([...body.subarray(20 + size)], [2, 0, 0, 0, 1, 0, 0, 0, 49, 1, 0, 0, 0, 50]);
  });
});

describe('gói tin', () => {
  const frame = (cmd, text) => {
    const b = Buffer.alloc(4 + Buffer.byteLength(text));
    b.writeInt16LE(cmd, 0);
    b.writeInt16LE(b.length, 2);
    b.write(text, 4);
    return b;
  };

  it('ghép đúng dù TCP cắt vụn hay dồn cục', () => {
    const bytes = Buffer.concat([frame(1, '{"a":1}'), frame(2, ''), frame(3, '{"tên":"Đệ"}')]);
    for (const size of [1, 3, 7, bytes.length]) {
      const reader = new FrameReader();
      const got = [];
      for (let i = 0; i < bytes.length; i += size) got.push(...reader.push(bytes.subarray(i, i + size)));
      assert.deepEqual(got.map((f) => [f.cmd, f.body.toString()]), [[1, '{"a":1}'], [2, ''], [3, '{"tên":"Đệ"}']]);
    }
  });

  it('từ chối độ dài vô lý thay vì lặp mãi', () => {
    for (const length of [0, 3, -1]) {
      const b = Buffer.alloc(4);
      b.writeInt16LE(length, 2);
      assert.throws(() => new FrameReader().push(b), /Độ dài/);
    }
  });

  it('số vượt 32 bit thì gửi số lớn nhất client đọc được, máu thì chia mười cho vừa', () => {
    const body = new BinaryWriter().ints(5e9, -5e9, 7.9).end();
    assert.deepEqual([0, 4, 8].map((at) => body.readInt32LE(at)), [INT_MAX, -INT_MAX, 7]);
    assert.deepEqual([1000, INT_MAX, INT_MAX + 1, 1e10, 3e10].map(hpUnit), [1, 1, 10, 10, 100]);
  });

  it('nén gói lớn, giữ nguyên gói nhỏ, từ chối gói vượt giới hạn', () => {
    const small = encodeFrame(4099, { success: true });
    assert.deepEqual([small.readInt16LE(0), small.readInt16LE(2), small[4]], [4099, small.length, 0]);
    const big = encodeFrame(1, { s: 'x'.repeat(5000) });
    assert.equal(big[4], 1);
    assert.equal(big.readInt16LE(2), big.length);
    assert.equal(JSON.parse(inflateSync(big.subarray(5))).s.length, 5000);
    const noise = Buffer.from(Array.from({ length: 40_000 }, () => Math.floor(Math.random() * 256)));
    assert.throws(() => encodeFrame(1, noise), /quá lớn/);
  });
});

describe('dữ liệu game', () => {
  it('đọc bảng XML có ghi chú xen giữa và ký tự thoát', () => {
    assert.deepEqual(data.ninjas.get(1).slots, [1000, 1010, 1020, 1030]);
    assert.deepEqual(data.ninjas.get(1).talents, [305, 2010]);
    assert.equal(data.monsters.get(10).hp, 3001, 'số lẻ được làm tròn');
    const skill = data.skills.get(1010);
    assert.equal(skill.tips, '<b>Mô tả</b>');
    assert.deepEqual([skill.cost, skill.power, skill.effects.map((e) => e.type)], [15, 1.5, [4, 5]]);
    assert.deepEqual([data.passives.get(900).kind, data.arts.get(200_001).effects[0].value], [2, 30]);
  });

  it('đọc điều kiện chiêu mộ và chuỗi thăng cấp', () => {
    const need = data.recruits.get(MATE_NEXT);
    assert.deepEqual([need.requires, need.owned[3], need.items], [[stepId(MATE, 3, 50)], 1, [{ id: SCROLL, count: 1 }]]);
    assert.deepEqual(need.costs, [{ type: 22, amount: 10 }, { type: 6, amount: 100 }]);
    assert.deepEqual([data.upgrades.get(MATE), data.upgrades.get(stepId(MATE, 3, 50))], [stepId(MATE, 3, 1), MATE_NEXT]);
    assert.throws(() => parseGameData(new Map([['config', 'x'], ['skill', 'x']])), /thiếu bảng zhaomu/);
  });

  it('đọc thiên phú từ câu mô tả', () => {
    const { self, team } = traitsOf([4001, 305, 999], data.talents);
    assert.deepEqual(self, { hpRate: 0.1, startChakra: 25 });
    assert.deepEqual(team, { hit: 2000, onSkill: [{ stat: 'block', per: 300, max: 500 }] });
    assert.deepEqual(traitsOf([2010], data.talents).self, { sealPassives: 5 }, 'thiên phú có luật riêng');
  });

  it('đọc ô đi được, bỏ ô có vật cản, báo lỗi khi file cụt', () => {
    const b = Buffer.from([2, 0, 0, 0, 5, 0, 6, 0, 0, 7, 0, 8, 0, 1]);
    assert.deepEqual([...parseWalkable(b)], ['5,6']);
    assert.throws(() => parseWalkable(b.subarray(0, 10)), /cụt/);
  });

  it('cấp càng cao càng mạnh và càng khó lên', () => {
    const hero = data.ninjas.get(1);
    assert.ok(ninjaStats(hero, 10).hp > ninjaStats(hero, 1).hp);
    assert.equal(ninjaStats(hero, 1, { hp: 100 }).hp, ninjaStats(hero, 1).hp + 100);
    const fights = (level) => expToNext(level) / monsterReward({ level }).exp;
    assert.ok(fights(5) < 25 && fights(60) > 120 && fights(110) > 250, 'càng lên cao càng cần nhiều trận cho một cấp');
    // Lượng ghi trong mô tả các món ăn kinh nghiệm của game: không món nào được quá một phần ba cấp.
    for (const [level, exp] of [[40, 2e6], [50, 3e6], [60, 8e6], [70, 1e7], [80, 3e7], [85, 4e7], [90, 8e7], [95, 9e7], [100, 1e8], [110, 2e8]]) assert.ok(exp < expToNext(level) / 3, `cấp ${level}`);
  });
});

describe('trận đấu', () => {
  const art = { withAction: (_, s) => s };
  const hero = data.ninjas.get(1);
  const red = (extra = {}) => ({ ...hero, ...ninjaStats(hero, 1), battleId: 1, level: 1, loadout: loadoutOf(hero, { data, art }), ...extra });
  const blue = (extra = {}) => {
    const m = data.monsters.get(10);
    return { ...m, battleId: 1000, loadout: loadoutOf(m, { data, art }), ...extra };
  };
  const fight = ({ random = () => 0.5, reds = [red()], blues = [blue()], ...rest } = {}) => new Battle({ red: reds, blue: blues, data, random, ...rest });
  const custom = (effects, skill = {}) => ({ loadout: [{ skill: { ...data.skills.get(1000), id: 5000, power: 1, cost: 0, effects, ...skill } }] });
  const buffEffect = (buff, extra) => ({ type: 3, buff, chance: 10_000, rounds: 1, value: 0, proc: 0, cap: 0, effectId: 0, onEnemy: false, ...extra });
  const useSkill = (b) => {
    assert.ok(b.queueSkill(0));
    return b.nextTurn();
  };
  const hits = (turn) => turn.action.suites.flat().filter((f) => f.kind === 'injured');
  const total = (turn) => hits(turn).reduce((sum, h) => sum + h.damage, 0);
  const TOUGH = { hp: 1e6 };

  it('huyết kế rút ngắn hồi chiêu thì báo cho client, và chỉ được vài lần mỗi trận', () => {
    const told = (cooldownCut) => {
      const battle = fight({ reds: [red({ hp: 1e9, traits: { self: { startChakra: 500, regenChakra: 100, ...(cooldownCut && { cooldownCut }) }, team: {} } })], blues: [blue({ hp: 1e9 })] });
      battle.auto = true;
      return Array.from({ length: 40 }, () => battle.nextTurn()).flatMap((turn) => turn.end).filter((e) => e.kind === 'clearCooldown').length;
    };
    assert.equal(told(null), 0);
    assert.equal(told({ chances: [0, 0, 1], left: 3 }), 3);
  });

  it('bên nhanh hơn đánh trước, rồi luân phiên', () => {
    const b = fight({ blues: [blue(TOUGH)] });
    assert.deepEqual([1, 2, 3].map(() => b.nextTurn().isRed), [true, false, true]);
    assert.equal(fight({ blues: [blue({ speed: 9999 })] }).nextTurn().isRed, false);
  });

  it('chakra không có mức tối đa: mang vào bao nhiêu thì có bấy nhiêu, và vẫn hồi thêm', () => {
    const b = fight({ reds: [red({ ...TOUGH, chakra: 1200 })], blues: [blue(TOUGH)] });
    assert.equal(b.red.energy, 1200);
    b.nextTurn();
    assert.equal(b.red.energy, 1200 + CHAKRA_PER_TURN);
    assert.equal(b.red.changeEnergy(5000), 5000);
    assert.equal(b.red.changeEnergy(-9999), -(1200 + CHAKRA_PER_TURN + 5000), 'không xuống dưới 0');
  });

  it('kỹ năng: tốn chakra, có hồi chiêu, không bấm chồng được', () => {
    const b = fight({ reds: [red(TOUGH)], blues: [blue(TOUGH)] });
    assert.equal(b.queueSkill(0).id, 1000);
    assert.equal(b.nextTurn().action.skill.id, 1000);
    assert.equal(b.red.energy, 50 - 15 + CHAKRA_PER_TURN);
    assert.equal(b.queueSkill(0), null, 'đang hồi chiêu');
    assert.equal(b.queueSkill(9), null, 'ô không tồn tại');
    for (let i = 0; i < 3; i += 1) b.nextTurn();
    assert.equal(b.queueSkill(0), null, 'mới qua một lượt của mình');
    for (let i = 0; i < 2; i += 1) b.nextTurn();
    assert.equal(b.queueSkill(0).id, 1000, 'dùng lại được ở lượt thứ ba');
    b.red.energy = 0;
    assert.equal(b.queueSkill(1), null, 'thiếu chakra');
  });

  it('kỹ năng liên hoàn đánh nhiều nhịp, QTE tăng sát thương', () => {
    const strike = (poweredUp) => {
      const b = fight({ blues: [blue(TOUGH)] });
      b.queueSkill(1, poweredUp);
      const turn = b.nextTurn();
      assert.deepEqual([hits(turn).length, turn.action.combo], [3, 3]);
      return total(turn);
    };
    assert.ok(Math.abs(strike(true) / strike(false) - 2) < 0.02);
  });

  it('số nhịp báo cho client luôn bằng số nhịp thật: báo sai thì trận đứng', () => {
    const flurry = custom([{ type: 5, value: 1, rounds: 3 }], { power: 1 });
    const b = fight({ reds: [red({ ...TOUGH, ...flurry })], blues: [blue({ hp: 1, dodge: 0 }), blue(TOUGH)] });
    const { action: killing, change } = useSkill(b);
    assert.deepEqual([killing.suites.length, killing.combo, change.blueDead], [1, 0, true], 'gục ở nhịp đầu thì chỉ còn một nhịp');
    const twice = fight({ reds: [red({ ...TOUGH, traits: { self: { doubleStrike: 1 }, team: {} } })], blues: [blue(TOUGH)] });
    const { action } = twice.nextTurn();
    assert.deepEqual([action.suites.length, action.combo], [2, 2], 'thiên phú đánh hai lần là hai nhịp');
  });

  it('auto: máy tự chọn kỹ năng, máu thấp thì hồi máu', () => {
    const b = fight({ reds: [red(TOUGH)], blues: [blue({ ...TOUGH, attack: [0, 0, 0] })] });
    assert.equal(b.nextTurn().action.skill, null);
    b.auto = true;
    b.nextTurn();
    assert.equal(b.nextTurn().action.skill.id, 1020);
    b.red.hp = 1000;
    b.nextTurn();
    const turn = b.nextTurn();
    assert.deepEqual([turn.action.skill.id, turn.action.suites.length], [1030, 0], 'kỹ năng hồi máu không đánh đối thủ');
    assert.equal(b.red.hp, 1000 + 500_000);
  });

  it('choáng làm mất lượt, kháng khống chế làm giảm tỉ lệ', () => {
    const stun = custom([buffEffect(10_001, { onEnemy: true })]);
    const b = fight({ reds: [red(stun)], blues: [blue(TOUGH)] });
    useSkill(b);
    assert.equal(b.nextTurn().action, null);
    b.nextTurn();
    assert.ok(b.nextTurn().action, 'hết choáng sau một lượt');
    const resisted = fight({ reds: [red(stun)], blues: [blue(TOUGH)] });
    resisted.blue.addBuff(data.buffs.get(101), { value: 1, rounds: 0 });
    useSkill(resisted);
    assert.ok(resisted.nextTurn().action);
  });

  it('linh thú cho kháng mất máu: đủ 100% thì không dính chảy máu', () => {
    const bleed = custom([buffEffect(10_002, { onEnemy: true, rounds: 2, value: 0.5, cap: 300 })]);
    const [plain, warded] = [{}, { traits: { self: { resistBleed: 1 }, team: {} } }].map((extra) => {
      const b = fight({ reds: [red({ ...TOUGH, ...bleed })], blues: [blue({ ...TOUGH, ...extra })] });
      useSkill(b);
      return b.nextTurn().ticks.length;
    });
    assert.deepEqual([plain, warded], [1, 0]);
  });

  it('chảy máu và hồi máu theo lượt, có giới hạn, tự hết hạn', () => {
    const b = fight({ reds: [red({ ...TOUGH, ...custom([buffEffect(10_002, { onEnemy: true, rounds: 2, value: 0.5, cap: 300 }), buffEffect(34, { value: 0.1, rounds: 1 })]) })], blues: [blue(TOUGH)] });
    b.red.hp = 1000;
    useSkill(b);
    assert.deepEqual(b.nextTurn().ticks, [{ type: 'hp', value: -300 }]);
    assert.deepEqual(b.nextTurn().ticks, [{ type: 'hp', value: 100_000 }]);
    assert.equal(b.nextTurn().ticks.length, 1);
    assert.ok(b.nextTurn().end.some((f) => f.kind === 'buffRemove' && f.id === 10_002));
    assert.equal(b.nextTurn().ticks.length, 0);
  });

  it('câm lặng: không dùng được kỹ năng, không hồi chakra', () => {
    const b = fight({ reds: [red(TOUGH)], blues: [blue({ ...TOUGH, speed: 9999, ...custom([buffEffect(10_051, { onEnemy: true })], { cost: 0 }) })] });
    b.nextTurn();
    b.queueSkill(0);
    b.red.addBuff(data.buffs.get(10_051), { value: 0, rounds: 1 });
    const { energy } = b.red;
    assert.equal(b.nextTurn().action.skill, null);
    assert.equal(b.red.energy, energy);
  });

  it('buff chỉ số: từ 1 trở xuống là phần trăm, trên 1 là cộng thẳng; buff cộng dồn thì tích lũy', () => {
    const { red: f } = fight();
    const { hit } = f.base;
    f.addBuff(data.buffs.get(20), { value: 500, rounds: 1 });
    f.addBuff(data.buffs.get(20), { value: 700, rounds: 1 });
    assert.equal(f.stat('crit'), 700, 'cùng loại thì thay thế');
    f.addBuff(data.buffs.get(100_028), { value: 0.1, rounds: 0 });
    f.addBuff(data.buffs.get(100_028), { value: 0.1, rounds: 0 });
    assert.equal(Math.round(f.stat('hit')), Math.round(hit * 1.2));
  });

  it('giảm, tăng và phản sát thương; hút máu', () => {
    const plain = total(fight({ blues: [blue(TOUGH)] }).nextTurn());
    const against = (id, value) => {
      const b = fight({ blues: [blue(TOUGH)] });
      b.blue.addBuff(data.buffs.get(id), { value, rounds: 5, cap: 0 });
      return [total(b.nextTurn()), b];
    };
    assert.ok(Math.abs(against(10_053, 0.5)[0] / plain - 0.5) < 0.01);
    assert.ok(Math.abs(against(10_055, 0.5)[0] / plain - 1.5) < 0.01);
    const [dealt, b] = against(80, 0.5);
    assert.equal(b.red.maxHp - b.red.hp, Math.round(dealt / 2));
    const drain = fight({ reds: [red(custom([{ type: 6, value: 0.5, cap: 100, chance: 10_000 }]))], blues: [blue(TOUGH)] });
    drain.red.hp = 1000;
    useSkill(drain);
    assert.equal(drain.red.hp, 1100);
  });

  it('bị động đỡ trọn một đòn, trừ đòn liên hoàn và khi bị phong ấn', () => {
    const guarded = (reds, skill) => {
      const b = fight({ reds, blues: [blue({ ...TOUGH, loadout: [{ passive: data.passives.get(900) }] })] });
      if (skill !== undefined) b.queueSkill(skill);
      return b.nextTurn().action.suites.flat().map((f) => f.kind);
    };
    assert.deepEqual(guarded([red()]), ['passive']);
    assert.deepEqual(guarded([red()], 1), ['injured', 'injured', 'injured']);
    assert.deepEqual(guarded([red({ traits: { self: { sealPassives: 5 }, team: {} } })]), ['injured']);
  });

  it('hồi sinh bằng buff, chỉ một lần', () => {
    const b = fight({ blues: [blue({ hp: 10 })] });
    b.blue.addBuff(data.buffs.get(30_001), { value: 0.5, rounds: 5, chance: 10_000 });
    assert.ok(b.nextTurn().end.some((f) => f.kind === 'revive' && f.value === 5));
    b.nextTurn();
    b.nextTurn();
    assert.equal(b.result, RED_WIN);
  });

  it('thiên phú tích lũy cho cả đội mỗi lần dùng kỹ năng, có mức tối đa', () => {
    const traits = traitsOf([305], data.talents);
    const b = fight({ reds: [red({ ...TOUGH, traits, ...custom([], { cooldown: 0 }) }), red({ battleId: 2 })], blues: [blue(TOUGH)] });
    for (let i = 0; i < 3; i += 1) {
      useSkill(b);
      b.nextTurn();
    }
    assert.deepEqual(b.teams.red.map((f) => f.stat('block')), [500, 500]);
  });

  it('đấu theo đội: gục thì người kế tiếp vào, người thắng giữ nguyên máu', () => {
    const b = fight({ reds: [red({ hp: 1 }), red({ battleId: 2 })], blues: [blue({ speed: 9999 })] });
    const turn = b.nextTurn();
    assert.deepEqual([turn.change, turn.red.hp, b.red.id, b.result], [{ redDead: true, blueDead: false }, 0, 2, null]);
    const { hp } = b.blue;
    b.auto = true;
    b.nextTurn();
    b.nextTurn();
    assert.ok(b.blue.hp < hp);
    assert.equal(b.finish(), RED_WIN);
  });

  it('cấm thuật: dùng được cả khi chưa tới lượt, có hồi chiêu', () => {
    const b = fight({ reds: [red(TOUGH)], blues: [blue(TOUGH)], arts: [data.arts.get(200_001)] });
    assert.equal(b.queueArt(0).id, 200_001);
    assert.equal(b.queueArt(0), null, 'đã xếp hàng');
    const turn = b.nextTurn();
    assert.ok(turn.art.feedback.length > 0);
    assert.equal(b.red.energy, 50 + 30 + CHAKRA_PER_TURN);
    assert.equal(b.queueArt(0), null, 'đang hồi chiêu');
    assert.equal(b.queueArt(5), null);
  });

  it('né, thắng, thua, hòa', () => {
    const missed = fight({ blues: [blue({ dodge: 20_000 })] }).nextTurn();
    assert.deepEqual(missed.action.suites, [[{ red: false, kind: 'avoid' }]]);
    assert.equal(fight().finish(), RED_WIN);
    assert.equal(fight({ blues: [blue({ hp: 1e9, attack: [1e6, 0, 0] })] }).finish(), BLUE_WIN);
    assert.equal(fight({ reds: [red({ hp: 1e9 })], blues: [blue({ hp: 1e9 })] }).finish(), DRAW);
    const done = fight({ blues: [blue({ hp: 1 })] });
    done.nextTurn();
    assert.equal(done.blue.hp, 0);
    assert.throws(() => done.nextTurn(), /kết thúc/);
  });
});

describe('vé vào game', () => {
  it('dùng một lần và có hạn', () => {
    let now = 0;
    const store = new TicketStore(() => now);
    const [a, b] = [store.issue('u1'), store.issue('u1')];
    assert.equal(store.redeem(a), 'u1');
    assert.equal(store.redeem(a), null);
    now = 5 * 60_000;
    assert.equal(store.redeem(b), null);
    assert.equal(store.redeem('bịa'), null);
  });
});

describe('các chương', () => {
  it('18 chương, 223 ải, mã ải không trùng, mỗi chương kết thúc bằng một Thủ Lĩnh', () => {
    assert.deepEqual([CHAPTERS.length, STAGES.size], [18, 223]);
    assert.equal(CHAPTERS.reduce((n, c) => n + c.stages.length, 0), STAGES.size);
    for (const c of CHAPTERS) assert.deepEqual(c.stages.map((s) => Boolean(s.boss)), c.stages.map((_, i) => i === c.stages.length - 1), c.title);
  });

  it('chấm sao: ít hiệp và mất ít máu thì nhiều sao', () => {
    assert.equal(starsFor({ fights: 1, turns: 10, lost: 0.1 }), 5);
    assert.equal(starsFor({ fights: 1, turns: 40, lost: 0.1 }), 4);
    assert.equal(starsFor({ fights: 2, turns: 40, lost: 1 }), 4, 'tính trung bình mỗi trận');
    assert.equal(starsFor({ fights: 1, turns: 300, lost: 0.95 }), 1);
  });

  it('tới cấp 40 thì chỉ đi theo cốt truyện là vừa cấp; sau đó thiếu dần nhưng không bị bỏ quá xa', () => {
    // Quái mạnh dần đều từ cấp 1 tới 117 như trong bảng gốc.
    const order = [...STAGES.keys()];
    const foesOf = (q) => [{ level: 1 + Math.round((order.indexOf(q.objective?.stage ?? q.id ?? 0) / (order.length - 1)) * 116) }].map((f) => ({ level: Math.max(1, f.level) }));
    const plan = planPace(foesOf);
    let [level, exp, next] = [1, 0, 0];
    const gain = (amount) => {
      for (exp += amount; level < 120 && exp >= expToNext(level); level += 1) exp -= expToNext(level);
    };
    const pass = (foes, boss) => {
      foes.forEach((f) => gain(monsterReward(f).exp));
      gain(clearReward(levelOf(foes), { first: true, boss }).exp);
    };
    for (const quest of QUESTS.filter((q) => q.main)) {
      const { stage } = quest.objective;
      if (stage) {
        for (; order[next] !== stage; next += 1) pass(foesOf({ id: order[next] }));
        const foes = foesOf(quest);
        const goal = levelOf(foes);
        assert.ok(goal <= 40 ? Math.abs(level - goal) <= 3 : level <= goal + 3 && level >= goal * 0.68, `${quest.name}: ải cấp ${goal}, người chơi cấp ${level}`);
        pass(foes, STAGES.get(stage).boss);
        next += 1;
      }
      gain(questReward(quest, plan).exp);
    }
    assert.ok(level >= 80 && level <= 100, `xong truyện thì ở cấp ${level}, phần còn lại phải tự kiếm`);
  });

  it('quái trong ải không mạnh hơn mức dự kiến, và yếu theo đội yếu', () => {
    const monster = data.monsters.get(10);
    const weak = stageStats(monster, { level: 40 }, 1);
    const strong = stageStats(monster, { level: 40 }, 50);
    assert.ok(weak.hp > sparringStats(monster, 40, 1).hp, 'trong ải phải một mình đấu với cả đội');
    assert.ok(strong.hp > weak.hp && strong.hp < weak.hp * 3);
    assert.ok(stageStats(monster, { level: 40, boss: true }, 1).hp > weak.hp * 1.2);
  });

  it('rương: lần đầu có đủ món riêng của ải, Thủ Lĩnh luôn cho rương quà', () => {
    const drops = [data.items.get(1)];
    const game = { data, settings: { get: (key) => ({ realm: REALM })[key] } };
    const loot = (options, random) => stageLoot({ foes: [{ level: 5 }], drops, ...options }, game, () => random).map((l) => l.item.id);
    assert.deepEqual(loot({ first: true }, 0.999), [1]);
    assert.deepEqual(loot({ first: false }, 0.999), []);
    assert.ok(loot({ first: false, boss: true }, 0.99).some((id) => [250040, 250041].includes(id)));
  });
});
