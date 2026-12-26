import net from 'node:net';
import { inflateSync } from 'node:zlib';
import { S2C } from '../src/game/commands.js';

/** Client giả: đọc gói tin theo đúng cách client Flash đọc. */
export class GameClient {
  #buffer = Buffer.alloc(0);
  #waiting = [];
  inbox = [];
  history = []; // mọi gói đã nhận, kể cả gói expect() đã bỏ qua

  static async connect(port) {
    const client = new GameClient();
    client.socket = net.connect(port, '127.0.0.1');
    client.closed = new Promise((resolve) => client.socket.on('close', resolve));
    client.socket.on('error', () => {});
    client.socket.on('data', (d) => client.#onData(d));
    await new Promise((resolve) => client.socket.on('connect', resolve));
    return client;
  }

  #onData(chunk) {
    this.#buffer = Buffer.concat([this.#buffer, chunk]);
    while (this.#buffer.length >= 5 && this.#buffer.length >= this.#buffer.readInt16LE(2)) {
      const length = this.#buffer.readInt16LE(2);
      const body = this.#buffer.subarray(5, length);
      const packet = { cmd: this.#buffer.readInt16LE(0), body: this.#buffer[4] ? inflateSync(body) : body };
      if (!isAchievement(packet)) this.inbox.push(packet);
      this.history.push(packet);
      this.#buffer = this.#buffer.subarray(length);
    }
    this.#waiting = this.#waiting.filter((w) => !w());
  }

  send(cmd, data) {
    const body = data === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(data));
    const head = Buffer.alloc(4);
    head.writeInt16LE(cmd, 0);
    head.writeInt16LE(body.length + 4, 2);
    this.socket.write(Buffer.concat([head, body]));
  }

