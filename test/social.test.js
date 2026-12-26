import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { FUNC } from '../src/game/battle/buffs.js';
import { EFFECT } from '../src/game/battle/effects.js';
import { C2S, S2C } from '../src/game/commands.js';
import { GUILD, TOKEN, ZONE, ZONE_MAPS, expNeed, zoneFoe, zoneMapNo } from '../src/game/data/guilds.js';
import { GUILDS } from '../src/game/data/ranking.js';
import { fighterOf } from '../src/game/fighters.js';
import { POST } from '../src/game/guild/guilds.js';
import { zoneLords } from '../src/game/guild/zone-lords.js';
import { listOf } from '../src/game/mailbox.js';
import { MATE } from './fixtures.js';
import { Reader } from './game-client.js';
import { at, lastJson, newPlayer, reloadWith, saved, server, session, settle, wait } from './game-player.js';

const lastBinary = (c, cmd) => { const m = c.history.findLast((h) => h.cmd === cmd); return m && new Reader(m.body); };
const count = (c, cmd) => c.history.filter((h) => h.cmd === cmd).length;
const grown = (c, name = 'naruto') => reloadWith(c, name, () => sql('UPDATE characters SET level = 60, gold = 100000, silver = 90000000 WHERE name = ?').run(name));

describe('bạn bè và chat', () => {
  it('kết bạn với bot và người chơi, chặn, bỏ chặn; tên lạ thì từ chối', async () => {
    const c = await newPlayer('naruto');
    await newPlayer('sasuke');
    const bot = server.game.arenaBots.nameOf(200);
    for (const name of [bot, 'sasuke', 'sasuke', 'naruto', 'khong co ai', { $ne: '' }]) c.send(C2S.FRIEND_ADD, { name });
    await settle(c);
    assert.equal(count(c, S2C.FRIEND_ADDED), 2);
    assert.deepEqual([lastJson(c, S2C.FRIEND_ADDED).player.playername, lastJson(c, S2C.FRIEND_ADDED).player.online], ['sasuke', true]);
    c.send(C2S.BLOCK, { name: bot });
    c.send(C2S.FRIENDS);
    await settle(c);
    const list = lastJson(c, S2C.FRIENDS);
    assert.deepEqual([list.friends.map((f) => f.playername), list.blacks.map((f) => f.playername)], [['sasuke'], [bot]]);
    c.send(C2S.UNBLOCK, { name: bot });
    c.send(C2S.FRIEND_REMOVE, { name: 'sasuke' });
    c.send(C2S.FRIENDS);
    await settle(c);
    assert.deepEqual(lastJson(c, S2C.FRIENDS), { friends: [], blacks: [] });
  });

  it('chat thế giới tới mọi người, tin riêng tới đúng người, người vắng mặt đọc sau', async () => {
    const a = await newPlayer('naruto');
    let b = await newPlayer('sasuke');
    const say = async (data) => { session().friends.talkedAt = 0; a.send(C2S.TALK, data); await settle(a); await settle(b); };
    await say({ t: 1, to: '', m: '<t>chào</t>' });
    assert.deepEqual([lastJson(b, S2C.CHAT).m, lastJson(b, S2C.CHAT).f, lastJson(a, S2C.CHAT).t], ['<t>chào</t>', 'naruto', 1]);
    await say({ t: 0, to: 'sasuke', m: 'riêng' });
    assert.deepEqual([lastJson(b, S2C.CHAT).t, lastJson(b, S2C.CHAT).m, lastJson(a, S2C.CHAT).t, lastJson(a, S2C.CHAT).f], [0, 'riêng', 5, 'sasuke']);
    const before = count(b, S2C.CHAT);
    for (const bad of [{ t: 6, to: '', m: 'chưa có bang' }, { t: 7, to: '', m: 'chưa có loa' }, { t: 1, to: '', m: '' }, { t: 1, m: 5 }]) await say(bad);
    assert.equal(count(b, S2C.CHAT), before);
    b = await reloadWith(b, 'sasuke', async () => {});
    b.close();
    await wait(50);
    await (async () => { session().friends.talkedAt = 0; a.send(C2S.TALK, { t: 0, to: 'sasuke', m: 'nhắn lại' }); await settle(a); })();
    b = await reloadWith(b, 'sasuke', () => {});
    b.send(C2S.INBOX);
    await settle(b);
    assert.deepEqual(lastJson(b, S2C.INBOX).msglist.map((m) => m.m), ['nhắn lại']);
    assert.equal(session('sasuke').friends.state.inbox.length, 0);
  });
});

