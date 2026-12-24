import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import { C2S, S2C } from '../src/game/commands.js';
import { GameServer } from '../src/game/game-server.js';
import { sql } from '../src/config/db.js';
import { writeGameFiles } from './fixtures.js';
import { NPC } from '../src/game/data/world.js';
import { GameClient, Reader, readBattle, readNewTask, readObject, readRole, readTaskList, readTaskUpdate } from './game-client.js';
import { PASSWORD, clearDb, startTestServer } from './helpers.js';

let env;
let game;
let app;
let unknown;
const clients = [];

before(async () => {
  env = await startTestServer();
  const { dir } = await env.start();
  unknown = [];
  game = await GameServer.load({ resourceDir: await writeGameFiles(dir), allowedHosts: ['localhost', '127.0.0.1'], onUnknown: (m) => unknown.push(m) });
  await game.listen(0, '127.0.0.1');
});
beforeEach(async () => {
  clearDb();
  app = await env.start({}, game);
});
afterEach(() => Promise.all(clients.splice(0).map((c) => c.close())));
after(async () => {
  await game.close();
  await env.stop();
});

const connect = async () => {
  const c = await GameClient.connect(game.port);
  clients.push(c);
  return c;
};

/** Lấy vé đúng như trình duyệt: đăng nhập web rồi đọc flashvars trong trang /play. */
async function ticketFor(username) {
  let res = await app.form('/register', { username, password: PASSWORD });
  if (res.status !== 303) res = await app.form('/launcher/login.php', { username, password: PASSWORD });
  const page = await fetch(`${app.url}/play`, { headers: { cookie: res.headers.getSetCookie()[0].split(';')[0] } });
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const vars = new URLSearchParams(/flashvars="([^"]+)"/.exec(await page.text())[1].replaceAll('&amp;', '&'));
  assert.equal(Number(vars.get('serverport')), game.port);
  assert.equal(vars.get('respath'), '/cdn_rus/Resource/');
  return vars.get('token');
}

async function signIn(username) {
  const c = await connect();
  c.send(C2S.LOGIN, { username, token: await ticketFor(username) });
  return c;
}

/** Tạo nhân vật mới và vào làng. */
async function newPlayer(username, name = username, { sex = 0, type = 0 } = {}) {
  const c = await signIn(username);
  await c.expect(S2C.SELECT_SEX);
  c.send(C2S.SELECT_SEX, { sex });
  assert.deepEqual(await c.json(S2C.LOGIN), { success: true, errorCode: 0, first: true });
  c.send(C2S.ENTER_GAME);
  assert.equal((await c.json(S2C.OPEN_UI)).ui, 41);
  c.send(C2S.CREATE_ROLE, { playername: name, type });
  await c.expect(S2C.CREATE_ROLE_OK);
  c.role = await c.expect(S2C.ROLE_INFO);
  await inTown(c);
  return c;
}

/** Đọc những gì server gửi khi vào làng. */
async function inTown(c) {
  assert.equal((await c.json(S2C.SCENE_INFO)).no, 1);
  c.self = await c.json(S2C.SELF_OBJECT);
  c.npcs = {};
  for (let i = 0; i < 5; i += 1) {
    const npc = readObject(await c.expect(S2C.OBJECT_APPEAR));
    c.npcs[npc.id] = npc;
  }
}

/** Mở hội thoại, chọn dòng thứ index. Trả về lời NPC. */
async function talk(c, npcId, index) {
  const { uid } = c.npcs[npcId];
  c.send(C2S.CLICK_NPC, { id: uid, command: '@main', input: '' });
  const dialog = await c.json(S2C.NPC_DIALOG);
  assert.equal(dialog.id, uid);
  const commands = [...dialog.options.matchAll(/<([^<>/]+)\/(@\w+)>/g)];
  if (index !== undefined) {
    c.send(C2S.CLICK_NPC, { id: uid, command: commands[index][2], input: '' });
    await c.expect(S2C.CLOSE_NPC_DIALOG);
  }
  return { tell: dialog.tell, labels: commands.map((m) => m[1]) };
}

async function toTraining(c) {
  await talk(c, NPC.KAKASHI, 0);
  assert.equal((await c.json(S2C.SCENE_INFO)).no, 1007);
  await c.expect(S2C.SELF_OBJECT);
}

const saved = (name) => sql('SELECT * FROM characters WHERE name = ?').get(name);
const cell = (x, y) => ({ x: x * 50 + 25, y: y * 50 + 25, at: '0', pet: false });

