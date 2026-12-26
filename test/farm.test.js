import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { C2S, S2C } from '../src/game/commands.js';
import { Farm } from '../src/game/farm.js';
import { FRUIT } from '../src/game/pets.js';
import * as featureModel from '../src/models/feature.model.js';
import { readSystemMessage } from './game-client.js';
import { newPlayer, saved, server, wait } from './game-player.js';

const HOUR = 3_600_000;
/** Nông trại với đồng hồ giả. random: 0.5 thì luôn ra bệnh "sâu" và không trúng rương. */
function farm({ gold = 0, random = 0.5 } = {}) {
  const clock = { now: 1_000_000 };
  const states = new Map();
  const sent = [];
  const rewards = [];
  const team = { gold, inventory: { count: () => 0 }, pay({ gold: price }) { if (this.gold < price) return false; this.gold -= price; return true; } };
  const session = {
    game: server.game, character: { level: 60, name: 'A', silver: 0, gold: 0, gift: 0 }, team, sent, look: 500, notify() {}, send: (m) => sent.push(m), reward: (reward, items = []) => rewards.push({ reward, items }),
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

describe('nông trại bạn bè', () => {
  const act = async (c, cmd, data) => {
    c.send(cmd, data);
    c.send(C2S.SKILL_INFO);
    await c.expect(S2C.SKILL_INFO);
  };
  const last = (c, cmd) => JSON.parse(c.history.findLast((m) => m.cmd === cmd).body.toString('utf8'));
  const visit = async (c, name) => {
    await act(c, C2S.FARM, { queryname: name });
    return last(c, S2C.FARM).farminfo;
  };
  const sessionOf = (name) => server.game.players().find((s) => s.character.name === name);
  const farmState = (name) => featureModel.list(saved(name).id).get('farm');

  it('người thật: hái trộm khi hết giờ bảo vệ, mỗi ô một lần, chủ ruộng thấy trong nhật ký', async () => {
    const owner = await newPlayer('sasuke');
    const thief = await newPlayer('naruto');
    await act(thief, C2S.FARM, { queryname: 'sasuke' });
    assert.ok(!thief.history.some((m) => m.cmd === S2C.FARM), 'chưa là bạn thì không vào được');
    await act(thief, C2S.FRIEND_ADD, { name: 'sasuke' });
    const { state } = sessionOf('sasuke').farm;
    const ripe = (ago) => ({ state: 2, seed: 1, ripeAt: Date.now() - ago, nurse: 0, stolen: 0, thieves: [] });
    state.fields = [ripe(HOUR), ripe(1000), { state: 3, seed: 1 }];
    await act(thief, C2S.FARM, { queryname: 'naruto' });
    assert.deepEqual(last(thief, S2C.FARM_FRIENDS).friends.map((f) => [f.name, f.farmstate, f.farmlevel]), [['sasuke', 2, 1]]);
    const seen = await visit(thief, 'sasuke');
    assert.deepEqual([seen.isself, seen.fields.map((f) => f.iscanpick), seen.fields[1].protectlefttime > 500], [false, [true, false, false], true]);
    const silver = saved('naruto').silver;
    for (const pos of [0, 0, 1, 8]) await act(thief, C2S.FARM_ACT, { dotype: 6, targetname: 'sasuke', pos });
    assert.equal(saved('naruto').silver - silver, seen.fields[0].sellmoney);
    assert.deepEqual(thief.history.filter((m) => m.cmd === S2C.SYSTEM_MESSAGE).map((m) => readSystemMessage(m.body).index), [16_009, 16_008], 'hái rồi; đang được bảo vệ');
    assert.deepEqual([last(thief, S2C.FARM_FIELD).fieldinfo.leftfruitnum, last(owner, S2C.FARM_FIELD).fieldinfo.leftfruitnum, last(owner, S2C.FARM_FIELD).fieldinfo.maxfruitnum], [9, 9, 10]);
    assert.deepEqual([last(thief, S2C.FARM_STATUS).farmpt, last(thief, S2C.FARM_STATUS).farmexp], [95, 3]);
    await act(owner, C2S.FARM_LOGS, { queryname: 'sasuke' });
    assert.deepEqual(last(owner, S2C.FARM_LOGS).logs.map((l) => [l.type, l.isself, l.targetname, l.extranum]), [[6, false, 'naruto', 1]]);
    const before = saved('sasuke').silver;
    await act(owner, C2S.FARM_ACT, { dotype: 6, targetname: 'sasuke', pos: 0 });
    assert.equal(saved('sasuke').silver - before, seen.fields[0].sellmoney * 9, 'chủ ruộng chỉ còn chín phần mười');
    await act(thief, C2S.FARM_ACT, { dotype: 7, targetname: 'sasuke', pos: 2 });
    assert.equal(state.fields[2].state, 0);
    assert.equal(last(thief, S2C.FARM_FRIEND).friendinfo.farmstate, 3, 'ô đầu vừa hái xong, còn chờ xới');
  });

  it('bạn không ở trong game vẫn chăm giúp được', async () => {
    const owner = await newPlayer('sasuke');
    const guest = await newPlayer('naruto');
    await act(guest, C2S.FRIEND_ADD, { name: 'sasuke' });
    await act(owner, C2S.FARM_ACT, { dotype: 2, targetname: 'sasuke', pos: 0 });
    await owner.close();
    while (sessionOf('sasuke')) await wait(10);
    const farm = farmState('sasuke');
    farm.fields[0].nurse = 4;
    featureModel.save(saved('sasuke').id, 'farm', farm);
    assert.equal((await visit(guest, 'sasuke')).fields[0].nursestate, 2);
    await act(guest, C2S.FARM_ACT, { dotype: 3, targetname: 'sasuke', pos: 0 }); // đang có sâu chứ không khô hạn
    await act(guest, C2S.FARM_ACT, { dotype: 4, targetname: 'sasuke', pos: 0 });
    assert.deepEqual([farmState('sasuke').fields[0].nurse, farmState('naruto').energy], [0, 95]);
    assert.ok(farmState('sasuke').fields[0].ripeAt < farm.fields[0].ripeAt);
  });

  it('ruộng của bot tự quay vòng, hái trộm một ô rồi thì phải đợi vòng sau', () => {
    const { f, clock, rewards } = farm();
    const bot = server.game.arenaBots.get(500);
    f.session.friends = { has: (name) => name === bot.name, names: [bot.name], person: () => ({ appr: 1, sex: 0, level: bot.level }) };
    const states = new Set();
    let picked = 0;
    for (let i = 0; i < 48; i += 1, clock.now += HOUR / 4) {
      f.open({ queryname: bot.name });
      const { fields } = f.session.sent.findLast(([cmd]) => cmd === S2C.FARM)[1].farminfo;
      for (const field of fields) states.add(field.fruitstate);
      if (!fields[0].iscanpick) continue;
      f.act({ dotype: 6, targetname: bot.name, pos: 0 });
      f.act({ dotype: 6, targetname: bot.name, pos: 0 });
      picked += 1;
    }
    assert.deepEqual([...states].sort(), [1, 2, 3]);
    assert.ok(picked >= 1 && picked <= 3, `${picked} lượt trong 12 giờ`);
    assert.equal(rewards.length, picked);
  });
});
