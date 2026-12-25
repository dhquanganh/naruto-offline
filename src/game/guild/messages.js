import { BinaryWriter } from '../codec.js';
import { S2C } from '../commands.js';
import { expNeed, memberCap } from '../data/guilds.js';
import { writeAward } from '../messages.js';

/** Client tính bằng số 32 bit. */
const INT_MAX = 2_147_483_647;
const capped = (n) => Math.min(INT_MAX, Math.round(n));

/** Bang của người chơi, guild null là chưa có bang. */
export const myGuild = (guild, post = 0) => [S2C.GUILD_MINE, guild
  ? { guid: guild.id, name: guild.name, post, level: guild.level, exp: guild.exp, maxexp: expNeed(guild.level) || guild.exp || 1 }
  : { guid: '', name: '', post: 0, level: 0, exp: 0, maxexp: 1 }];
/** people: [{ key, name, level, appr, place, score, online, away, post, tribute }] */
export const guildInfo = ({ guild, power, place }, people) => [S2C.GUILD_INFO, {
  guid: guild.id, name: `${guild.name}(Lv.${guild.level})`, place, fightScore: String(capped(power)), notice: guild.notice, ctb: String(capped(people.reduce((sum, p) => sum + p.tribute, 0))),
  members: people.map((p) => ({ guid: p.key, name: p.name, level: p.level, appr: p.appr, place: p.place, score: capped(p.score), post: p.post, ctb: capped(p.tribute), loginTime: p.away, online: p.online })),
}];
export const guildApplies = (people) => [S2C.GUILD_APPLIES, { applies: people.map((p) => ({ guid: p.key, name: p.name, level: p.level, appr: p.appr, place: p.place, online: p.online })) }];
/** rows: [{ guild, power, place, master, applied }] */
export const guildList = (rows, page, hasNext) => [S2C.GUILD_LIST, {
  page, next: hasNext,
  guilds: rows.map(({ guild, power, place, master, applied }) => ({
    guid: guild.id, name: guild.name, level: guild.level, caption: master, place, fightScore: capped(power), memberCount: Object.keys(guild.members).length, maxMemberCount: memberCap(guild.level), applyed: applied,
  })),
}];
const about = (cmd) => (guid) => [cmd, { guid }];
export const applied = about(S2C.GUILD_APPLIED);
export const withdrawn = about(S2C.GUILD_WITHDRAWN);
export const accepted = about(S2C.GUILD_ACCEPTED);
export const rejected = about(S2C.GUILD_REJECTED);
export const removed = about(S2C.GUILD_REMOVED);
export const masterChanged = about(S2C.GUILD_MASTER);
export const viceAdded = about(S2C.GUILD_VICE_ADDED);
export const viceRemoved = about(S2C.GUILD_VICE_REMOVED);
export const left = () => [S2C.GUILD_LEFT, {}];
export const notice = (text) => [S2C.GUILD_NOTICE, { notice: text }];

/** signs: ba lần điểm danh trong ngày, 1 là đã điểm danh. feasts: số lần yến tiệc còn mở được. */
export const guildDuties = (signs, feasts) => [S2C.GUILD_DUTIES, new BinaryWriter().list(signs, (w, s) => w.int(s)).int(feasts).end()];

export const zoneInfo = ({ zone, hp, passed }) => [S2C.ZONE_INFO, new BinaryWriter().ints(zone, hp).bool(passed).end()];
export const zoneScene = (zone) => [S2C.ZONE_SCENE, new BinaryWriter().int(zone).end()];

export const guildPowers = (rows, mine) => [S2C.GUILD_POWERS, new BinaryWriter().list(rows, (w, r) => w.str(r.guild.name).int(capped(r.power))).ints(mine?.place ?? 0, capped(mine?.power ?? 0)).end()];
/** rows: [{ guild, honor, prize }] */
export const guildHonors = (rows, mine, { writeItem }) => [S2C.GUILD_HONORS,
  new BinaryWriter().list(rows, (w, r) => writeAward(w.str(r.guild.name).int(r.honor), r.prize.reward, r.prize.items, writeItem)).ints(mine?.place ?? 0, mine?.honor ?? 0).end()];
