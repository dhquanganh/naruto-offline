import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { Features } from '../src/game/features.js';
import { PERK, vipOf } from '../src/game/vip.js';
import { catPrice, catSilver, vigourPrice } from '../src/game/wallet.js';
import { pay } from '../src/services/character.service.js';
import { readPlayerPart } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';
import { PASSWORD } from './helpers.js';

const set = (changes) => (id) => { for (const [key, value] of Object.entries(changes)) sql(`UPDATE characters SET ${key} = ? WHERE id = ?`).run(value, id); };
const player = async (changes = {}) => reloadWith(await newPlayer('naruto'), 'naruto', set(changes));
const row = () => saved('naruto');

describe('nguyên bảo, phiếu và VIP', () => {
  it('phiếu và nguyên bảo ngang giá, trừ phiếu trước', () => {
    const c = { id: 'x', gold: 100, gift: 30, silver: 5 };
    assert.equal(pay(c, { gold: 131 }), false);
    assert.equal(pay(c, { gold: 10, silver: 6 }), false);
    assert.deepEqual([c.gold, c.gift], [100, 30], 'thiếu thì không trừ gì');
  });

  it('cấp VIP tính từ kinh nghiệm tích lũy', () => {
    const perks = new Map([[PERK.EXP, [10, 500, 1000]], [PERK.SKIP_BATTLE, [0, 0, 1, 1]]]);
    const at = (exp) => { const v = vipOf(exp, perks); return [v.level, v.exp, v.next, v.perk(PERK.SKIP_BATTLE)]; };
    assert.deepEqual([at(0), at(9), at(10), at(510), at(99_999)], [[0, 0, 10, 0], [0, 9, 10, 0], [1, 0, 500, 0], [2, 0, 1000, 1], [3, 98_489, 0, 1]]);
  });

  it('mỗi ngày vào game được 5 kinh nghiệm VIP, một lần', async () => {
    await player();
    assert.equal(row().vip_exp, 5, 'lần tạo nhân vật đã tính cho hôm nay');
  });

  it('nạp trên trang web: cộng nguyên bảo, kinh nghiệm VIP, người đang chơi thấy ngay', async () => {
    const c = await player();
    const login = await server.app.form('/launcher/login.php', { username: 'naruto', password: PASSWORD });
    const cookie = login.headers.getSetCookie()[0].split(';')[0];
    assert.match(await (await fetch(`${server.app.url}/nap`, { headers: { cookie } })).text(), /VIP 0/);
    const res = await server.app.form('/nap', { amount: '1000' }, { cookie });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /VIP 2/);
    const wallet = readPlayerPart(await c.expect(S2C.PLAYER_PART));
    assert.deepEqual([wallet.gold, wallet.vip], [1000, 2]);
    for (const amount of ['5', 'abc', '99999999']) assert.equal((await server.app.form('/nap', { amount }, { cookie })).status, 400);
    assert.equal((await server.app.form('/nap', { amount: '100' })).status, 302, 'chưa đăng nhập');
    assert.equal(row().gold, 1000);
  });

  it('quà VIP nhận một lần cho mỗi cấp đã đạt', async () => {
    const c = await player({ vip_exp: 600 });
    for (const rank of [2, 2, 3, 0, 'a']) c.send(C2S.VIP_PRIZE, { rank });
    await c.expect(S2C.AWARD_HINT);
    c.send(C2S.VIP_PRIZE, { rank: 1 });
    await c.expect(S2C.AWARD_HINT);
    assert.deepEqual(JSON.parse(sql("SELECT data FROM character_features WHERE feature = 'vip'").get().data).claimed, [2, 1]);
    assert.equal(row().gift, 50 + 200);
  });

  it('mèo chiêu tài: giá và số bạc theo công thức của client, giới hạn lượt theo VIP', async () => {
    assert.deepEqual([catPrice(0), catPrice(3), catSilver(10, 0), catSilver(100, 2), catSilver(120, 200)], [10, 40, 1_550_000, 5_058_000, 10_000_000]);
    const c = await player({ gold: 500, gift: 4, silver: 0 });
    c.send(C2S.FORTUNE_CAT);
    c.send(C2S.FORTUNE_CAT);
    await c.expect(S2C.MESSAGE_BOX);
    assert.deepEqual([row().gold, row().gift, row().silver], [494, 0, 1_550_000]);
  });
});

describe('tinh lực', () => {
  it('30 phút hồi 5, không vượt mức tối đa', async () => {
    const c = await player({ vigour: 100, vigour_at: Date.now() - 95 * 60_000 });
    assert.equal(row().vigour, 115);
    await reloadWith(c, 'naruto', set({ vigour: 190, vigour_at: Date.now() - 86_400_000 }));
    assert.equal(row().vigour, 200);
  });

  it('mua thêm: giá tăng dần, đủ lượt thì thôi, đang đầy thì không mua được', async () => {
    assert.deepEqual([vigourPrice(0), vigourPrice(4), vigourPrice(5)], [20, 20, 40]);
    const c = await player({ vigour: 0, vigour_at: Date.now(), gold: 1000 });
    for (let i = 0; i < 3; i += 1) c.send(C2S.BUY_VIGOUR);
    await c.expect(S2C.MESSAGE_BOX);
    assert.deepEqual([row().vigour, row().gold], [80, 960]);
    const full = await reloadWith(c, 'naruto', set({ vigour: 200 }));
    full.send(C2S.BUY_VIGOUR);
    full.send(C2S.FORTUNE_CAT);
    await full.expect(S2C.PLAYER_PART);
    assert.equal(row().gold, 950);
  });
});

describe('trạng thái của các hệ thống nhỏ', () => {
  it('lượt trong ngày về 0 khi sang ngày mới, trạng thái khác thì giữ', () => {
    let day = '2026-01-01';
    const db = new Map();
    const store = { list: () => new Map(db), save: (_, name, data) => db.set(name, structuredClone(data)) };
    const features = new Features('x', { store, day: () => day });
    features.use('cat');
    features.use('cat', 2);
    features.set('gates', { level: 3 });
    assert.deepEqual([features.used('cat'), features.used('vigour')], [3, 0]);
    assert.equal(new Features('x', { store, day: () => day }).used('cat'), 3, 'đọc lại từ database');
    features.get('gates').level = 9;
    assert.equal(features.get('gates').level, 3, 'sửa bản sao không ảnh hưởng');
    day = '2026-01-02';
    assert.equal(features.used('cat'), 0);
    features.use('cat');
    assert.deepEqual([features.used('cat'), features.get('gates')], [1, { level: 3 }]);
    features.clear('cat');
    assert.equal(features.used('cat'), 0);
  });
});