  /** Lấy gói đầu tiên có mã này, bỏ qua các gói đến trước nó. */
  expect(cmd) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Không nhận được gói ${cmd}; đã nhận ${this.inbox.map((m) => m.cmd)}`)), 3000);
      const check = () => {
        const i = this.inbox.findIndex((m) => m.cmd === cmd);
        if (i < 0) return false;
        const [found] = this.inbox.splice(0, i + 1).slice(-1);
        clearTimeout(timer);
        resolve(found.body);
        return true;
      };
      if (!check()) this.#waiting.push(check);
    });
  }

  /**
   * Chờ server xử lý xong mọi lệnh đã gửi. Lệnh hỏi kỹ năng được trả lời sau cùng nên dùng làm mốc; câu trả lời đó bỏ đi,
   * các gói tới trước nó vẫn nằm nguyên trong inbox và history.
   */
  async settle({ ask, answer }) {
    const from = this.history.length;
    this.send(ask);
    const deadline = Date.now() + 3000;
    let mark;
    while (!(mark = this.history.slice(from).find((m) => m.cmd === answer))) {
      if (Date.now() > deadline) throw new Error('server không trả lời');
      await new Promise((resolve) => { setTimeout(resolve, 2); });
    }
    for (const list of [this.inbox, this.history]) list.splice(list.indexOf(mark), 1);
  }

  json = async (cmd) => JSON.parse((await this.expect(cmd)).toString());
  close = () => { this.socket.destroy(); return this.closed; };
}

/** Thành tựu đổi tiến độ lúc nào cũng có thể, nên không xếp hàng chung với nhiệm vụ; muốn xem thì tìm trong history. */
const ACHIEVEMENT_TASKS = 900_000;
function isAchievement({ cmd, body }) {
  if (cmd === S2C.DELETE_TASK) return JSON.parse(body.toString()).id > ACHIEVEMENT_TASKS;
  return [S2C.ADD_TASK, S2C.UPDATE_TASK].includes(cmd) && body.readInt32LE(0) > ACHIEVEMENT_TASKS;
}

/** Đọc nhị phân, và báo lỗi nếu thiếu hoặc thừa byte. */
export class Reader {
  constructor(buffer) { this.b = buffer; this.o = 0; }
  int() { this.o += 4; return this.b.readInt32LE(this.o - 4); }
  ushort() { this.o += 2; return this.b.readUInt16LE(this.o - 2); }
  byte() { this.o += 1; return this.b.readInt8(this.o - 1); }
  bool() { return this.byte() !== 0; }
  float() { this.o += 4; return this.b.readFloatLE(this.o - 4); }
  str() { const n = this.int(); this.o += n; return this.b.toString('utf8', this.o - n, this.o); }
  list(read) { return Array.from({ length: this.int() }, () => read(this)); }
  ints(n) { return Array.from({ length: n }, () => this.int()); }
  end() { if (this.o !== this.b.length) throw new Error(`Còn thừa ${this.b.length - this.o} byte`); }
}

const readStates = (r) => r.list(() => ({ key: r.int(), type: r.int(), state: r.int(), goal: r.int() }));

/** Giống TaskObjParse trong client. */
function readTask(r) {
  const t = { id: r.int(), kind: r.int(), name: r.str() };
  r.ints(3);
  r.bool();
  Object.assign(t, { desc: r.str(), trace: r.str() });
  r.str();
  r.bool();
  r.ints(2);
  t.states = readStates(r);
  [t.exp, t.gold, t.silver] = r.ints(11);
  t.items = r.list(() => ({ ...readItem(r), total: r.int() }));
  r.bool();
  r.ints(11);
  return t;
}
const whole = (read) => (buffer) => {
  const r = new Reader(buffer);
  const value = read(r);
  r.end();
  return value;
};
/** Danh sách nhiệm vụ, không kể thành tựu. */
export const readTaskList = whole((r) => r.list(() => readTask(r)).filter((t) => t.id < ACHIEVEMENT_TASKS));
export const readNewTask = whole(readTask);
export const readTaskUpdate = whole((r) => ({ id: r.int(), states: readStates(r), afterFight: r.bool() }));

/** Giống SceneObjectAppearSrvPtl. */
export const readObject = whole((r) => {
  const o = { uid: r.int(), name: r.str(), type: r.byte(), dir: r.byte(), x: r.int(), y: r.int(), appr: r.int() };
  r.int();
  r.bool();
  const [, , status] = r.ints(3);
  if (o.type === 1) {
    r.bool();
    o.buffs = r.list(() => {
      const [id, kind, icon, location, m] = r.ints(9);
      r.bool();
      r.ints(2);
      r.str();
      return { id, kind, icon, location, m, effects: r.list(() => [r.int(), r.float()]), shown: r.bool() };
    });
    Object.assign(o, { busy: status === 1, level: r.int(), pet: r.bool() ? { name: r.str(), ids: r.ints(3) } : null });
    r.str();
    r.int();
    return o;
  }
  o.id = r.int();
  if (o.type === 2) Object.assign(o, { reach: r.int(), effect: r.int(), notice: r.bool(), interactive: r.bool() });
  return o;
});

/** Giống FighterProperty và PlayerFighter trong client. */
/** Giống FighterBamen.parseBinary: số cổng còn mở được, rồi tám cổng. */
const readGates = (r) => ({
  left: r.int(),
  gates: r.list(() => {
    const [pos, rank, exp, need, shards, type, value, state, , next, flame] = r.ints(11);
    return { pos, rank, exp, need, shards, type, value, state, next, flame };
  }),
});
const readNinja = (r) => {
  const f = { id: r.int(), name: r.str(), appr: r.int(), hp: r.int(), chakra: r.int(), school: r.int(), speed: r.int() };
  r.ints(4);
  [f.defense, f.attack, , , , , f.specialDefense, f.specialAttack] = r.ints(8);
  r.ints(7 + 2);
  if (r.bool()) throw new Error('chưa hỗ trợ hồn');
  f.foster = r.ints(4);
  f.gates = readGates(r);
  Object.assign(f, { talents: r.list(() => r.int()), skills: r.list(() => r.int()), pet: r.str() });
  [f.petKind, f.petLevel] = r.ints(3); // rồi tới số ô ràng buộc
  f.bonds = r.list(() => ({ use: r.int(), id: r.int() }));
  return f;
};
/** Giống PlayerFighter: chỉ số rồi tới các ô trang bị (null là ô trống). */
const readMember = (r) => ({ ...readNinja(r), equips: r.list(() => (r.bool() ? null : readItem(r))) });
const readFormation = (r) => r.list(() => ({ pos: r.int(), id: r.int() }));
export const readAllFighters = whole((r) => r.list(() => readMember(r)));
export const readGatesChange = whole((r) => ({ id: r.int(), ...readGates(r) }));
export const readFighterChange = whole(readNinja);
export const readFormationInfo = whole(readFormation);

/** Phần đầu chung của RoleInfoSrvPtl và PlayerPartSrvPtl. */
const readPart = (r, withGuid) => {
  const role = { name: r.str(), ...(withGuid && { guid: r.str() }), title: r.str(), school: r.int(), sex: r.int(), vip: r.int(), gold: r.int(), silver: r.str() };
  [, role.fame, role.arcana] = r.ints(17);
  r.bool();
  Object.assign(role, { appr: r.int(), level: r.int(), exp: r.str(), maxExp: r.str() });
  r.ints(2);
  r.bool();
  role.cards = r.ints(7)[5];
  return role;
};
export const readRole = whole((r) => ({ ...readPart(r, true), fighters: r.list(() => readMember(r)), formation: readFormation(r) }));
export const readPlayerPart = whole((r) => readPart(r, false));

/** Giống ItemFactory.CreateItemByBinary và parseBinary của từng loại vật phẩm. */
export function readItem(r) {
  const [type, pos, id] = r.ints(3);
  const item = { type, pos, id, guid: r.str() };
  [item.color, item.icon, item.price, item.sellType, item.count, item.maxStack] = r.ints(6);
  r.list(() => r.int());
  r.list(() => r.str());
  if (type === 3) r.list(() => r.str());
  else if (type === 6) item.useLevel = r.int();
  else if (type === 10) item.product = readItem(r);
  else if (type === 1) {
    [item.useLevel, item.slot, item.level, item.cost, item.quality] = r.ints(5);
    item.props = r.list(() => ({ type: r.int(), base: r.int(), count: r.int(), next: r.int() }));
    if (r.bool()) item.suit = { name: r.str(), items: r.list(() => r.int()), tips: r.list(() => ({ count: r.int(), talent: r.int(), effect: r.int() })) };
    item.gems = r.list(() => r.int());
  } else if (type === 4) {
    item.materials = r.list(() => ({ id: r.int(), icon: r.int(), color: r.int(), name: r.str(), count: r.int() }));
    [item.useLevel, item.productType] = r.ints(2);
    r.int();
    r.list(() => r.ints(4));
  } else if (type === 5) {
    item.boost = r.int();
    r.ints(10);
    r.str();
    item.effects = r.list(() => ({ type: r.int(), value: r.float() }));
    r.int();
  } else if (type === 7) {
    r.str();
    r.str();
    r.ints(2);
  } else if (type === 8) r.ints(3);
  else if (type === 9) r.ints(2);
  else if (type !== 11) throw new Error(`loại vật phẩm lạ ${type}`);
  return item;
}
/** Giống CommonAward.parserBinary. */
export function readAward(r) {
  const award = { exp: r.int(), gold: r.int(), silver: r.str() };
  [, award.fame, award.arcana] = r.ints(3);
  r.ints(14);
  award.items = r.list(() => ({ ...readItem(r), total: r.int() }));
  [award.cards] = r.ints(2);
  return award;
}
/** Giống BigMapPoint.parseBinary và DuplicateInfo.paresBinary. */
export const readWorldPoint = whole((r) => {
  const p = { seq: r.int(), mapNo: r.int(), name: r.str(), desc: r.str(), x: r.int(), y: r.int(), icon: r.int(), isChapter: r.bool(), open: r.bool() };
  if (!p.isChapter) return p;
  p.claimed = r.int();
  p.stages = r.list(() => {
    const s = { id: r.int(), name: r.str(), desc: r.str() };
    r.str();
    r.int();
    Object.assign(s, { dupId: r.int(), open: r.bool(), stars: r.int(), maps: r.list(() => r.int()) });
    s.foes = r.list(() => ({ name: r.str(), level: r.int(), count: r.int(), id: r.int() }));
    s.drops = r.list(() => readItem(r));
    return s;
  });
  p.prizes = r.list(() => ({ stars: r.int(), award: readAward(r) }));
  return p;
});
/** Giống PassRankInfoReturnSrvPtl. */
export const readChapterRank = whole((r) => {
  const rank = { seq: r.int(), players: r.list(() => ({ id: r.str(), name: r.str(), school: r.int(), level: r.int(), time: r.int(), appr: r.int() })) };
  rank.state = r.int();
  rank.items = readAward(r).items;
  [rank.mine, rank.time] = r.ints(2);
  return rank;
});
/** Giống EliteSrvPtl và EliteDuplicate.parseBinary. slots: số ô client phải vẽ cho phần thưởng. */
const CURRENCIES = ['exp', 'gold', 'silver', 'fame', 'arcana', 'cards'];
function readPrize(r) {
  const award = readAward(r);
  return { award, slots: award.items.length + CURRENCIES.filter((key) => award[key]).length, taken: r.bool() };
}
export const readElites = whole((r) => {
  const elites = r.list(() => {
    const e = { id: r.int(), name: r.str(), passed: r.bool(), done: r.bool(), open: r.bool() };
    [e.level, e.background, e.resets] = r.ints(3);
    e.foes = r.list(() => ({ id: r.int(), state: r.int() }));
    e.prizes = r.list(() => readPrize(r));
    e.seq = r.int();
    e.passPrize = readPrize(r);
    return Object.assign(e, { canSweep: r.bool(), left: r.int() });
  });
  return { elites, resets: r.int() };
});
/** Giống ToCntSdEliteMessage. */
export const readEliteSweep = whole((r) => ({
  id: r.int(), left: r.int(), seconds: r.int(), round: r.int(), next: { id: r.int(), left: r.int(), name: r.str() },
}));
/** Câu báo ngắn hoặc thư, theo SystemNoticePtl. */
export const readSystemMessage = whole((r) => {
  const [type, index] = [r.int(), r.int(), r.int()];
  return { type, index, param: r.list(() => r.str()), items: r.list(() => readItem(r)) };
});
export const readGuidItem = whole((r) => ({ guid: r.str(), item: readItem(r) }));
/** Giống ReqShowRecipeItemUISrvPtl. */
export const readForge = whole((r) => {
  const guid = r.str();
  r.ints(2);
  r.str();
  r.ints(17);
  const materials = r.list(() => ({ item: readItem(r), count: r.int() }));
  r.ints(2);
  const [base, plain, keepLevel, keepQuality, keepBoth] = Array.from({ length: 5 }, () => readItem(r));
  return { guid, materials, base, plain, keepLevel, keepQuality, keepBoth };
});
export const readStore = whole((r) => {
  r.ints(2);
  return r.list(() => readItem(r));
});
export const readPacket = whole((r) => {
  r.ints(2);
  r.bool();
  return r.list(() => readItem(r));
});

/** Giống RecuritInfo.parse. */
const readRecruit = (r) => {
  const n = { id: r.int(), owned: r.int() === 0 };
  r.int();
  r.bool();
  n.skills = r.list(() => ({ id: r.int(), level: r.int() }));
  r.bool();
  n.next = r.int();
  n.unlocked = r.bool();
  return n;
};
export const readCatalog = whole((r) => r.list(() => readRecruit(r)));

/** Giống BuzhenSrvPtl. */
export const readRecruits = whole((r) => {
  const counts = r.ints(4);
  const ninjas = [0, 1, 2].flatMap((school) => r.list(() => ({ school, ...readRecruit(r) })));
  r.ints(3);
  return { counts, ninjas };
});

const readFighter = (r) => {
  const f = { id: r.int(), school: r.int(), slot: r.int(), name: r.str(), appr: r.int(), hp: r.int(), maxHp: r.int(), level: r.int(), speed: r.int(), energy: r.int() };
  r.ints(15);
  f.guid = r.str();
  f.capacity = r.int();
  f.skills = r.list(() => ({ id: r.int(), name: r.str(), action: r.int(), icon: r.int(), cost: r.int(), tips: r.str(), cd: r.int(), index: r.int(), active: r.bool(), qte: r.bool() }));
  if (r.bool()) f.pet = { id: r.int(), name: r.str(), level: r.int(), appr: r.int(), props: r.list(() => r.ints(2)) };
  return f;
};
const readFeedback = (r) => {
  const f = { type: r.int() };
  if (f.type === 0) Object.assign(f, { damage: r.int(), action: r.int(), effect: r.int(), crit: r.bool(), blocked: r.bool() });
  else if (f.type === 3) Object.assign(f, { effect: r.int(), energy: r.int() });
  else if (f.type === 4) Object.assign(f, { buff: r.int(), icon: r.int(), at: r.int(), rounds: r.int(), chance: r.int(), value: r.float(), effect: r.int() });
  else if (f.type === 2) Object.assign(f, { effect: r.int(), hp: r.int() });
  else if (f.type === 5) f.buff = r.int();
  else if (f.type === 6) Object.assign(f, { skill: r.int(), name: r.str(), action: r.int(), after: r.int() });
  else if (f.type === 7) Object.assign(f, { absorbed: r.int(), effect: r.int() });
  else if (f.type === 8 || f.type === 9 || f.type === 10) Object.assign(f, { hp: r.int(), effect: r.int() });
  else if (f.type === 12) f.skill = r.int();
  else if (f.type !== 1) throw new Error(`phản hồi lạ ${f.type}`);
  return f;
};
const readRound = (r) => {
  if (r.int() || r.int()) throw new Error('không mong đợi vật phẩm');
  return r.list(() => {
    const t = { isRed: r.bool() };
    t.begin = r.list(() => ({ isRed: r.bool(), ...readFeedback(r) }));
    t.ticks = r.list(() => ({ type: r.int(), value: r.int() }));
    if (r.bool()) t.art = { id: r.int(), name: r.str(), effect: r.int(), feedback: r.list(() => ({ isRed: r.bool(), ...readFeedback(r) })) };
    if (r.bool()) {
      t.action = { skill: r.int(), name: r.str(), id: r.int(), before: r.int(), after: r.int(), qte: r.bool(), combo: r.int() };
      t.hits = r.list(() => r.list(() => ({ isRed: r.bool(), ...readFeedback(r) }))).flat();
      if (r.bool()) throw new Error('không mong đợi phản đòn');
    }
    t.after = r.list(() => ({ isRed: r.bool(), ...readFeedback(r) }));
    t.check = Object.fromEntries(r.list(() => [r.bool() ? 'red' : 'blue', { hp: r.int(), energy: r.int(), silent: r.bool() }]));
    return t;
  });
};

const readPlayer = (r) => {
  const p = { guid: r.str(), name: r.str(), appr: r.int(), level: r.int() };
  p.boosts = r.list(() => {
    const [id, kind, icon, at] = r.ints(4);
    r.ints(5);
    r.bool();
    r.ints(2);
    r.str();
    r.bool();
    return { id, kind, icon, at, effects: r.list(() => [r.int(), r.float()]) };
  });
  p.arts = r.list(() => ({ id: r.int(), name: r.str(), icon: r.int(), tips: r.str(), cooldown: r.int() }));
  return p;
};

/** Giống BattleDataSrvPtl trong client. */
export function readBattle(buffer) {
  const r = new Reader(buffer);
  const out = {};
  for (let n = r.int(); n > 0; n -= 1) {
    const type = r.int();
    if (type === 0) {
      out.start = { red: r.list(readFighter), blue: r.list(readFighter), players: r.list(() => readPlayer(r)), effects: r.list(() => r.int()) };
      Object.assign(out.start, { bg: r.int(), pve: r.bool(), first: r.bool(), pvp: r.bool(), wait: r.ushort(), escape: r.bool(), boss: r.bool(), cross: r.bool(), mode: r.int(), battleId: r.str(), mode2: r.bool() });
    } else if (type === 1) out.change = { red: r.int(), redEnergy: r.int(), redDead: r.bool(), blue: r.int(), blueEnergy: r.int(), blueDead: r.bool() };
    else if (type === 2) out.round = readRound(r);
    else if (type === 3) out.result = { result: r.int(), url: r.str(), type: r.int() };
    else if (type === 4) out.launch = { isRed: r.bool(), skill: r.int(), qte: r.bool() };
    else if (type === 5) out.launchArt = { isRed: r.bool(), art: r.int() };
    else throw new Error(`sự kiện lạ ${type}`);
  }
  r.end();
  return out;
}