describe('bang hội', () => {
  const list = async (c, data = { type: 1, match: '' }) => { c.send(C2S.GUILD_LIST, data); await settle(c); return lastJson(c, S2C.GUILD_LIST); };

  it('có sẵn hai mươi bang xếp theo lực chiến; tìm theo tên, lật trang', async () => {
    let c = await newPlayer('naruto');
    await settle(c);
    assert.equal(lastJson(c, S2C.GUILD_MINE).guid, '');
    c = await grown(c);
    const first = await list(c);
    assert.deepEqual([first.guilds.length, first.page, first.next], [9, 0, true]);
    assert.ok(first.guilds.every((g, i) => g.place === i + 1 && g.caption && g.memberCount <= g.maxMemberCount));
    assert.equal((await list(c, { type: 4, match: '' })).guilds[0].place, 10);
    assert.equal((await list(c, { type: 4, match: '' })).guilds.length, GUILDS.length - 18);
    assert.equal((await list(c, { type: 3, match: '' })).page, 1);
    assert.deepEqual((await list(c, { type: 1, match: GUILDS[3].toUpperCase() })).guilds.map((g) => g.name), [GUILDS[3]]);
  });

  it('xin vào bang của bot thì được nhận; điểm danh, yến tiệc, góp dấu ấn đều cộng kinh nghiệm và cống hiến', async () => {
    let c = await newPlayer('naruto');
    c.send(C2S.GUILD_APPLY, { guid: 'guild-3' });
    await settle(c);
    assert.equal(count(c, S2C.GUILD_APPLIED), 0, 'chưa đủ cấp');
    c = await grown(c);
    c.send(C2S.GUILD_APPLY, { guid: 'guild-3' });
    await settle(c);
    assert.equal(lastJson(c, S2C.GUILD_APPLIED).guid, 'guild-3');
    await wait(1600);
    await settle(c);
    assert.equal(lastJson(c, S2C.GUILD_MINE).guid, 'guild-3');
    const before = session().guild.mine;
    session().team.inventory.add(server.game.data.items.get(TOKEN), 7);
    c.send(C2S.GUILD_SIGN); // 12 giờ trưa thứ Tư, không phải giờ điểm danh
    for (let i = 0; i < 2; i += 1) c.send(C2S.GUILD_FEAST);
    c.send(C2S.GUILD_TOKENS);
    await settle(c);
    assert.equal(saved('naruto').tribute, GUILD.feastTribute + 7 * GUILD.tokenTribute);
    const after = session().guild.mine;
    const total = (g) => g.exp + Array.from({ length: g.level - 1 }, (_, i) => expNeed(i + 1)).reduce((a, b) => a + b, 0);
    assert.equal(total(after) - total(before), GUILD.feastExp + 7);
    await at(new Date(2026, 11, 19, 15, 20).getTime(), async () => { // thứ Bảy, đúng giờ
      for (let i = 0; i < 2; i += 1) c.send(C2S.GUILD_SIGN);
      await settle(c);
      const duties = lastBinary(c, S2C.GUILD_DUTIES);
      assert.deepEqual([duties.list(() => duties.int()), duties.int()], [[0, 1, 0], 1]);
      assert.equal(saved('naruto').tribute, GUILD.feastTribute + 7 * GUILD.tokenTribute + 2 * GUILD.signTribute, 'cuối tuần gấp đôi');
    });
    c.send(C2S.GUILD_INFO, { guid: '' });
    await settle(c);
    const info = lastJson(c, S2C.GUILD_INFO);
    assert.ok(info.members.some((m) => m.name === 'naruto' && m.ctb > 0) && info.members[0].post === POST.MASTER);
    c.send(C2S.GUILD_EXIT);
    await settle(c);
    assert.equal(count(c, S2C.GUILD_LEFT), 1);
    assert.equal(session().guild.mine, null);
  });

  it('lập bang tốn một triệu bạc; nhận người, đặt phó bang, đuổi người, nhường chức', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    const { silver } = saved('naruto');
    for (const name of ['x', 'Bang <b>', GUILDS[0], 'Bảy Đội', 'Lần Hai']) c.send(C2S.GUILD_CREATE, { name });
    await settle(c);
    assert.equal(silver - saved('naruto').silver, GUILD.createPrice);
    assert.deepEqual([lastJson(c, S2C.GUILD_MINE).name, lastJson(c, S2C.GUILD_MINE).post], ['Bảy Đội', POST.MASTER]);
    c.send(C2S.GUILD_APPLIES);
    await settle(c);
    const { applies } = lastJson(c, S2C.GUILD_APPLIES);
    assert.ok(applies.length >= 4);
    for (const { guid } of applies.slice(0, 3)) c.send(C2S.GUILD_PERMIT, { guid });
    c.send(C2S.GUILD_REJECT, { guid: applies[3].guid });
    for (const { guid } of applies.slice(0, 3)) c.send(C2S.GUILD_VICE_ADD, { guid });
    c.send(C2S.GUILD_VICE_REMOVE, { guid: applies[0].guid });
    c.send(C2S.GUILD_KICK, { guid: applies[2].guid });
    c.send(C2S.GUILD_NOTICE, { notice: 'Cùng cố gắng' });
    c.send(C2S.GUILD_EXIT);
    await settle(c);
    const { mine } = session().guild;
    assert.deepEqual([Object.keys(mine.members).length, mine.posts[applies[1].guid], mine.posts[applies[0].guid], mine.notice], [3, POST.VICE, undefined, 'Cùng cố gắng']);
    assert.ok(server.game.guilds.table().every(({ guild }) => guild.id === mine.id || !guild.members[applies[0].guid]), 'bot bỏ bang cũ');
    c.send(C2S.GUILD_MASTER, { guid: applies[1].guid });
    c.send(C2S.GUILD_KICK, { guid: applies[0].guid });
    c.send(C2S.GUILD_EXIT);
    await settle(c);
    assert.equal(session().guild.mine, null);
    assert.equal(server.game.guilds.get(mine.id).posts[applies[1].guid], POST.MASTER);
  });

  it('tổng đàn có cửa hàng cống hiến; rời bang thì phải ra khỏi tổng đàn', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    c.send(C2S.GUILD_HALL);
    await settle(c);
    assert.equal(session().place.key, 'town', 'chưa có bang');
    c.send(C2S.GUILD_CREATE, { name: 'Bảy Đội' });
    c.send(C2S.GUILD_HALL);
    await settle(c);
    assert.equal(session().place.key, 'guildHall');
    c.send(C2S.OPEN_SHOP, { fun: 'openpkgshop' });
    await settle(c);
    assert.deepEqual(lastJson(c, S2C.SHOP)?.lablenames, ['guild']);
    c.send(C2S.GUILD_EXIT);
    await settle(c);
    assert.equal(session().place.key, 'town');
  });

  it('bảng lực chiến và danh dự; thứ Hai nhận quà danh dự nếu đã vào bang đủ lâu', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    c.send(C2S.GUILD_POWERS);
    c.send(C2S.GUILD_HONORS);
    await settle(c);
    const powers = lastBinary(c, S2C.GUILD_POWERS);
    const rows = powers.list(() => [powers.str(), powers.int()]);
    assert.ok(rows.length === GUILDS.length && rows.every(([, p], i) => !i || p <= rows[i - 1][1]));
    const top = server.game.guilds.honorNow();
    assert.ok(top[0].honor > 0 && top[0].honor <= 30, 'thứ Tư: ba ngày, mỗi ngày nhiều nhất 10 điểm');
    server.game.guilds.apply(top[0].guild.id, session().character.id);
    assert.ok(server.game.guilds.accept(top[0].guild.id, session().character.id));
    assert.equal(session().guild.hasHonorPrize, false, 'vừa vào bang');
    await at(new Date(2026, 11, 28, 9).getTime(), async () => {
      const place = server.game.guilds.honorLastWeek().find((r) => r.guild.id === top[0].guild.id)?.place;
      assert.equal(session().guild.hasHonorPrize, Boolean(place && place <= 10));
      c.send(C2S.GUILD_HONOR_PRIZE);
      await settle(c);
      assert.equal(session().guild.hasHonorPrize, false);
    });
  });
});

