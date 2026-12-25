import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { EVENT_COINS, ELITE_MATE, MATE, MATE_CARD, MATE_NEXT, MATE_PLUS, SCROLL, VETERAN } from './fixtures.js';
import { readAllFighters, readBattle, readCatalog, readFormationInfo, readPacket, readPlayerPart, readRecruits, readRole, readTaskUpdate } from './game-client.js';
import { findByOwner, giveAllNinjas } from '../src/services/character.service.js';
import { cell, newPlayer, reloadWith, saved, server, toTraining, win } from './game-player.js';

const change = (values) => (id) =>
  sql(`UPDATE characters SET ${Object.keys(values).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(values), id);
const giveItem = (id, item, count) => sql('INSERT INTO items (character_id, item_id, count) VALUES (?, ?, ?)').run(id, item, count);

const fighters = async (c) => readAllFighters(await c.expect(S2C.ALL_FIGHTERS));
const formation = async (c) => readFormationInfo(await c.expect(S2C.FORMATION)).map((p) => p.id);
const recruits = async (c) => {
  c.send(C2S.RECRUIT_LIST);
  return readRecruits(await c.expect(S2C.RECRUIT_LIST));
};
/** Gửi một yêu cầu không hợp lệ: server không được trả lời gì. */
async function ignored(c, cmd, data) {
  c.history.length = 0;
  c.send(cmd, data);
  c.send(C2S.MOVE, cell(0, 5));
  await c.expect(S2C.OBJECT_ADJUST);
  assert.deepEqual(c.history.map((m) => m.cmd), [S2C.OBJECT_ADJUST]);
}

describe('kỹ năng', () => {
  const skills = async (c) => {
    c.send(C2S.SKILL_INFO);
    return c.json(S2C.SKILL_INFO);
  };

  it('bảng Kỹ năng có đủ dữ liệu client cần', async () => {
    const c = await newPlayer('naruto');
    const info = await skills(c);
    assert.deepEqual(info.skills.map((s) => [s.skillid, s.opened, s.openLevel, s.skill.level]), [[1000, true, 1, 1], [1010, true, 1, 1], [1020, false, 5, 0], [1030, false, 10, 0]]);
    for (const { skill } of [...info.skills, ...info.uniques]) {
      const now = skill.sp[skill.level];
      assert.deepEqual([now.level, now.ep.length, now.ep.every((e) => e.type > 0 && e.count > 0)], [skill.level, 7, true]);
    }
    assert.equal(info.uniques.length, 6);
    assert.deepEqual([info.uniques[0].opened, info.usedUniques], [false, []]);
  });

  it('mở từng điểm theo thứ tự, đủ 7 điểm thì lên cấp; chỉ số cả đội tăng', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', change({ level: 20, arcana: 5000 }));
    const [before] = readRole(c.role).fighters;
    await ignored(c, C2S.OPEN_SKILL_NODE, { fid: 0, sl: 2, unique: false });
    await ignored(c, C2S.UPGRADE_SKILL, { fid: 0, unique: false });
    await ignored(c, C2S.OPEN_SKILL_NODE, { fid: 9, sl: 1, unique: false });
    for (let node = 1; node <= 7; node += 1) {
      c.send(C2S.OPEN_SKILL_NODE, { fid: 0, sl: node, unique: false });
      const [main] = await fighters(c);
      assert.ok(node > 1 || main.hp > before.hp);
      assert.equal((await c.json(S2C.SKILL_INFO)).skills[0].skill.sl, node);
    }
    await ignored(c, C2S.OPEN_SKILL_NODE, { fid: 0, sl: 8, unique: false });
    c.send(C2S.UPGRADE_SKILL, { fid: 0, unique: false });
    const [skill] = (await c.json(S2C.SKILL_INFO)).skills;
    assert.deepEqual([skill.skillid, skill.nextSkillId, skill.skill.level, skill.skill.sl], [1001, 1002, 2, 0]);
    assert.ok(saved('naruto').arcana < 5000);

    // Kỹ năng mới dùng được ngay trong trận, và còn nguyên khi vào lại.
    await toTraining(c);
    c.send(C2S.MOVE_END, cell(9, 6));
    const { red } = await win(c, 1000);
    assert.equal(red[0].skills[0].id, 1001);
    c = await reloadWith(c, 'naruto', () => {});
    assert.equal((await skills(c)).skills[0].skill.level, 2);
  });

  it('thiếu bí kỹ, chưa đủ cấp thì không mở được', async () => {
    let c = await newPlayer('naruto');
    await ignored(c, C2S.OPEN_SKILL_NODE, { fid: 2, sl: 1, unique: false });
    c = await reloadWith(c, 'naruto', change({ arcana: 0 }));
    await ignored(c, C2S.OPEN_SKILL_NODE, { fid: 0, sl: 1, unique: false });
  });

  it('cấm thuật: kích hoạt, mang vào trận, dùng trong trận', async () => {
    let c = await newPlayer('naruto');
    c = await reloadWith(c, 'naruto', change({ level: 30, arcana: 5000 }));
    c.send(C2S.EQUIP_ART, { fid: 0, skillIdx: 1 });
    assert.deepEqual((await c.json(S2C.SKILL_INFO)).usedUniques, [0, 0], 'chưa kích hoạt thì chưa mang được');
    for (let node = 1; node <= 7; node += 1) c.send(C2S.OPEN_SKILL_NODE, { fid: 0, sl: node, unique: true });
    c.send(C2S.UPGRADE_SKILL, { fid: 0, unique: true });
    c.send(C2S.EQUIP_ART, { fid: 1, skillIdx: 1 });
    let info;
    do info = await c.json(S2C.SKILL_INFO);
    while (!info.usedUniques.some(Boolean));
    assert.deepEqual(info.usedUniques, [0, 200_001]);

    await toTraining(c);
    c.send(C2S.MOVE_END, cell(9, 6));
    c.send(C2S.BATTLE_REQUEST, { id: 1000 });
    const { start } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.deepEqual(start.players[0].arts.map((a) => a.id), [200_001]);
    c.send(C2S.BATTLE_USE_ART, { idx: 0 });
    assert.deepEqual(readBattle(await c.expect(S2C.BATTLE_DATA)).launchArt, { isRed: true, art: 200_001 });
    c.send(C2S.BATTLE_USE_ART, { idx: 0 });
    assert.equal(readBattle(await c.expect(S2C.BATTLE_DATA)).launchArt.art, 0);
    c.send(C2S.BATTLE_NEXT_ROUND, { cycle: 0 });
    const { round, result } = readBattle(await c.expect(S2C.BATTLE_DATA));
    assert.ok(round[0].isRed ? round[0].art.id === 200_001 : !result);
  });
});

describe('đồng đội', () => {
  /** Người chơi đã đủ điều kiện chiêu mộ đồng đội đầu tiên. */
  async function ready() {
    const c = await newPlayer('naruto');
    return reloadWith(c, 'naruto', (id) => {
      change({ level: 12, silver: 5000, cards: 50, fame: 1000 })(id);
      giveItem(id, MATE_CARD, 3);
      giveItem(id, SCROLL, 1);
    });
  }

  it('danh sách chỉ có người đủ hình và chưa có', async () => {
    const c = await ready();
    const { counts, ninjas } = await recruits(c);
    assert.deepEqual(counts, [0, 0, 0, 0]);
    assert.deepEqual(ninjas.map((n) => [n.id, n.owned]), [[1, true], [MATE, false], [ELITE_MATE, false], [VETERAN, false]]);
    assert.deepEqual(readPacket(c.history.find((m) => m.cmd === S2C.PACKET_INFO).body).filter((i) => !EVENT_COINS.includes(i.id)).map((i) => [i.type, i.id, i.count]), [[6, 259001, 1], [3, MATE_CARD, 3], [6, SCROLL, 1]]);
  });

  it('người đòi phải có đồng đội khác vẫn hiện, và chỉ nhận khi đủ; bậc cao hơn cũng được tính', async () => {
    let c = await newPlayer('naruto');
    const own = (ninja) => (id) => {
      change({ level: 20 })(id);
      sql('DELETE FROM character_ninjas').run();
      if (ninja) sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, ninja);
      sql('DELETE FROM items').run();
      giveItem(id, 90_099, 3);
    };
    c = await reloadWith(c, 'naruto', own(null));
    assert.ok((await recruits(c)).ninjas.some((n) => n.id === VETERAN && !n.owned));
    await ignored(c, C2S.RECRUIT, { fightid: VETERAN, buytype: 0 });
    c = await reloadWith(c, 'naruto', own(MATE_NEXT));
    c.send(C2S.RECRUIT, { fightid: VETERAN, buytype: 0 });
    assert.deepEqual((await fighters(c)).map((f) => f.id), [1, MATE_NEXT, VETERAN]);
  });

  it('cho đủ mọi nhẫn giả để thử nghiệm: giữ bậc đang có, chạy lại không thêm trùng', async () => {
    let c = await newPlayer('naruto');
    const character = () => findByOwner(saved('naruto').owner_id);
    c = await reloadWith(c, 'naruto', (id) => {
      sql('INSERT INTO character_ninjas VALUES (?, ?)').run(id, MATE_NEXT);
      assert.equal(giveAllNinjas(character(), server.game.recruitable), 2);
      assert.equal(giveAllNinjas(character(), server.game.recruitable), 0);
    });
    assert.deepEqual(readRole(c.role).fighters.map((f) => f.id), [1, ELITE_MATE, VETERAN, MATE_NEXT]);
  });

  it('chiêu mộ: trừ tiền và thẻ, tự vào đội, đánh cùng', async () => {
    let c = await ready();
    c.send(C2S.RECRUIT, { fightid: MATE, buytype: 0 });
    const { item } = await c.json(S2C.ITEM_CHANGED);
    assert.deepEqual([item.id, item.c, item.pos], [MATE_CARD, 1, -1]);
    assert.deepEqual((await fighters(c)).map((f) => [f.id, f.name]), [[1, 'naruto'], [MATE, 'Đồng đội']]);
    assert.equal(readPlayerPart(await c.expect(S2C.PLAYER_PART)).silver, '4000');
    const { counts, ninjas } = readRecruits(await c.expect(S2C.RECRUIT_LIST));
    assert.deepEqual([counts[0], ninjas.find((n) => n.id === MATE)], [1, { school: 0, id: MATE, owned: true, skills: [{ id: 1000, level: 1 }, { id: 1010, level: 1 }, { id: 900, level: 0 }], next: MATE_PLUS, unlocked: true }]);
    const catalog = readCatalog(c.history.findLast((m) => m.cmd === S2C.NINJA_CATALOG).body);
    assert.deepEqual(catalog.map((n) => n.id), [MATE, MATE_PLUS, ELITE_MATE, VETERAN], 'có cả dạng kế tiếp để client hiện điều kiện thăng cấp');
    assert.equal((await c.json(S2C.RECRUIT_RESULT)).rst, 0);
    assert.deepEqual(await formation(c), [1, MATE, 0]);
    await c.expect(S2C.FORMATION_SET);
    await ignored(c, C2S.RECRUIT, { fightid: MATE, buytype: 0 });

    await toTraining(c);
    c.send(C2S.MOVE_END, cell(9, 6));
    const { red } = await win(c, 1000);
    assert.deepEqual(red.map((f) => [f.id, f.name, f.level]), [[1, 'naruto', 12], [MATE, 'Đồng đội', 12]]);
    c = await reloadWith(c, 'naruto', () => {});
    const role = readRole(c.role);
    assert.deepEqual([role.fighters.length, role.formation.map((p) => p.id)], [2, [1, MATE, 0]]);
  });

  it('thiếu điều kiện thì không chiêu mộ được, kể cả khi client gửi thẳng', async () => {
    const c = await newPlayer('naruto');
    for (const fightid of [MATE, MATE_NEXT, ELITE_MATE, 5030, 1, 424242]) await ignored(c, C2S.RECRUIT, { fightid, buytype: 0 });
    await ignored(c, C2S.UPGRADE_NINJA, { fightid: MATE });
  });

  it('thăng cấp: thay người cũ, giữ chỗ trong đội hình', async () => {
    const c = await ready();
    c.send(C2S.RECRUIT, { fightid: MATE, buytype: 0 });
    await c.expect(S2C.FORMATION_SET);
    c.send(C2S.UPGRADE_NINJA, { fightid: MATE });
    const list = await fighters(c);
    assert.deepEqual(list.map((f) => f.id), [1, MATE_PLUS]);
    assert.deepEqual(await formation(c), [1, MATE_PLUS, 0]);
    const { cards, fame } = saved('naruto');
    assert.deepEqual([cards, fame], [45, 600]);
    assert.deepEqual((await recruits(c)).ninjas.map((n) => n.id), [1, MATE_PLUS, ELITE_MATE, VETERAN], 'không chiêu mộ lại được dạng cũ');
    await ignored(c, C2S.UPGRADE_NINJA, { fightid: MATE_PLUS });
  });

  it('xếp đội hình: đổi chỗ, cho nghỉ, nhân vật chính luôn ra trận', async () => {
    const c = await ready();
    c.send(C2S.RECRUIT, { fightid: MATE, buytype: 0 });
    assert.deepEqual(await formation(c), [1, MATE, 0]);
    const steps = [
      [C2S.SET_FORMATION, { fightid: MATE, pos: 0 }, [MATE, 1, 0]],
      [C2S.SET_FORMATION, { fightid: 1, pos: 2 }, [MATE, 0, 1]],
      [C2S.UNSET_FORMATION, { fightid: MATE, pos: 0 }, [0, 0, 1]],
      [C2S.SET_FORMATION, { fightid: MATE, pos: 2 }, [1, 0, MATE]],
    ];
    for (const [cmd, data, expected] of steps) {
      c.send(cmd, data);
      assert.deepEqual(await formation(c), expected);
    }
    await c.expect(S2C.FORMATION_SET);
    await ignored(c, C2S.UNSET_FORMATION, { fightid: 1, pos: 0 });
    await ignored(c, C2S.SET_FORMATION, { fightid: 777, pos: 0 });
    await ignored(c, C2S.SET_FORMATION, { fightid: MATE, pos: 3 });
  });

  it('nhiệm vụ hướng dẫn xong khi cộng điểm kỹ năng và khi chiêu mộ', async () => {
    let c = await ready();
    c = await reloadWith(c, 'naruto', (id) => {
      for (const q of [5, 7]) sql('INSERT INTO character_quests VALUES (?, ?, 0, 1)').run(id, q);
    });
    c.send(C2S.OPEN_SKILL_NODE, { fid: 0, sl: 1, unique: false });
    assert.equal(readTaskUpdate(await c.expect(S2C.UPDATE_TASK)).id, 9101);
    c.send(C2S.RECRUIT, { fightid: MATE, buytype: 0 });
    assert.equal(readTaskUpdate(await c.expect(S2C.UPDATE_TASK)).id, 9102);
  });
});
