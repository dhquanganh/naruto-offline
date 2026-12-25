import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inflateSync } from 'node:zlib';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { isNewStep, stepId } from '../src/game/data/ladder.js';
import { TABLES_FILE, fieldsOf, recordsOf, splitTables } from '../src/game/data/tables.js';
import { ELITE_MATE, MATE, MATE_NEXT, MATE_PLUS, SCROLL, VETERAN } from './fixtures.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const plain = (name) => name.replace(/<[^>]*>/g, '');
const mainRate = (n) => Math.max(...Object.values(n.rates));
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const mates = () => sql('SELECT ninja_id FROM character_ninjas ORDER BY ninja_id').all().map((r) => r.ninja_id);
const player = (ids, columns = {}) => newPlayer('naruto').then((c) => reloadWith(c, 'naruto', (id) => {
  for (const [name, value] of Object.entries({ level: 120, cards: 900_000, fame: 900_000_000, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
  for (const ninja of ids) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, ninja);
  sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, 999)').run(id, SCROLL);
}));
const session = () => server.game.sessionOf(saved('naruto').owner_id);
const done = async (c) => {
  c.send(C2S.SKILL_INFO);
  await c.expect(S2C.SKILL_INFO);
};

describe('thang thăng cấp', () => {
  it('ai cũng đi từ hạng của mình tới SSS+50, mỗi hạng 50 bậc, bậc sau luôn mạnh hơn', () => {
    const { data: { ninjas, recruits }, recruitable } = server.game;
    assert.equal(recruitable.list.length, 3);
    for (const root of recruitable.list) {
      const steps = recruitable.stepsFrom(root);
      assert.equal(steps.length, (8 - ninjas.get(root).rank + 1) * 51);
      assert.match(plain(ninjas.get(steps.at(-1)).name), /\(SSS\+50\)$/);
      steps.forEach((id, i) => {
        const [now, before, need] = [ninjas.get(id), ninjas.get(steps[i - 1]), recruits.get(id)];
        assert.deepEqual([recruitable.familyOf(id), recruitable.stepOf(id)], [root, i]);
        if (!i) return;
        assert.ok(mainRate(now) > mainRate(before) || now.hp > before.hp, now.name);
        assert.ok(mainRate(now) >= mainRate(before) && now.hp >= before.hp && now.rank >= before.rank, now.name);
        assert.deepEqual(need.requires, [steps[i - 1]]);
        if (isNewStep(id)) assert.ok(need.level <= 120 && need.items[0].count > 0 && need.costs.every((c) => c.amount > 0), now.name);
      });
    }
    const [one, last] = [recruits.get(MATE_PLUS), recruits.get(stepId(MATE, 8, 50))];
    assert.deepEqual([one.items, one.costs], [[{ id: SCROLL, count: 1 }], [{ type: 22, amount: 5 }, { type: 6, amount: 400 }]]);
    assert.deepEqual([last.level, last.items, last.owned[6]], [120, [{ id: 250_506, count: 35 }, { id: 250_702, count: 3500 }], 3]);
  });

  it('bậc có sẵn giữ nguyên mã; tả cho người khác thì dùng bậc có sẵn gần nhất', () => {
    const { recruitable, data: { ninjas } } = server.game;
    assert.equal(recruitable.stepsFrom(MATE)[51], MATE_NEXT);
    assert.ok(ninjas.get(MATE_NEXT).hp >= 20_000, 'không yếu hơn bảng gốc');
    assert.deepEqual([MATE, MATE_PLUS, MATE_NEXT, stepId(MATE, 4, 7), stepId(MATE, 8, 50)].map(recruitable.publicId), [MATE, MATE, MATE_NEXT, MATE_NEXT, MATE_NEXT]);
    assert.ok(recruitable.covers(stepId(MATE, 4, 1), MATE_NEXT) && !recruitable.covers(stepId(MATE, 3, 50), MATE_NEXT));
  });

  it('nâng qua hạng: C+50 lên B', async () => {
    const c = await player([stepId(MATE, 3, 50)]);
    c.send(C2S.UPGRADE_NINJA, { fightid: stepId(MATE, 3, 50) });
    c.send(C2S.UPGRADE_NINJA, { fightid: MATE_NEXT });
    await done(c);
    assert.deepEqual(mates(), [stepId(MATE, 4, 1)]);
  });
});

describe('bảng dữ liệu riêng của từng người', () => {
  /** Đọc file như client: địa chỉ lấy theo mã tài khoản. */
  const fileOf = async (userId, file = TABLES_FILE) => fetch(`${server.app.url}/cdn_rus/u-${userId}/Resource/${file}`);
  const read = async (res) => {
    const tables = splitTables(inflateSync(Buffer.from(await res.arrayBuffer())).toString('utf8'));
    const rows = (table, tag, key) => new Map(recordsOf(tables.get(table), tag).map((body) => fieldsOf(body)).map((f) => [Number(f[key]), f]));
    return { tables, ninjas: rows('config', '主角-忍术', '武将编号'), conditions: rows('zhaomu', 'zhaomu', 'index'), ladders: rows('zhaomu', 'levelup', 'fighterid') };
  };

  it('có mọi bậc từ chỗ đang đứng trở đi, tên và chỉ số giống server', async () => {
    const now = stepId(MATE, 3, 10);
    await player([now]);
    const res = await fileOf(saved('naruto').owner_id);
    assert.deepEqual([res.status, res.headers.get('cache-control')], [200, 'no-store']);
    const { tables, ninjas, conditions, ladders } = await read(res);
    for (const name of ['item', 'skill', 'npcsell']) assert.ok(tables.has(name), name);
    const next = server.game.data.ninjas.get(stepId(MATE, 3, 11));
    const row = ninjas.get(next.id);
    assert.deepEqual([row.名字, Number(row.生命), Number(row.等级), Number(row.外形)], [next.name, next.hp, 3, 500]);
    assert.match(plain(row.武将介绍), /^Có thể nâng cấp đến: SSS\+50/);
    assert.deepEqual([conditions.get(next.id).require1, conditions.get(next.id).love1], [String(now), `${SCROLL}|${server.game.data.recruits.get(next.id).items[0].count}`]);
    assert.ok(!ninjas.has(stepId(MATE, 3, 9)) && ninjas.has(MATE), 'bậc đã qua thì bỏ, bậc của bảng gốc thì giữ');
    assert.equal(conditions.get(now).require1, '0', 'không trỏ tới bậc mà client không biết');
    for (const f of conditions.values()) for (const id of [f.require1, f.require2].map(Number).filter(Boolean)) assert.ok(ninjas.has(id), id);
    const chain = Object.entries(ladders.get(MATE)).filter(([key]) => key.startsWith('level')).map(([, id]) => Number(id));
    assert.deepEqual([chain[0], chain.at(-1), chain.includes(MATE_NEXT)], [now, stepId(MATE, 8, 50), true]);
    assert.ok([ELITE_MATE, VETERAN].every((id) => conditions.has(id)), 'người chưa có vẫn chiêu mộ được');
  });

  it('file khác lấy ở thư mục chung; tài khoản lạ thì nhận bảng gốc', async () => {
    await player([]);
    const id = saved('naruto').owner_id;
    assert.deepEqual([(await fileOf(id, 'khong/co.swf')).status, (await fileOf('ai-do', 'map/1/1.swf')).status], [404, (await fetch(`${server.app.url}/cdn_rus/Resource/map/1/1.swf`)).status]);
    assert.ok(!(await read(await fileOf('ai-do'))).ninjas.has(MATE_PLUS));
  });

  it('càng đông đồng đội thì mỗi người nạp sẵn càng ít bậc, nhưng luôn có bậc kế tiếp', () => {
    const { dictionary, recruitable } = server.game;
    const real = recruitable.list;
    const crowd = Array.from({ length: 1000 }, () => MATE);
    recruitable.list = [MATE];
    try {
      assert.deepEqual([...dictionary.stepsFor(crowd)], [MATE, MATE_PLUS]);
      assert.equal(dictionary.stepsFor([MATE]).size, 306);
    } finally {
      recruitable.list = real;
    }
  });

  it('đi hết số bậc đã nạp thì game tải lại; còn bậc thì không', async () => {
    const c = await player([MATE]);
    session().steps = new Set([MATE, MATE_PLUS, stepId(MATE, 3, 2), ELITE_MATE, VETERAN]);
    c.send(C2S.UPGRADE_NINJA, { fightid: MATE });
    await done(c);
    await wait(400);
    assert.equal(c.history.some((m) => m.cmd === S2C.KICK), false);
    c.send(C2S.UPGRADE_NINJA, { fightid: MATE_PLUS });
    await c.expect(S2C.KICK);
    assert.deepEqual(mates(), [stepId(MATE, 3, 2)], 'bậc vừa nâng đã được lưu');
  });
});