describe('khu cấm địa', () => {
  it('bản đồ và quái đúng như bảng của game', () => {
    assert.deepEqual([zoneFoe(1, 0), zoneFoe(1, 6), zoneFoe(27, 6)], [210_001, 210_007, 210_267]);
    assert.deepEqual([zoneMapNo(1, 0), zoneMapNo(1, 6), zoneMapNo(2, 0), zoneMapNo(3, 1)], [742, 744, 749, 757]);
  });

  it('đi bảy khu, hạ boss thì có quà trong hộp thư, hôm sau lên bậc mới', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    c.send(C2S.ZONE_ENTER);
    await settle(c);
    assert.equal(session().place.key, 'town');
    c.send(C2S.GUILD_CREATE, { name: 'Bảy Đội' });
    c.send(C2S.ZONE_INFO);
    await settle(c);
    const info = lastBinary(c, S2C.ZONE_INFO);
    const [zone, hp] = info.ints(2);
    assert.ok(zone === 1 && hp >= 5000 && !info.bool());
    c.send(C2S.ZONE_ENTER);
    await settle(c);
    const s = session();
    assert.deepEqual([s.place.no, s.monsters.size], [zoneMapNo(1, 0), 1]);
    s.fight = ({ won }) => won({ redLoss: 0.5, turns: 5 });
    for (let step = 0; step < ZONE_MAPS.length; step += 1) {
      assert.equal(s.zone.state.step, step);
      const [monster] = s.monsters.values();
      s.zone.fight(monster);
      const guide = [...s.npcs.values()].at(-1);
      c.send(C2S.CLICK_NPC, { id: guide.uid, command: '@next' });
      await settle(c);
    }
    assert.deepEqual([s.zone.state.passed, s.zone.hasPrize, s.zone.state.hp], [true, true, hp - 7 * 450]);
    const { tribute } = saved('naruto');
    for (let i = 0; i < 2; i += 1) c.send(C2S.ZONE_PRIZE);
    s.team.inventory.add(server.game.data.items.get(ZONE.heal), 1);
    c.send(C2S.ZONE_HEAL);
    await settle(c);
    assert.deepEqual([saved('naruto').tribute - tribute, s.zone.hasPrize], [60, false]);
    const told = c.history.filter((m) => m.cmd === S2C.MESSAGE_BOX).map((m) => JSON.parse(m.body.toString())).filter((m) => m.title.startsWith('Khu cấm địa, bậc'));
    assert.equal(told.length, 1, 'mở thư thì kể ra trong đó có gì, đúng một lần');
    assert.match(told[0].tell, /Bạn vừa nhận được:<br>Bạc: \+[\d.]+<br>.*Cống hiến: \+60/);
    assert.equal(s.zone.state.hp, Math.min(10_000, hp - 7 * 450 + ZONE.healPart));
    await at(server.game.clock() + 86_400_000, async () => {
      c.send(C2S.ZONE_INFO);
      await settle(c);
      assert.deepEqual([s.zone.state.zone, s.zone.state.passed], [Math.min(2, server.game.data.zones), false]);
    });
  });

  it('trận cuối: boss của bảng ra trước rồi tới trùm, sức theo đội đang đánh, càng lên bậc càng khó', () => {
    const { game } = server;
    const { data, settings } = game;
    const { lords } = settings.get('guild');
    const own = lords[0].who;
    const at = (zone, strength, change = {}) => zoneLords(game, zone, { level: 60, strength }, lords.map((l) => ({ ...l, ...change })));
    const [first, lord] = at(1, 5);
    assert.deepEqual([first.data.id, lord.data.id, lord.data.talents], [zoneFoe(1, 6), fighterOf(own, data).record.id, []]);
    assert.ok(first.data.hp < lord.data.hp && lord.data.level === 60, 'cấp theo người đánh nếu cao hơn bảng');
    const [, stronger] = at(1, 50);
    const [, higher] = at(2, 5);
    assert.ok(stronger.data.hp > lord.data.hp * 5 && stronger.data.attack[0] > lord.data.attack[0] * 3, 'không có trần');
    assert.ok(higher.data.hp > lord.data.hp && higher.data.attack[0] > lord.data.attack[0]);
    const [, tuned] = at(1, 5, { who: `ninja:${MATE}`, hp: 2, attack: 0.5 });
    assert.deepEqual([tuned.data.appr, tuned.card, Math.round((tuned.data.hp / lord.data.hp) * 100)], [data.ninjas.get(MATE).appr, true, 200]);
  });

  it('không có hình của trùm thì boss của bảng đánh một mình; chiêu phản đòn không dùng ở đây', () => {
    const { game } = server;
    const { lords } = game.settings.get('guild');
    const { appr } = game.data.ninjas.get(5030); // không có hình
    const alone = zoneLords(game, 1, { level: 50, strength: 5 }, lords.map((l) => ({ ...l, who: 'ninja:5030' })));
    assert.deepEqual([game.art.canFight(appr), alone.length, alone[0].data.id], [false, 1, zoneFoe(1, 6)]);

    const boss = game.data.monsters.get(zoneFoe(1, 6));
    const id = boss.slots.find((s) => s > 0);
    const skill = game.data.skills.get(id);
    const { effects } = skill;
    const mirror = { id: 77, func: FUNC.REFLECT };
    game.data.buffs.set(77, mirror);
    skill.effects = [{ type: EFFECT.BUFF, buff: 77, value: 0.9, onEnemy: false }];
    try {
      const [{ data }] = zoneLords(game, 1, { level: 50, strength: 5 });
      assert.ok(!data.slots.includes(id) && data.slots.length === boss.slots.length);
    } finally {
      skill.effects = effects;
      game.data.buffs.delete(77);
    }
  });

  it('danh sách quà trong thư: mỗi món một dòng, nhiều quá thì hai món một dòng', () => {
    const items = Array.from({ length: 17 }, (_, i) => ({ item: { name: `Món ${i}` }, count: 1000 }));
    assert.deepEqual(listOf({ reward: { silver: 1_500_000, gold: 0 }, items: items.slice(0, 1) }), ['Bạc: +1.500.000', 'Món 0 x1.000']);
    assert.deepEqual([listOf({ items: items.slice(0, 16) }).length, listOf({ items }).length, listOf({ items })[0]], [16, 9, 'Món 0 x1.000 · Món 1 x1.000']);
  });
});
