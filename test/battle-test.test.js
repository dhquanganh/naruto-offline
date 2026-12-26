import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { ArtLibrary, FACING } from '../src/game/data/art.js';
import { NPC } from '../src/game/data/npcs.js';
import * as User from '../src/models/user.model.js';
import { readBattle, readObject } from './game-client.js';
import { newPlayer, reloadWith, saved, server, toTraining } from './game-player.js';

const player = async (columns = {}) =>
  reloadWith(await newPlayer('naruto'), 'naruto', (id) => {
    for (const [name, value] of Object.entries({ level: 20, ...columns })) sql(`UPDATE characters SET ${name} = ? WHERE id = ?`).run(value, id);
  });
const say = (c, command) => c.send(C2S.CLICK_NPC, { id: c.npcs[NPC.GAI].uid, command, input: '' });

describe('thử trận với Gai', () => {
  it('chỉ có một bao cát máu trên 200 triệu, đánh thường và đánh rất nhẹ', async () => {
    const c = await player();
    say(c, '@call_battleTest');
    const { options } = await c.json(S2C.NPC_DIALOG);
    assert.equal(options, '<Đánh thử/@battleTest_start>');
    say(c, '@battleTest_start');
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.deepEqual(start.blue.map((f) => [f.name, f.hp > 200_000_000, f.level, f.skills]), [['Bao cát', true, 20, []]]);
    const session = server.game.sessionOf(saved('naruto').userId ?? sql('SELECT id FROM users').get().id);
    const [hero] = session.battle.teams.red;
    assert.deepEqual(session.battle.drains, { red: false, blue: true });
    const hits = [];
    for (let i = 0; i < 40; i += 1) hits.push(...session.battle.nextTurn().action.suites.flat().filter((f) => f.kind === 'injured' && f.red).map((f) => f.damage));
    assert.ok(hits.length > 10 && hits.every((d) => d < hero.maxHp * 0.02), `${hits.slice(0, 5)} trên ${hero.maxHp}`);
  });

  it('không tốn gì, không có thưởng, xem nhanh miễn phí, xong thì báo sát thương', async () => {
    const c = await player({ vigour: 0, gold: 0, gift: 0 });
    const before = saved('naruto');
    say(c, '@battleTest_start');
    await c.expect(S2C.BATTLE_DATA);
    c.send(C2S.BATTLE_SKIP);
    const { award } = await c.json(S2C.AWARD);
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).result.result, 0, 'hết lượt thì không báo thua');
    assert.ok(!Number(award.exp) && !Number(award.silver));
    c.send(C2S.BATTLE_CANCEL);
    const { title, tell } = await c.json(S2C.MESSAGE_BOX);
    assert.equal(title, 'Kết quả thử trận');
    assert.match(tell, /^Bao cát mất [\d.]+ máu trong 500 hiệp, trung bình [\d.]+ mỗi hiệp/);
    const after = saved('naruto');
    for (const key of ['exp', 'silver', 'gold', 'gift', 'vigour']) assert.equal(after[key], before[key], key);
  });
});

