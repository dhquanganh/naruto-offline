import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { NPC } from '../src/game/data/npcs.js';
import { PROLOGUE } from '../src/game/data/world.js';
import { GameServer } from '../src/game/game-server.js';
import { writeGameFiles } from './fixtures.js';
import { GameClient, Reader, readBattle, readObject } from './game-client.js';
import { PASSWORD, clearDb, startTestServer } from './helpers.js';

/* Dựng server thật với bộ file game giả, và các thao tác thường dùng của một người chơi. */

export const TOWN_NPCS = 9; // Hokage Đệ Tam và Đệ Ngũ không bao giờ có mặt cùng lúc

export const server = { env: null, game: null, app: null, unknown: [] };
const clients = [];

before(async () => {
  server.env = await startTestServer();
  const { dir } = await server.env.start();
  server.game = await GameServer.load({
    clock: () => new Date(2026, 11, 16, 12).getTime(), // một ngày thường, không có lễ
    resourceDir: await writeGameFiles(dir),
    allowedHosts: ['localhost', '127.0.0.1'],
    onUnknown: (m) => server.unknown.push(m),
    strollers: 0,
  });
  await server.game.listen(0, '127.0.0.1');
});
beforeEach(async () => {
  clearDb();
  server.app = await server.env.start({}, server.game);
});
afterEach(() => Promise.all(clients.splice(0).map((c) => c.close())));
after(async () => {
  await server.game.close();
  await server.env.stop();
});

export const connect = async () => {
  const c = await GameClient.connect(server.game.port);
  clients.push(c);
  return c;
};

/** Lấy vé đúng như trình duyệt: đăng nhập web rồi đọc flashvars trong trang /play. */
export async function ticketFor(username) {
  let res = await server.app.form('/register', { username, password: PASSWORD });
  if (res.status !== 303) res = await server.app.form('/launcher/login.php', { username, password: PASSWORD });
  const page = await fetch(`${server.app.url}/play`, { headers: { cookie: res.headers.getSetCookie()[0].split(';')[0] } });
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const vars = new URLSearchParams(/flashvars="([^"]+)"/.exec(await page.text())[1].replaceAll('&amp;', '&'));
  assert.equal(Number(vars.get('serverport')), server.game.port);
  assert.match(vars.get('respath'), /^\/cdn_rus\/u-[\w-]+\/Resource\/$/);
  return vars.get('token');
}

export async function signIn(username) {
  const c = await connect();
  c.send(C2S.LOGIN, { username, token: await ticketFor(username) });
  return c;
}

/** Tạo nhân vật mới và vào làng. tutorial: giữ hướng dẫn tân thủ; bình thường thì bỏ, để mọi hệ thống mở sẵn. */
export async function newPlayer(username, name = username, { sex = 0, type = 0, tutorial = false } = {}) {
  const c = await signIn(username);
  await c.expect(S2C.SELECT_SEX);
  c.send(C2S.SELECT_SEX, { sex });
  assert.deepEqual(await c.json(S2C.LOGIN), { success: true, errorCode: 0, first: true });
  c.send(C2S.ENTER_GAME);
  assert.equal((await c.json(S2C.OPEN_UI)).ui, 41);
  c.send(C2S.CREATE_ROLE, { playername: name, type });
  await c.expect(S2C.CREATE_ROLE_OK);
  c.role = await c.expect(S2C.ROLE_INFO);
  if (!tutorial) {
    server.game.players().find((s) => s.character.name === name).guide.state = null;
    sql("DELETE FROM character_features WHERE feature = 'guide'").run();
  }
  assert.equal((await c.json(S2C.SCENE_INFO)).no, 1019);
  await c.expect(S2C.SELF_OBJECT);
  assert.equal((await c.json(S2C.PLAY_DRAMA)).dId, PROLOGUE.drama);
  c.send(C2S.DRAMA_COMPLETE, { dId: PROLOGUE.drama });
  await inTown(c);
  return c;
}

/** Đọc những gì server gửi khi vào làng. */
export async function inTown(c) {
  assert.equal((await c.json(S2C.SCENE_INFO)).no, 10001);
  c.self = await c.json(S2C.SELF_OBJECT);
  c.npcs = {};
  for (let i = 0; i < TOWN_NPCS; i += 1) {
    const npc = readObject(await c.expect(S2C.OBJECT_APPEAR));
    c.npcs[npc.id] = npc;
  }
  // Sau NPC server còn gửi nhiều gói nữa. Không chờ thì lúc máy bận chúng tới trễ và lẫn vào phần đang kiểm tra.
  await c.settle({ ask: C2S.SKILL_INFO, answer: S2C.SKILL_INFO });
}

/** Mở hội thoại, chọn dòng thứ index. Trả về lời NPC. */
export async function talk(c, npcId, index) {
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

export async function toTraining(c) {
  await talk(c, NPC.KAKASHI, 0);
  assert.equal((await c.json(S2C.SCENE_INFO)).no, 1007);
  await c.expect(S2C.SELF_OBJECT);
}

/** Chờ server xử lý xong mọi lệnh đã gửi. */
export const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
export const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** Phiên của người đang chơi. */
export const session = (name = 'naruto') => server.game.players().find((s) => s.character.name === name);
export const give = (id, count) => session().team.inventory.add(server.game.data.items.get(id), count);
/** Gói mới nhất thuộc loại này mà client đã nhận, undefined nếu chưa có. */
const lastBody = (c, cmd) => c.history.findLast((m) => m.cmd === cmd)?.body;
export const last = (c, cmd) => { const body = lastBody(c, cmd); return body && new Reader(body); };
export const lastJson = (c, cmd) => { const body = lastBody(c, cmd); return body && JSON.parse(body.toString()); };
/** Đặt đồng hồ của server trong lúc làm một việc. */
export async function at(time, work) {
  const { clock } = server.game;
  server.game.clock = () => time;
  try { return await work(); } finally { server.game.clock = clock; }
}

export const saved = (name) => sql('SELECT * FROM characters WHERE name = ?').get(name);
export const cell = (x, y) => ({ x: x * 50 + 25, y: y * 50 + 25, at: '0', pet: false });

/** Ghi thẳng thay đổi vào database rồi cho người chơi vào lại. */
export async function reloadWith(c, username, change) {
  await c.close();
  await wait(30);
  change(saved(username).id);
  const again = await signIn(username);
  again.send(C2S.ENTER_GAME);
  again.role = await again.expect(S2C.ROLE_INFO);
  await inTown(again);
  return again;
}

/** Thắng trận bằng cách xem kết quả nhanh. Trả về gói mở trận. */
export async function win(c, uid, cmd = C2S.BATTLE_REQUEST, data = { id: uid, drama: 0 }) {
  c.send(cmd, data);
  const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
  c.send(C2S.BATTLE_SKIP);
  c.award = (await c.json(S2C.AWARD)).award;
  assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, 0);
  return start;
}
