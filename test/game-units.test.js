import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { BLUE_WIN, Battle, DRAW, RED_WIN } from '../src/game/battle/battle.js';
import { FrameReader, encodeFrame } from '../src/game/codec.js';
import { parseWalkable } from '../src/game/data/maps.js';
import { parseGameData, splitTables } from '../src/game/data/tables.js';
import { expToNext, heroStats } from '../src/game/formulas.js';
import { TicketStore } from '../src/game/tickets.js';
import { COMPRESS_XML } from './fixtures.js';

const data = parseGameData(splitTables(COMPRESS_XML));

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
    assert.equal(data.heroes.size, 6);
    assert.deepEqual(data.heroes.get(1).skills, [100, 101]);
    assert.deepEqual(data.heroes.get(1).talents, [305, 2010]);
    assert.deepEqual(data.monsters.get(10).skills, [100], 'kỹ năng số 0 bị bỏ');
    const skill = data.skills.get(101);
    assert.equal(skill.tips, '<b>Mô tả</b>');
    assert.deepEqual([skill.cost, skill.power, skill.effects.length], [15, 1.5, 2]);
  });

  it('đọc ô đi được, bỏ ô có vật cản, báo lỗi khi file cụt', () => {
    const b = Buffer.from([2, 0, 0, 0, 5, 0, 6, 0, 0, 7, 0, 8, 0, 1]);
    assert.deepEqual([...parseWalkable(b)], ['5,6']);
    assert.throws(() => parseWalkable(b.subarray(0, 10)), /cụt/);
  });

  it('cấp càng cao càng mạnh và càng khó lên', () => {
    const hero = data.heroes.get(1);
    assert.ok(heroStats(hero, 10).hp > heroStats(hero, 1).hp);
    assert.ok(expToNext(10) > expToNext(1));
  });
});

describe('trận đấu', () => {
  const fight = (random = () => 0.5, blueChange = {}, redChange = {}) => {
    const hero = data.heroes.get(1);
    return new Battle({
      red: { ...hero, ...heroStats(hero, 1), battleId: 1, level: 1, ...redChange },
      blue: { ...data.monsters.get(10), battleId: 1000, ...blueChange },
      skills: data.skills,
      random,
    });
  };

  it('bên nhanh hơn đánh trước, rồi luân phiên', () => {
    const b = fight(undefined, { hp: 1e6 });
    assert.deepEqual([1, 2, 3].map(() => b.nextTurn().isRed), [true, false, true]);
    assert.equal(fight(undefined, { speed: 9999 }).nextTurn().isRed, false);
  });

  it('kỹ năng: tốn chakra, có hồi chiêu, không bấm chồng được', () => {
    const b = fight(undefined, { hp: 1e6 }, { hp: 1e6 });
    assert.equal(b.queueSkill(0).id, 100);
    const turn = b.nextTurn();
    assert.equal(turn.skill.id, 100);
    assert.equal(b.red.energy, 50 - 15 + 15);
    assert.equal(b.queueSkill(0), null, 'đang hồi chiêu');
    assert.equal(b.queueSkill(9), null, 'ô không tồn tại');
    for (let i = 0; i < 3; i += 1) b.nextTurn();
    assert.equal(b.queueSkill(0), null, 'mới qua một lượt của mình');
    for (let i = 0; i < 2; i += 1) b.nextTurn();
    assert.equal(b.queueSkill(0).id, 100, 'dùng lại được ở lượt thứ ba');
    b.red.energy = 0;
    assert.equal(b.queueSkill(1), null, 'thiếu chakra');
  });

  it('kỹ năng liên hoàn đánh nhiều nhịp, QTE tăng sát thương', () => {
    const total = (poweredUp) => {
      const b = fight(undefined, { hp: 1e6 });
      b.queueSkill(1, poweredUp);
      const { hits } = b.nextTurn();
      assert.equal(hits.length, 3);
      return hits.reduce((sum, h) => sum + h.damage, 0);
    };
    assert.ok(Math.abs(total(true) / total(false) - 2) < 0.02);
  });

  it('auto thì máy tự chọn kỹ năng', () => {
    const b = fight(undefined, { hp: 1e6 });
    assert.equal(b.nextTurn().skill, null);
    b.auto = true;
    b.nextTurn();
    assert.equal(b.nextTurn().skill.id, 101);
  });

  it('né, thắng, thua, hòa', () => {
    assert.deepEqual(fight(undefined, { dodge: 20_000 }).nextTurn().hits, [{ missed: true, damage: 0 }]);
    assert.equal(fight().finish(), RED_WIN);
    assert.equal(fight(undefined, { hp: 1e9, attack: [1e6, 0, 0] }).finish(), BLUE_WIN);
    assert.equal(fight(undefined, { hp: 1e9 }, { hp: 1e9 }).finish(), DRAW);
    const done = fight(undefined, { hp: 1 });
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
