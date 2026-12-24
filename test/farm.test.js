import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { C2S, S2C } from '../src/game/commands.js';
import { Farm } from '../src/game/farm.js';
import { FRUIT } from '../src/game/pets.js';
import { newPlayer, server } from './game-player.js';

const HOUR = 3_600_000;
/** Nông trại với đồng hồ giả. random: 0.5 thì luôn ra bệnh "sâu" và không trúng rương. */
function farm({ gold = 0, random = 0.5 } = {}) {
  const clock = { now: 1_000_000 };
  const states = new Map();
  const sent = [];
  const rewards = [];
  const team = { gold, inventory: { count: () => 0 }, pay({ gold: price }) { if (this.gold < price) return false; this.gold -= price; return true; } };
  const session = {
    game: server.game, character: { level: 60, name: 'A', silver: 0, gold: 0, gift: 0 }, team, look: 500, notify() {}, send: (m) => sent.push(m), reward: (reward, items = []) => rewards.push({ reward, items }),
    features: { get: (key, fallback) => states.get(key) ?? fallback, set: (key, value) => states.set(key, value) },
  };
  const f = new Farm(session, { now: () => clock.now, random: () => random });
  return { f, clock, sent, rewards, team, field: (pos) => f.state.fields[pos] };
}

describe('nông trại', () => {
  it('mở bảng: ba ô đất trống, cây kinh nghiệm', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.FARM, { queryname: 'naruto' });
    const { farminfo } = await c.json(S2C.FARM);
    assert.deepEqual([farminfo.fields.length, farminfo.fields[0].fruitstate, farminfo.farmpt, farminfo.openfiledlevel], [3, 0, 100, 2]);
    assert.deepEqual((await c.json(S2C.FARM_FRIENDS)).friends, []);
    assert.ok((await c.json(S2C.FARM_TREE)).lefttime > 86_000);
    c.send(C2S.FARM_ACT, { dotype: 2, targetname: 'naruto', pos: 0 });
    assert.equal((await c.json(S2C.FARM_FIELD)).fieldinfo.fruitstate, 1);
  });

  it('trồng, chăm, thu hoạch rồi xới đất', () => {
    const { f, clock, rewards, field } = farm();
    f.act({ dotype: 6, pos: 0 }); // chưa có gì để hái
    f.act({ dotype: 2, pos: 0 });
    f.act({ dotype: 4, pos: 0 }); // chưa có sâu
    assert.equal(f.state.energy, 100);
    clock.now += HOUR;
    f.act({ dotype: 3, pos: 0 }); // có sâu chứ không khô hạn
    f.act({ dotype: 4, pos: 0 });
    assert.deepEqual([f.state.energy, field(0).nurse], [95, 0]);
    clock.now += 4 * HOUR;
    f.act({ dotype: 6, pos: 0 });
    f.act({ dotype: 6, pos: 0 });
    assert.equal(rewards.length, 1);
    assert.ok(rewards[0].reward.silver > 0 && rewards[0].items[0].item.id === FRUIT);
    f.act({ dotype: 2, pos: 0 }); // phải xới trước
    assert.equal(field(0).state, 3);
    f.act({ dotype: 7, pos: 0 });
    assert.equal(field(0).state, 0);
  });

  it('khai phá đất theo cấp nông trại, sớm hơn thì tốn tiền', () => {
    const { f, team } = farm({ gold: 150 });
    f.act({ dotype: 1, pos: 5 }); // phải mở lần lượt
    f.act({ dotype: 1, pos: 3 });
    assert.deepEqual([f.state.fields.length, team.gold], [4, 0]);
    f.act({ dotype: 1, pos: 4 });
    assert.equal(f.state.fields.length, 4);
    f.state.level = 4;
    f.act({ dotype: 1, pos: 4 });
    assert.equal(f.state.fields.length, 5);
  });

  it('thúc cây chín bằng thể lực, hết thể lực thì mua thêm', () => {
    const { f, team, field } = farm({ gold: 20 });
    for (const pos of [0, 1, 2]) f.act({ dotype: 2, pos });
    for (const pos of [0, 1, 2]) f.hurry({ hour: 4, pos });
    assert.deepEqual([0, 1, 2].map((pos) => field(pos).state), [2, 2, 2]);
    assert.deepEqual([f.state.energy, team.gold], [20, 0]);
  });

  it('cây kinh nghiệm tích tối đa 24 giờ', () => {
    const { f, clock, rewards, team } = farm({ gold: 10 });
    f.pickTree();
    assert.equal(rewards.length, 0);
    clock.now += 2 * HOUR;
    f.pickTree();
    const perHour = rewards[0].reward.exp / 2;
    clock.now += 100 * HOUR;
    f.pickTree();
    assert.equal(rewards[1].reward.exp, perHour * 24);
    f.hurryTree({ quickhour: 2 });
    f.hurryTree({ quickhour: 1 }); // hết tiền
    f.pickTree();
    assert.deepEqual([rewards[2].reward.exp, team.gold], [perHour * 2, 0]);
  });

  it('xới đất có khi trúng rương, mỗi rương mở một lần', () => {
    const { f, clock, rewards, sent } = farm({ random: 0 });
    f.act({ dotype: 2, pos: 0 });
    clock.now += 5 * HOUR;
    f.act({ dotype: 6, pos: 0 });
    f.act({ dotype: 7, pos: 0 });
    assert.ok(sent.some(([cmd]) => cmd === S2C.FARM_CHEST));
    f.openChest({ isget: true });
    f.openChest({ isget: true });
    assert.equal(rewards.length, 2);
  });
});
