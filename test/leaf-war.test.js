import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sql } from '../src/config/db.js';
import { C2S, S2C } from '../src/game/commands.js';
import { LEAF_WAR, LEAF_WAR_PRIZES, POWER_UP } from '../src/game/data/leaf-war.js';
import { Reader } from './game-client.js';
import { newPlayer, reloadWith, saved, server } from './game-player.js';

const settle = async (c) => { c.send(C2S.SKILL_INFO); await c.expect(S2C.SKILL_INFO); };
const session = (name = 'naruto') => server.game.players().find((s) => s.character.name === name);
const last = (c, cmd) => { const m = c.history.findLast((h) => h.cmd === cmd); return m && new Reader(m.body); };
const count = (c, cmd) => c.history.filter((h) => h.cmd === cmd).length;
const EVENING = new Date(2026, 11, 16, 21, 5).getTime();
const at = async (time, work) => { const { clock } = server.game; server.game.clock = () => time; try { return await work(); } finally { server.game.clock = clock; } };
const grown = (c, name = 'naruto') => reloadWith(c, name, () => sql('UPDATE characters SET level = 60, gold = 5000, arcana = 5000, vip_exp = 40000 WHERE name = ?').run(name));
const self = (c) => { const [best, streak, won, lost, power] = last(c, S2C.LEAF_WAR_SELF).ints(5); return { best, streak, won, lost, power }; };

describe('Đại chiến Làng Lá', () => {
  it('ngoài giờ thì Ibiki chỉ báo lịch; đúng giờ thì mở bảng, hai phe chia theo mức cấp', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    assert.match(session().leafWar.talk().tell, /21:00-21:30/);
    c.send(C2S.LEAF_WAR);
    await settle(c);
    assert.equal(last(c, S2C.LEAF_WAR), undefined);
    await at(EVENING, async () => {
      c = await reloadWith(c, 'naruto', () => {});
      await settle(c);
      assert.equal(last(c, S2C.LEAF_WAR_STATUS).bool(), true);
      assert.equal(session().leafWar.talk(), undefined);
      c.send(C2S.LEAF_WAR);
      await settle(c);
      const r = last(c, S2C.LEAF_WAR);
      const camp = () => r.list(() => { const [, from, to] = r.ints(3); return r.list(() => { const [, name] = [r.str(), r.str()]; const [, , level] = r.ints(4); return { name, ok: level >= from && level <= to }; }); }).flat();
      const [ours, theirs] = [camp(), camp()];
      assert.ok(ours.some((p) => p.name === 'naruto') && [...ours, ...theirs].every((p) => p.ok));
      assert.ok(ours.length + theirs.length > LEAF_WAR.bots / 2);
      assert.equal(r.int(), 25 * 60);
    });
  });

  it('thắng thì cộng chuỗi và giữ nguyên vết thương, thua thì mất chuỗi; cổ vũ tăng sức', async () => {
    let c = await newPlayer('naruto');
    c = await grown(c);
    await at(EVENING, async () => {
      c.send(C2S.LEAF_WAR);
      await settle(c);
      const s = session();
      s.leafWar.random = () => 0;
      const { arcana, gold } = s.character;
      c.send(C2S.LEAF_WAR_POWER, { type: 0 });
      c.send(C2S.LEAF_WAR_POWER, { type: 1 });
      await settle(c);
      assert.deepEqual([self(c).power, arcana - s.character.arcana, gold - s.character.gold], [2, LEAF_WAR_PRIZES.cheerArcana, LEAF_WAR_PRIZES.cheerGold]);
      const red = [];
      let result = 0;
      const hp = 40;
      s.fight = (f) => {
        red.push(f.red({ battleId: 1, hp: 1000, attack: [10], specialAttack: 5 }));
        const battle = { result, teams: { red: [{ id: 1, hp, maxHp: 100 }] } };
        f.spoils(battle);
        (result === 0 ? f.won : f.lost)(battle);
      };
      for (let i = 0; i < 3; i += 1) s.leafWar.fight();
      await settle(c);
      assert.deepEqual([self(c), red[1].startHp, red[0].startHp, red[0].attack[0]], [{ best: 3, streak: 3, won: 3, lost: 0, power: 2 }, 400, 1000, 10 + 2 * POWER_UP.attack]);
      result = 1;
      s.leafWar.fight();
      s.leafWar.fight();
      await settle(c);
      assert.deepEqual([self(c), red.at(-1).startHp], [{ best: 3, streak: 0, won: 3, lost: 2, power: 2 }, 1000], 'thua thì được chữa lành');
      assert.equal(count(c, S2C.LEAF_WAR_REPORT) >= 5, true);
      delete s.fight;
      c.send(C2S.LEAF_WAR_FIGHT);
      await settle(c);
      assert.ok(session().battle, 'đánh thật với một bot của phe kia');
    });
  });

  it('chưa đủ cấp thì không vào được', async () => {
    const c = await newPlayer('naruto');
    await at(EVENING, async () => {
      c.send(C2S.LEAF_WAR);
      c.send(C2S.LEAF_WAR_FIGHT);
      c.send(C2S.LEAF_WAR_POWER, { type: 0 });
      await settle(c);
      assert.deepEqual([last(c, S2C.LEAF_WAR), session().battle, saved('naruto').arcana > 0], [undefined, null, true]);
    });
  });
});
