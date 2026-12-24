import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { NPC } from '../src/game/data/npcs.js';
import { GameServer } from '../src/game/game-server.js';
import { Reader, readBattle, readObject, readPlayerPart, readRole } from './game-client.js';
import { TOWN_NPCS, cell, connect, inTown, newPlayer, saved, server, signIn, talk, ticketFor, toTraining, win } from './game-player.js';

describe('vào game', () => {
  it('trả file chính sách cho Flash Player', async () => {
    const text = await new Promise((resolve) => {
      const s = net.connect(server.game.port, '127.0.0.1', () => s.write('<policy-file-request/>\0'));
      let got = '';
      s.on('data', (d) => { got += d; });
      s.on('close', () => resolve(got));
    });
    assert.match(text, new RegExp(`domain="localhost" to-ports="${server.game.port}"`));
    assert.ok(text.endsWith('\0'));
  });

  it('vé sai, vé đã dùng, hoặc chưa đăng nhập đều bị từ chối', async () => {
    const token = await ticketFor('naruto');
    const good = await connect();
    good.send(C2S.LOGIN, { token });
    await good.expect(S2C.SELECT_SEX);
    for (const bad of [token, 'bịa', undefined, { $ne: null }]) {
      const c = await connect();
      c.send(C2S.LOGIN, { token: bad });
      assert.equal((await c.json(S2C.LOGIN)).success, false);
      await c.closed;
    }
    const sneaky = await connect();
    sneaky.send(C2S.ENTER_GAME);
    await sneaky.closed;
  });

  it('tạo nhân vật, thoát ra, vào lại vẫn còn', async () => {
    const c = await newPlayer('naruto', 'Naruto Đệ', { sex: 1, type: 2 });
    const role = readRole(c.role);
    assert.deepEqual([role.name, role.sex, role.school, role.appr, role.level], ['Naruto Đệ', 1, 2, 6, 1]);
    assert.deepEqual(role.fighters.map((f) => [f.id, f.appr, f.skills]), [[1, 6, [1000, 1010, 1020, 1030]]], 'nhân vật chính luôn có mã 1');
    assert.deepEqual(role.formation, [{ pos: 0, id: 1 }, { pos: 1, id: 0 }, { pos: 2, id: 0 }]);
    assert.equal(c.self.appr, 6);
    c.send(C2S.MOVE_END, cell(50, 20));
    await c.close();
    const again = await signIn('naruto');
    assert.equal((await again.json(S2C.LOGIN)).first, false);
    again.send(C2S.ENTER_GAME);
    assert.equal(readRole(await again.expect(S2C.ROLE_INFO)).name, 'Naruto Đệ');
    const self = await again.json(S2C.SELF_OBJECT);
    assert.deepEqual([self.x, self.y], [2525, 1025]);
  });

  it('tên trùng hoặc không hợp lệ thì cho đặt lại', async () => {
    await newPlayer('naruto');
    const c = await signIn('sasuke');
    await c.expect(S2C.SELECT_SEX);
    c.send(C2S.SELECT_SEX, { sex: 0 });
    c.send(C2S.ENTER_GAME);
    for (const [playername, type] of [['naruto', 0], ['<b>x</b>', 0], ['', 0], ['Sasuke', 9], [{ $gt: '' }, 0]]) {
      c.send(C2S.CREATE_ROLE, { playername, type });
      assert.equal((await c.json(S2C.CREATE_ROLE_ERROR)).why, 1);
    }
    c.send(C2S.CREATE_ROLE, { playername: 'Sasuke', type: 1 });
    await c.expect(S2C.CREATE_ROLE_OK);
  });

  it('đăng nhập nơi khác thì nơi cũ bị đẩy ra', async () => {
    const first = await newPlayer('naruto');
    first.send(C2S.MOVE_END, cell(50, 20));
    const second = await signIn('naruto');
    await second.expect(S2C.LOGIN);
    await first.expect(S2C.KICK);
    await first.closed;
    second.send(C2S.ENTER_GAME);
    const self = await second.json(S2C.SELF_OBJECT);
    assert.deepEqual([self.x, self.y], [2525, 1025], 'nơi mới nhận đúng vị trí vừa đứng');
  });

  it('tắt server thì vị trí người đang chơi được lưu', async () => {
    const other = await GameServer.load({ resourceDir: path.join(server.env.dir, 'cdn_rus/Resource'), allowedHosts: ['localhost'] });
    await other.listen(0, '127.0.0.1');
    const main = server.game;
    try {
      server.game = other;
      server.app = await server.env.start({}, other);
      const c = await newPlayer('naruto');
      c.send(C2S.MOVE_END, cell(50, 20));
      c.send(9999); // mã server không biết, để đợi nó xử lý xong lệnh trước
      await new Promise((resolve) => { other.onUnknown = resolve; });
      await other.close();
      assert.deepEqual([saved('naruto').x, saved('naruto').y], [2525, 1025]);
    } finally {
      server.game = main;
    }
  });

  it('gói rác làm rớt kết nối đó, server vẫn chạy', async (t) => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(console, 'warn', () => {});
    const c = await newPlayer('naruto');
    c.socket.write(Buffer.from([1, 0, 0, 0]));
    await c.closed;
    const d = await signIn('naruto');
    await d.expect(S2C.LOGIN);
    d.socket.write(Buffer.concat([Buffer.from([0x05, 0x11, 8, 0]), Buffer.from('{hỏ')]));
    await d.closed;
    await (await signIn('naruto')).expect(S2C.LOGIN);
  });

  it('ghi nhận gói chưa hỗ trợ', async () => {
    const c = await newPlayer('naruto');
    c.send(9999, { a: 1 });
    c.send(C2S.MOVE, cell(0, 0));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.deepEqual(server.unknown.at(-1), { cmd: 9999, data: { a: 1 } });
  });
});