describe('sửa bao cát ở trang quản lý', () => {
  afterEach(() => server.game.settings.reset('dummy'));
  async function admin() {
    const { user, token } = await server.app.signUp('admin');
    User.setRole(user.id, 'admin');
    return Object.assign(async (method, path, body) => { const res = await server.app.api(method, `/admin/events${path}`, { token, body }); return { code: res.status, ...res.body }; }, { token });
  }
  const first = () => structuredClone(server.game.settings.get('dummy').dummies[0]);
  /** Một nhẫn giả ra trận được và có kỹ năng. */
  const ninja = () => [...server.game.data.ninjas.values()].find((n) => n.id > 10 && n.slots.some((id) => id > 0) && server.game.art.canFight(n.appr));
  const fighting = () => server.game.players().find((p) => p.battle).battle;

  it('một thẻ riêng, không lẫn vào sự kiện và Nhẫn giới', async () => {
    const call = await admin();
    const { events } = await call('GET', '?group=dummy');
    assert.deepEqual([events.length, events[0].key, events[0].when, events[0].changed], [1, 'dummy', '1 đối thủ thử trận', false]);
    assert.ok(events[0].portrait);
    const { body: { foes } } = await server.app.api('GET', '/admin/catalog', { token: call.token });
    assert.ok(foes.some((f) => f.key === events[0].value.dummies[0].who), 'nhân vật ban đầu phải có trong danh mục để hiện được hình và tên');
    for (const group of ['', '?group=war']) assert.ok((await call('GET', group)).events.every((e) => e.key !== 'dummy'));
  });

  it('đổi nhân vật, tên, cấp, chỉ số; ô để trống thì vẫn hiền', async () => {
    const call = await admin();
    const c = await player();
    const row = { ...first(), who: `ninja:${ninja().id}`, name: '  Bia tập  ', level: 77, hp: 5_000_000_000, defense: 1234, dodge: 3500, rounds: 3 };
    const { previews } = await call('POST', '/dummy/preview', { dummies: [row] });
    assert.match(previews['dummies.0'], /cấp 77, máu 5\.000\.000\.000, .*thủ 1\.234, thủ đặc biệt 0.* né 35%/);
    assert.equal((await call('PUT', '/dummy', { dummies: [row] })).code, 200);
    say(c, '@call_battleTest');
    assert.match((await c.json(S2C.NPC_DIALOG)).tell, /^Bia tập có 5\.000\.000\.000 máu/);
    say(c, '@battleTest_start');
    await c.expect(S2C.BATTLE_DATA);
    const battle = fighting();
    const { blue } = battle;
    assert.deepEqual([blue.name, blue.spec.appr, blue.spec.level, blue.maxHp, battle.maxTurns], ['Bia tập', ninja().appr, 77, 5_000_000_000, 6]);
    assert.deepEqual([blue.base.defense0, blue.base.defense2, blue.base.dodge, blue.base.crit, blue.skills.length, blue.traits], [1234, 1234, 3500, 0, 0, {}]);
    assert.ok(blue.base.attack0 > 0 && blue.base.attack0 < battle.red.maxHp * 0.05);
  });

  it('đánh thật: mạnh như quái cùng cấp, dùng kỹ năng, thiên phú và luật PvP nếu bật', async () => {
    const c = await player();
    const talent = { id: 77_001, name: 'Thử', icon: 1, tips: 'Máu +10%', needs: [], kekkei: 0 };
    const own = ninja().talents;
    server.game.data.talents.set(2073, { ...talent, id: 2073 });
    ninja().talents = [2073];
    server.game.settings.save('dummy', { dummies: [{ ...first(), who: `ninja:${ninja().id}`, name: '', manner: 'real', skills: true, talents: true, pvp: true }] });
    say(c, '@battleTest_start');
    await c.expect(S2C.BATTLE_DATA);
    const { blue, drains } = fighting();
    assert.ok(blue.base.defense0 > 0 && blue.base.hit > 0);
    assert.ok(blue.skills.length > 0);
    assert.deepEqual([blue.traits.resetOdds, blue.traits.attackPerRound, drains], [0.5, 0.01, { red: true, blue: true }], 'phần chỉ có trong PvP cũng bật');
    assert.ok(blue.name && !/[<(]/.test(blue.name), 'không đặt tên thì lấy tên nhân vật');
    ninja().talents = own;
    server.game.data.talents.delete(2073);
  });

  it('nhiều con thì Gai hỏi đánh con nào', async () => {
    const c = await player();
    server.game.settings.save('dummy', { dummies: [first(), { ...first(), name: 'Trâu', hp: 900 }, { ...first(), name: 'Dày', hp: 1_260_000_000 }] });
    say(c, '@call_battleTest');
    const { options } = await c.json(S2C.NPC_DIALOG);
    assert.equal(options, '<Bao cát (250 triệu máu)/@battleTest_start_0><br><Trâu (900 máu)/@battleTest_start_1><br><Dày (1,3 tỷ máu)/@battleTest_start_2>');
    say(c, '@battleTest_start_9');
    await c.json(S2C.NPC_DIALOG);
    say(c, '@battleTest_start_1');
    await c.expect(S2C.BATTLE_DATA);
    assert.deepEqual([fighting().blue.name, fighting().blue.maxHp], ['Trâu', 900]);
  });

  it('quá bốn con thì chia trang vì khung lựa chọn của client chỉ có bốn dòng', async () => {
    const c = await player();
    server.game.settings.save('dummy', { dummies: Array.from({ length: 5 }, (_, i) => ({ ...first(), name: `Số ${i + 1}`, hp: 10 + i })) });
    const page = async (command) => { say(c, command); return (await c.json(S2C.NPC_DIALOG)).options; };
    assert.equal(await page('@call_battleTest'), '<Số 1 (10 máu)/@battleTest_start_0><br><Số 2 (11 máu)/@battleTest_start_1><br><Số 3 (12 máu)/@battleTest_start_2><br><Xem tiếp/@battleTest_page_1>');
    assert.equal(await page('@battleTest_page_1'), '<Số 4 (13 máu)/@battleTest_start_3><br><Số 5 (14 máu)/@battleTest_start_4><br><Xem tiếp/@battleTest_page_0>');
    assert.match(await page('@battleTest_page_x'), /^<Số 1 /);
    say(c, '@battleTest_start_4');
    await c.expect(S2C.BATTLE_DATA);
    assert.equal(fighting().blue.maxHp, 14);
  });

  it('nhập sai thì chỉ đúng ô', async () => {
    const call = await admin();
    const bad = async (change) => { const { code, error } = await call('PUT', '/dummy', { dummies: [{ ...first(), ...change }] }); return [code, error?.details[0].field]; };
    assert.deepEqual(await bad({ who: 'quai:99999999' }), [400, 'dummies.0.who']);
    assert.deepEqual(await bad({ name: 'a</@main>' }), [400, 'dummies.0.name']);
    assert.deepEqual(await bad({ name: 'x'.repeat(25) }), [400, 'dummies.0.name']);
    assert.deepEqual(await bad({ hp: 0 }), [400, 'dummies.0.hp']);
    assert.deepEqual(await bad({ rounds: 501 }), [400, 'dummies.0.rounds']);
    assert.deepEqual(await bad({ manner: 'khác' }), [400, 'dummies.0.manner']);
    assert.equal((await call('PUT', '/dummy', { dummies: [] })).code, 400);
  });
});

describe('hướng đứng trên bản đồ', () => {
  it('quái chỉ có dáng đứng trong trận thì nhìn ngang về phía người chơi, có hình bản đồ thì nhìn thẳng', async () => {
    const art = new ArtLibrary(server.game.art.dir.replace(/creature$/, ''));
    assert.deepEqual([art.facing(500, true), art.facing(500), art.facing(999_999)], [FACING.LEFT, FACING.RIGHT, FACING.FRONT]);
    const c = await player();
    await toTraining(c);
    const foe = readObject(await c.expect(S2C.OBJECT_APPEAR));
    assert.ok([FACING.LEFT, FACING.RIGHT].includes(foe.dir), `hướng ${foe.dir}`);
  });
});
