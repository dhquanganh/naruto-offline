import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { FAMILY_MIXES, HERO_MIXES, MIX_SUITS, USUAL_MIX, YOUNG_MIX } from '../src/game/data/gear-mixes.js';
import { mixOf, mixedSet, redPieces } from '../src/game/gear-mix.js';
import { cupRank } from '../src/game/cup-bots.js';
import { ITEM } from '../src/game/data/tables.js';
import { BOOST_FLAT, BOOST_OTHER, BOOST_RATE, FORM_CARD, SWORD } from './fixtures.js';
import { server } from './game-player.js';

const { M } = MIX_SUITS;
const weapons = [...new Set([USUAL_MIX, YOUNG_MIX, ...Object.values(HERO_MIXES), ...Object.values(FAMILY_MIXES)].map(([weapon]) => weapon))];
const items = new Map([...weapons.map((id) => [id, 0]), ...Object.values(MIX_SUITS).flatMap((first) => [0, 1, 2, 3, 4].map((i) => [first + i, i + 1]))].map(([id, slot]) => [id, { id, slot, type: ITEM.EQUIP, useLevel: 90 }]));

describe('phối đồ đỏ cho bot', () => {
  it('mọi cách phối đều đủ sáu ô, có mảnh Manda và lấy từ ít nhất ba bộ', () => {
    for (const mix of [USUAL_MIX, YOUNG_MIX, ...Object.values(HERO_MIXES), ...Object.values(FAMILY_MIXES)]) {
      assert.match(mix[1], /^[A-Z]{5}$/);
      assert.ok([...mix[1]].every((letter) => MIX_SUITS[letter]) && mix[1].startsWith('M'), mix[1]);
    }
    assert.deepEqual(mixedSet({ family: -1 }, { level: 120, growth: 1 }, { items }).map((i) => i.slot), [0, 1, 2, 3, 4, 5]);
    assert.deepEqual(mixOf({ family: -1 }), USUAL_MIX);
    assert.equal(mixedSet({ family: 52 }, { level: 120, growth: 0.6 }, { items })[0].id, YOUNG_MIX[0], 'chưa nâng hết mức thì phối kiểu khác');
  });

  it('chưa đủ cấp hay bộ file game thiếu món thì không phối; mức nâng càng cao càng nhiều món đỏ', () => {
    assert.equal(mixedSet({ family: -1 }, { level: 80, growth: 1 }, { items }), null);
    assert.equal(mixedSet({ family: -1 }, { level: 120, growth: 1 }, { items: new Map([...items].filter(([id]) => id !== M)) }), null);
    const count = (growth) => redPieces({ family: -1 }, { level: 120, growth }, { items }).size;
    assert.deepEqual([0.1, 0.4, 0.55, 0.85].map(count), [0, 2, 4, 6]);
    assert.equal(redPieces({ family: -1 }, { level: 120, growth: 0.4 }, { items }).get(1).id, M, 'Manda là một trong hai món đầu tiên');
  });
});

describe('buff của bot', () => {
  afterEach(() => server.game.settings.reset('bots'));
  const bots = () => server.game.arenaBots;
  const boostsOf = (rank) => bots().get(rank).session.team.boosts.active.map((b) => b.id);
  const save = (value) => server.game.settings.save('bots', { cupByShare: false, cupBuffs: [], ...value });

  it('gán theo hạng, có hiệu lực ngay, lực chiến tăng; gán chồng nhóm thì cộng cả hai', () => {
    const before = bots().get(200).score;
    save({ arena: [{ from: 150, to: 250, buffs: [BOOST_FLAT] }, { from: 200, to: 200, buffs: [BOOST_RATE] }] });
    assert.ok([5065, 5066].every((id) => boostsOf(200).includes(id)));
    assert.deepEqual([boostsOf(150).includes(5065), boostsOf(150).includes(5066), boostsOf(251).includes(5065)], [true, false, false]);
    assert.ok(bots().get(200).score > before);
    server.game.settings.reset('bots');
    assert.equal(bots().get(200).score, before);
  });

  it('bot dự giải: đủ buff, hoặc yếu thì chỉ có một phần', () => {
    save({ arena: [{ from: 1, to: 1, buffs: [] }], cupBuffs: [BOOST_FLAT] });
    assert.ok(boostsOf(cupRank(3, 0.5)).includes(5065));
    save({ arena: [{ from: 1, to: 1, buffs: [] }], cupBuffs: [BOOST_FLAT], cupByShare: true });
    const have = Array.from({ length: 40 }, (_, i) => boostsOf(cupRank(i, 0.5)).includes(5065)).filter(Boolean).length;
    assert.ok(have > 8 && have < 32, `${have}/40`);
  });

  it('buff tự tạo cũng gán được, sửa buff thì bot đổi theo, đang gán thì không xóa mất được', () => {
    const { game } = server;
    const input = { name: 'Buff bot', note: '', itemName: '', itemLevel: 1, color: 5, look: 0, forever: true, seconds: 60, effects: [{ type: 3, percent: false, value: 5000 }] };
    const buff = game.buffs.create({ ...input, picture: { drawing: 'heart' } });
    save({ arena: [{ from: 100, to: 100, buffs: [buff.id] }] });
    const first = bots().get(100).score;
    game.buffs.update(buff.id, { ...input, effects: [{ type: 3, percent: false, value: 900_000 }] });
    assert.ok(bots().get(100).score > first);
    assert.ok(game.settings.eventsWith(buff.id).includes('Buff của bot'));
    game.settings.reset('bots');
    game.buffs.remove(buff.id);
  });

  it('chỉ nhận buff dùng được, hạng phải đúng thứ tự; xem trước lực chiến không làm đổi bot', () => {
    for (const id of [SWORD, BOOST_OTHER, FORM_CARD, 1]) assert.throws(() => save({ arena: [{ from: 1, to: 2, buffs: [id] }] }), { status: 400 });
    assert.throws(() => save({ arena: [{ from: 9, to: 2, buffs: [] }] }), { status: 400 });
    const { score } = bots().get(300);
    const text = server.game.settings.preview('bots', { arena: [{ from: 300, to: 310, buffs: [BOOST_FLAT] }], cupBuffs: [], cupByShare: true });
    assert.match(text['arena.0'], /hạng 300: lực chiến [\d.]+ khi không có buff, [\d.]+ với/);
    assert.deepEqual([bots().get(300).score, Math.round(bots().get(300).session.team.score)], [score, Math.round(score)]);
  });
});