describe('trong game', () => {
  const NEAR = cell(9, 6); // cạnh quái đầu tiên ở bãi luyện tập
  const MONSTER = 1000;

  async function startBattle(c) {
    await toTraining(c);
    c.send(C2S.MOVE_END, NEAR);
    c.send(C2S.BATTLE_REQUEST, { id: MONSTER });
    return readBattle(await c.expect(S2C.BATTLE_DATA));
  }

  it('không đứng được lên ô cản, không đánh được quái ở xa', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.MOVE, cell(0, 5));
    const r = new Reader(await c.expect(S2C.OBJECT_ADJUST));
    assert.deepEqual([r.int(), r.byte(), r.byte(), r.int(), r.int()], [1, 1, 4, c.self.x, c.self.y]);
    await toTraining(c);
    c.send(C2S.BATTLE_REQUEST, { id: MONSTER + 5 });
    c.send(C2S.BATTLE_REQUEST, { id: 999 });
    c.send(C2S.MOVE, cell(0, 5));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.BATTLE_DATA));
  });

  it('chỉ lưu vị trí trong làng, và thoát bãi tập thì về đúng chỗ cũ', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.MOVE_END, cell(50, 20));
    c.history.length = 0;
    await toTraining(c);
    c.send(C2S.MOVE_END, NEAR);
    c.send(C2S.LEAVE_SCENE);
    await inTown(c);
    const gone = c.history.filter((m) => m.cmd === S2C.OBJECT_DISAPPEAR).map((m) => new Reader(m.body)).map((r) => [r.byte(), r.int()].join());
    assert.equal(gone.length, TOWN_NPCS + 6, 'NPC của làng và quái của bãi tập đều được dọn');
    assert.ok(gone.includes('2,500') && gone.includes('3,1000'));
    assert.deepEqual([c.self.x, c.self.y], [2525, 1025]);
    await toTraining(c);
    c.send(C2S.MOVE_END, NEAR);
    await c.close();
    for (let i = 0; i < 50 && saved('naruto').x === null; i += 1) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual([saved('naruto').x, saved('naruto').y], [2525, 1025]);
  });

  it('đánh hết một trận: gói đúng định dạng, máu khớp, thắng thì có thưởng', async () => {
    const c = await newPlayer('naruto');
    const { start, change } = await startBattle(c);
    const [red] = start.red;
    const [blue] = start.blue;
    assert.ok(['Đồng đội', 'Lão tướng'].includes(blue.name));
    assert.deepEqual([red.name, start.pve, change.red, change.blue], ['naruto', true, red.id, blue.id]);
    assert.equal(red.guid, saved('naruto').id);
    assert.deepEqual(red.skills.map((s) => [s.id, s.index, s.qte]), [[1000, 0, false], [1010, 1, true]]);

    c.send(C2S.BATTLE_USE_SKILL, { idx: 0, powerup: false });
    assert.deepEqual(readBattle(await c.expect(S2C.BATTLE_DATA)).launch, { isRed: true, skill: 1000, qte: false });
    c.send(C2S.BATTLE_USE_SKILL, { idx: 7, powerup: false });
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).launch.skill, 0);

    const hp = { red: red.hp, blue: blue.hp };
    let result;
    for (let i = 0; !result; i += 1) {
      assert.ok(i < 200);
      c.send(C2S.BATTLE_NEXT_ROUND, { cycle: i });
      const packet = readBattle(await c.expect(S2C.BATTLE_DATA));
      const [turn] = packet.round;
      if (i === 0) assert.equal(turn.action.skill, 1000);
      for (const f of [...(turn.hits ?? []), ...turn.after]) hp[f.isRed ? 'red' : 'blue'] += (f.hp ?? 0) - (f.damage ?? 0);
      assert.deepEqual([turn.check.red.hp, turn.check.blue.hp], [hp.red, hp.blue]);
      result = packet.result;
    }
    assert.deepEqual([result.result, hp.blue], [0, 0]);
    const { level, exp } = await c.json(S2C.LEVEL_EXP);
    const part = readPlayerPart(await c.expect(S2C.PLAYER_PART));
    assert.deepEqual([part.name, part.silver, part.arcana, part.cards], ['naruto', '900', 307, 2]);
    await c.expect(S2C.OBJECT_DISAPPEAR);
    const character = saved('naruto');
    assert.deepEqual([character.level, String(character.exp), character.silver], [level, exp, 900]);
    c.send(C2S.BATTLE_REQUEST, { id: MONSTER });
    c.send(C2S.MOVE, cell(0, 5));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.BATTLE_DATA), 'quái vừa chết không đánh lại ngay được');
  });

  it('auto và xem kết quả nhanh; thưởng chỉ nhận một lần', async () => {
    const c = await newPlayer('naruto');
    await startBattle(c);
    c.send(C2S.BATTLE_AUTO, { enable: true });
    c.send(C2S.BATTLE_NEXT_ROUND, { cycle: 0 });
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).launch.skill, 1010);
    c.send(C2S.BATTLE_SKIP);
    c.send(C2S.BATTLE_SKIP);
    c.send(C2S.BATTLE_NEXT_ROUND, { cycle: 1 });
    assert.deepEqual((await c.json(S2C.AWARD)).award.silver, '900');
    assert.deepEqual(readBattle(await c.expect(S2C.BATTLE_DATA)).result, { result: 0, url: '', type: 1 });
    c.send(C2S.MOVE, cell(0, 5));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.equal((saved('naruto')).silver, 900);
  });

  it('bỏ trận giữa chừng thì không có thưởng', async () => {
    const c = await newPlayer('naruto');
    await startBattle(c);
    c.send(C2S.BATTLE_CANCEL);
    c.send(C2S.BATTLE_NEXT_ROUND, { cycle: 0 });
    c.send(C2S.MOVE, cell(0, 5));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.equal((saved('naruto')).silver, 0);
  });
});