describe('vào game', () => {
  it('trả file chính sách cho Flash Player', async () => {
    const text = await new Promise((resolve) => {
      const s = net.connect(game.port, '127.0.0.1', () => s.write('<policy-file-request/>\0'));
      let got = '';
      s.on('data', (d) => { got += d; });
      s.on('close', () => resolve(got));
    });
    assert.match(text, new RegExp(`domain="localhost" to-ports="${game.port}"`));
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
    assert.deepEqual(role.fighters.map((f) => [f.id, f.appr, f.skills]), [[1, 6, [100, 101]]], 'nhân vật chính luôn có mã 1');
    assert.deepEqual(role.formation, [{ pos: 1, id: 1 }]);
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
    const other = await GameServer.load({ resourceDir: path.join(env.dir, 'cdn_rus/Resource'), allowedHosts: ['localhost'] });
    await other.listen(0, '127.0.0.1');
    const main = game;
    try {
      game = other;
      app = await env.start({}, other);
      const c = await newPlayer('naruto');
      c.send(C2S.MOVE_END, cell(50, 20));
      c.send(4485);
      await new Promise((resolve) => { other.onUnknown = resolve; });
      await other.close();
      assert.deepEqual([saved('naruto').x, saved('naruto').y], [2525, 1025]);
    } finally {
      game = main;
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
    c.send(4485, { a: 1 });
    c.send(C2S.MOVE, cell(0, 0));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.deepEqual(unknown.at(-1), { cmd: 4485, data: { a: 1 } });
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
    assert.equal(gone.length, 5 + 6, 'NPC của làng và quái của bãi tập đều được dọn');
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
    assert.deepEqual([red.name, blue.name, start.pve, change.red, change.blue], ['naruto', 'Quái 10', true, red.id, blue.id]);
    assert.equal(red.guid, saved('naruto').id);
    assert.deepEqual(red.skills.map((s) => [s.id, s.index, s.qte]), [[100, 0, false], [101, 1, true]]);

    c.send(C2S.BATTLE_USE_SKILL, { idx: 0, powerup: false });
    assert.deepEqual(readBattle(await c.expect(S2C.BATTLE_DATA)).launch, { isRed: true, skill: 100, qte: false });
    c.send(C2S.BATTLE_USE_SKILL, { idx: 7, powerup: false });
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).launch.skill, 0);

    const hp = { red: red.hp, blue: blue.hp };
    let result;
    for (let i = 0; !result; i += 1) {
      assert.ok(i < 200);
      c.send(C2S.BATTLE_NEXT_ROUND, { cycle: i });
      const packet = readBattle(await c.expect(S2C.BATTLE_DATA));
      const [turn] = packet.round;
      if (i === 0) assert.equal(turn.action.skill, 100);
      const target = turn.isRed ? 'blue' : 'red';
      for (const h of turn.hits) {
        assert.equal(h.isRed, !turn.isRed);
        hp[target] -= h.damage ?? 0;
      }
      assert.deepEqual([turn.check.red.hp, turn.check.blue.hp], [hp.red, hp.blue]);
      result = packet.result;
    }
    assert.deepEqual([result.result, hp.blue], [0, 0]);
    const { level, exp } = await c.json(S2C.LEVEL_EXP);
    const part = new Reader(await c.expect(S2C.PLAYER_PART));
    assert.deepEqual([part.str(), part.str(), part.ints(4), part.str()], ['naruto', '', [0, 0, 0, 0], '160']);
    await c.expect(S2C.OBJECT_DISAPPEAR);
    const character = saved('naruto');
    assert.deepEqual([character.level, String(character.exp), character.silver], [level, exp, 160]);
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
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).launch.skill, 101);
    c.send(C2S.BATTLE_SKIP);
    c.send(C2S.BATTLE_SKIP);
    c.send(C2S.BATTLE_NEXT_ROUND, { cycle: 1 });
    assert.deepEqual((await c.json(S2C.AWARD)).award.silver, '160');
    assert.deepEqual(readBattle(await c.expect(S2C.BATTLE_DATA)).result, { result: 0, url: '', type: 1 });
    c.send(C2S.MOVE, cell(0, 5));
    await c.expect(S2C.OBJECT_ADJUST);
    assert.equal((saved('naruto')).silver, 160);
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

describe('nhiệm vụ', () => {
  /** Thắng trận đang chờ. Trả về gói đầu tiên. */
  async function win(c, uid, cmd = C2S.BATTLE_REQUEST, data = { id: uid, drama: 0 }) {
    c.send(cmd, data);
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    c.send(C2S.BATTLE_SKIP);
    await c.expect(S2C.AWARD);
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, 0);
    return start;
  }
  const claim = async (c, id) => {
    c.send(C2S.CLAIM_QUEST, { id });
    assert.equal((await c.json(S2C.DELETE_TASK)).id, id);
    return readNewTask(await c.expect(S2C.ADD_TASK));
  };
  const done = async (c, id) => {
    const u = readTaskUpdate(await c.expect(S2C.UPDATE_TASK));
    assert.deepEqual([u.id, u.states[0].state >= u.states[0].goal], [id, true]);
  };
  const questRows = () => sql('SELECT quest_id, progress, done FROM character_quests ORDER BY quest_id').all().map((r) => Object.values(r));

  it('nhân vật mới có nhiệm vụ đầu tiên, NPC có dấu báo', async () => {
    const c = await newPlayer('naruto');
    assert.ok(c.npcs[NPC.HOKAGE].effect > 0);
    assert.equal(c.npcs[NPC.IRUKA].effect, 0);
    assert.ok(Object.values(c.npcs).every((n) => n.interactive && n.reach > 0 && !n.notice));
    const uis = new Reader(c.history.find((m) => m.cmd === S2C.OPENED_UIS).body);
    assert.ok(uis.list(() => uis.ints(2)[0]).includes(18), 'bảng Nhiệm vụ phải mở được để nhận thưởng');
    const [task, ...rest] = readTaskList(await c.expect(S2C.TASK_LIST));
    assert.deepEqual([task.id, task.kind, rest.length], [1, 0, 0]);
    assert.equal(task.trace, `Gặp <Hokage Đệ Tam|key="1">[1,3:${NPC.HOKAGE}]`);
  });

  it('nói chuyện, nhận thưởng, mở nhiệm vụ sau; không nhận sớm hay nhận hai lần được', async () => {
    const c = await newPlayer('naruto');
    c.send(C2S.CLAIM_QUEST, { id: 1 });
    const idle = await talk(c, NPC.NARUTO);
    assert.deepEqual(idle.labels, ['Tạm biệt']);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.DELETE_TASK));

    assert.match((await talk(c, NPC.HOKAGE, 0)).tell, /Hokage Đệ Tam/);
    await done(c, 1);
    await c.expect(S2C.OBJECT_DISAPPEAR);
    const hokage = readObject(await c.expect(S2C.OBJECT_APPEAR));
    assert.deepEqual([hokage.id, hokage.effect], [NPC.HOKAGE, 0]);
    assert.equal((await claim(c, 1)).id, 2);
    c.send(C2S.CLAIM_QUEST, { id: 1 });
    assert.doesNotMatch((await talk(c, NPC.HOKAGE)).tell, /Chào mừng/);
    assert.equal(saved('naruto').silver, 500);
    assert.deepEqual(questRows(), [[1, 0, 1]]);
  });

  it('phân cảnh phải diễn xong mới tính, phân cảnh lạ bị bỏ qua', async () => {
    const c = await newPlayer('naruto');
    await talk(c, NPC.HOKAGE, 0);
    await claim(c, 1);
    await talk(c, NPC.IRUKA, 0);
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 2);
    c.send(C2S.DRAMA_COMPLETE, { dId: 99 });
    c.send(C2S.CLAIM_QUEST, { id: 2 });
    await talk(c, NPC.NARUTO);
    assert.deepEqual(questRows(), [[1, 0, 1]]);
    c.send(C2S.DRAMA_COMPLETE, { dId: 2 });
    await done(c, 2);
  });

  /** Đi tới nhiệm vụ cho trước bằng cách ghi thẳng tiến độ, rồi đăng nhập lại. */
  async function at(questId) {
    const c = await newPlayer('naruto');
    await c.close();
    const { id } = saved('naruto');
    for (let q = 1; q < questId; q += 1) sql('INSERT INTO character_quests VALUES (?, ?, 0, 1)').run(id, q);
    sql('UPDATE characters SET level = 20').run();
    const again = await signIn('naruto');
    again.send(C2S.ENTER_GAME);
    await inTown(again);
    again.tasks = readTaskList(await again.expect(S2C.TASK_LIST));
    return again;
  }
  async function enterScene(c, questId, placeNo) {
    c.send(C2S.CALL_FUNCTION, { guide: `quest_${questId}` });
    const scene = await c.json(S2C.SCENE_INFO);
    assert.deepEqual([scene.no, scene.dup, scene.ui], [placeNo, true, 3]);
    await c.expect(S2C.SELF_OBJECT);
    return readObject(await c.expect(S2C.OBJECT_APPEAR));
  }

  it('trận đấu trong phân cảnh: thắng thì xong, nhận thưởng thì về làng', async () => {
    const c = await at(3);
    assert.equal(c.tasks[0].trace, 'Đến <Căn nhà trong rừng|key="1">[1,6:quest_3]');
    const boss = await enterScene(c, 3, 1002);
    assert.deepEqual([boss.type, boss.id], [3, 339], 'client tìm boss bằng mã này');
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 3);
    c.send(C2S.MOVE_END, cell(14, 11));
    await win(c, boss.uid, C2S.DRAMA_BATTLE);
    c.send(C2S.DRAMA_COMPLETE, { dId: 3 });
    await done(c, 3);
    c.send(C2S.CLAIM_QUEST, { id: 3 });
    await inTown(c);
    assert.equal(readNewTask(await c.expect(S2C.ADD_TASK)).id, 4);
  });

  it('thua trận trong phân cảnh thì về làng, chưa xong nhiệm vụ', async () => {
    const { boss } = game.places.get('scrollHut');
    const normal = boss.data;
    boss.data = { ...normal, hp: 1e9, attack: [1e7, 1e7, 1e7], specialAttack: 1e7 };
    try {
      const c = await at(3);
      const { uid } = await enterScene(c, 3, 1002);
      await c.expect(S2C.PLAY_DRAMA);
      c.send(C2S.MOVE_END, cell(14, 11));
      c.send(C2S.DRAMA_BATTLE, { id: uid, drama: 3 });
      await c.expect(S2C.BATTLE_DATA);
      c.send(C2S.BATTLE_SKIP);
      const { award } = await c.json(S2C.AWARD);
      assert.deepEqual([award.exp, award.silver], [0, '0'], 'không có gói này thì client kẹt ở màn hình K.O.');
      assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, 1);
      c.send(C2S.DRAMA_COMPLETE, { dId: 3 });
      await inTown(c);
      assert.match((await c.json(S2C.MESSAGE_BOX)).tell, /Quái 10/);
      assert.ok(!c.history.some((m) => m.cmd === S2C.UPDATE_TASK));
      assert.equal(saved('naruto').silver, 0);
      await enterScene(c, 3, 1002);
    } finally {
      boss.data = normal;
    }
  });

  it('boss đứng ngoài phân cảnh, có phân cảnh kết thúc', async () => {
    const c = await at(11);
    const boss = await enterScene(c, 11, 1107);
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 11);
    c.send(C2S.DRAMA_COMPLETE, { dId: 11 });
    c.send(C2S.MOVE_END, cell(16, 8));
    await win(c, boss.uid);
    assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, 12);
    assert.ok(!c.inbox.some((m) => m.cmd === S2C.UPDATE_TASK));
    c.send(C2S.DRAMA_COMPLETE, { dId: 12 });
    await done(c, 11);
    c.send(C2S.CLAIM_QUEST, { id: 11 });
    await inTown(c);
    assert.equal((await c.json(S2C.DELETE_TASK)).id, 11);
  });

  it('nhiệm vụ luyện tập đếm số trận thắng và làm lại được', async () => {
    const c = await at(5);
    assert.deepEqual(c.tasks.map((t) => [t.id, t.kind]), [[5, 0], [100, 1]]);
    c.send(C2S.CALL_FUNCTION, { guide: 'quest_100' });
    await c.expect(S2C.SELF_OBJECT);
    const counts = [];
    const nearest = { 1000: cell(9, 6), 1001: cell(18, 6), 1002: cell(21, 10) };
    for (const [uid, at] of Object.entries(nearest)) {
      c.send(C2S.MOVE_END, at);
      const { blue } = await win(c, undefined, C2S.CALL_FUNCTION, { guide: 'quest_100' });
      assert.equal(blue[0].id, Number(uid), 'bấm nhiệm vụ thì đánh quái gần nhất');
      counts.push(readTaskUpdate(await c.expect(S2C.UPDATE_TASK)).states[0]);
    }
    assert.deepEqual(counts.map((n) => n.state), [1, 2, 3]);
    assert.deepEqual(counts[2], { key: 1, type: 1, state: 3, goal: 3 });
    const again = await claim(c, 100);
    assert.deepEqual([again.id, again.states[0].state], [100, 0]);
    assert.deepEqual(questRows().at(-1), [100, 0, 0]);
  });

  it('chuỗi nhiệm vụ liền mạch, mọi nơi và NPC được nhắc tới đều tồn tại', async () => {
    const { QUESTS } = await import('../src/game/data/quests.js');
    const town = game.places.get('town');
    const ids = new Set(QUESTS.map((q) => q.id));
    assert.equal(ids.size, QUESTS.length);
    for (const q of QUESTS) {
      assert.ok(!q.after || ids.has(q.after), q.name);
      if (q.objective.npc) assert.ok(town.npcs.some((n) => n.id === q.objective.npc), q.name);
      if (q.objective.place) assert.ok(game.places.has(q.objective.place), q.name);
      if (q.objective.type === 'scene') assert.ok(game.places.get(q.objective.place).boss, q.name);
    }
    assert.equal(new Set([...game.places.values()].map((p) => p.no)).size, game.places.size);
  });
});
