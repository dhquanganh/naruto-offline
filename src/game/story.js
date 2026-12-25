import * as questModel from '../models/quest.model.js';
import * as stageModel from '../models/stage.model.js';
import { Campaign, starsFor } from './campaign.js';
import { S2C } from './commands.js';
import { TOWN } from './data/world.js';
import * as msg from './messages.js';
import { questReward } from './pace.js';
import { QuestLog } from './quest-log.js';
import { PERK } from './vip.js';

const MAIN = '@main'; // client gửi khi mở hội thoại
const TALK = '@quest_';
const GO = '@go_';
const CLOSE = '@close';
const CALL = '@call_'; // chọn dòng này thì một hệ thống khác nói chuyện tiếp, xem Story.clickNpc
const RATE = 10_000; // các tỉ lệ trong bảng VIP tính trên 10.000

/** Những phân cảnh tự gọi trận đấu, và mã đội mà client tìm trên bản đồ (AttackMonster trong drama.xml). */
const DRAMA_TEAMS = { 3: 339, 4: 340, 6: 341, 7: 342, 1104: 341, 1106: 342, 1107: 343, 1110: 345, 1111: 376 };

/** Nhiệm vụ, NPC, phân cảnh và diễn biến trong ải của một người chơi. session lo kết nối, bản đồ và trận đấu. */
export class Story {
  constructor(session, { quests = questModel, stages = stageModel } = {}) {
    this.session = session;
    this.game = session.game;
    this.log = new QuestLog(session.character.id, quests, undefined, (ui) => session.guide?.isOpen(ui) ?? true);
    this.campaign = new Campaign(session, this.log, stages);
    this.drama = null; // phân cảnh client đang diễn: { id, onEnd }
    this.arrival = null; // việc cần làm khi tới nơi: { place, dramas, onEnd }
    this.run = null; // lượt đánh ải: { quest, acts, act, fights, turns, lost }, xem starsFor
  }

  #task(quest) {
    const { log, game } = this;
    const reward = questReward(quest, game.pace);
    /** Vật phẩm thưởng, dạng { item, count }. */
    const items = Object.entries(reward.items ?? {}).map(([id, count]) => ({ item: game.data.items.get(Number(id)), count })).filter((i) => i.item);
    return { quest, progress: log.progress(quest), goal: log.goal(quest), reward, items };
  }

  #talkQuest = (npcId) => this.log.pending((o) => o.type === 'talk' && o.npc === npcId)[0];
  hasQuestFor = (npcId) => Boolean(this.#talkQuest(npcId));
  /** NPC có mặt ở thời điểm này của cốt truyện không. */
  isPresent = ({ after, until }) => (!after || this.log.isDone(after)) && !(until && this.log.isDone(until));

  sendTasks() {
    this.session.send(msg.taskList([...this.log.active().map((q) => this.#task(q)), ...(this.session.achievements?.tasks() ?? [])], this.game));
  }

  // ---- NPC ----

  clickNpc(npc, command) {
    const { session } = this;
    const quest = this.#talkQuest(npc.id);
    if (command === MAIN) {
      const options = (npc.options ?? []).map((o) => ({ label: o.label, command: o.call ? CALL + o.call : GO + o.go }));
      if (quest) options.unshift({ label: quest.objective.answer, command: TALK + quest.id });
      session.send(msg.npcDialog(npc, quest?.objective.say ?? npc.idle, [...options, { label: 'Tạm biệt', command: CLOSE }]));
      return;
    }
    const asked = npc.options?.find((o) => o.call && (command === CALL + o.call || command.startsWith(`@${o.call}_`)));
    // Đóng hộp thoại là client quên luôn NPC đang nói, câu gửi sau đó sẽ không hiện. Vì vậy còn nói tiếp thì đừng đóng.
    const next = asked && session[asked.call].talk(command);
    if (next?.tell) {
      session.send(msg.npcDialog(npc, next.tell, next.options));
      return;
    }
    session.send([S2C.CLOSE_NPC_DIALOG, { npcid: npc.uid }]);
    if (asked) return;
    const place = npc.options?.find((o) => GO + o.go === command)?.go;
    if (place) session.enterPlace(place);
    else if (quest && command === TALK + quest.id) this.#talk(quest);
  }

  #talk(quest) {
    const { drama, at } = quest.objective;
    if (at) {
      this.visit(at, [drama], () => {
        this.#advance(quest);
        this.session.enterPlace(TOWN);
      });
    } else this.#play(drama ? [drama] : [], () => this.#advance(quest));
  }

  // ---- Nhiệm vụ ----

  /** Người chơi bấm vào dòng theo dõi nhiệm vụ: đi tới khu vực, đang ở đó rồi thì vào trận. */
  callFunction(text) {
    const quest = this.log.active().find((q) => `quest_${q.id}` === text);
    const place = quest?.objective.place;
    if (!place || this.drama || this.log.isReady(quest)) return;
    if (this.session.place.key === place) this.session.fightNearest();
    else this.session.enterPlace(place);
  }

  #advance(quest) {
    this.log.advance(quest);
    this.session.send(msg.updateTask(this.#task(quest)));
    this.session.refreshNpcs();
  }

  claim(id) {
    const { session } = this;
    const claimed = this.log.claim(id);
    if (!claimed) return;
    const { reward, items } = this.#task(claimed.quest);
    session.reward({ ...reward, exp: Math.round((reward.exp ?? 0) * (session.team.boosts.questExp + session.wallet.perk(PERK.QUEST_EXP) / RATE)) }, items);
    if (claimed.quest.objective.type === 'scene' && session.place.key !== TOWN) session.enterPlace(TOWN);
    session.send(msg.deleteTask(id));
    this.campaign.refresh(); // mở ải trước, để dòng theo dõi của nhiệm vụ mới dẫn đường được
    for (const q of claimed.added) session.send(msg.addTask(this.#task(q), this.game));
    session.refreshNpcs();
  }

  /** Mở thêm hệ thống: nhận luôn những nhiệm vụ đang chờ hệ thống đó. */
  systemOpened(open) {
    const before = new Set(this.log.active());
    open();
    for (const q of this.log.active()) if (!before.has(q)) this.session.send(msg.addTask(this.#task(q), this.game));
  }

  /** Người chơi vừa làm một việc trong bảng của client, ví dụ 'skill', 'recruit' hoặc 'equip'. */
  happened(event) {
    this.session.achievements?.refresh();
    for (const quest of this.log.pending((o) => o.type === 'do' && o.event === event)) this.#advance(quest);
  }

  // ---- Phân cảnh ----

  /** Diễn lần lượt các phân cảnh rồi gọi onEnd. */
  #play([id, ...rest], onEnd) {
    if (!id) {
      onEnd();
      return;
    }
    this.drama = { id, onEnd: () => this.#play(rest, onEnd) };
    this.session.send(msg.playDrama(id));
  }

  dramaComplete(id) {
    if (this.drama?.id !== id) return;
    const { onEnd } = this.drama;
    this.drama = null;
    onEnd();
  }

  /** Đến một nơi chỉ để diễn phân cảnh. */
  visit(place, dramas, onEnd) {
    this.arrival = { place, dramas, onEnd };
    this.session.enterPlace(place);
  }

  // ---- Ải ----

  #fightQuest = ({ key, stage }) =>
    this.log.pending((o) => (stage ? o.stage === stage.id : o.type === 'scene' && o.place === key))[0];

  placeEntered(place) {
    const { arrival } = this;
    this.drama = null;
    this.run = null;
    this.arrival = null;
    if (arrival?.place === place.key) {
      this.#play(arrival.dramas, arrival.onEnd);
      return;
    }
    const quest = this.#fightQuest(place);
    if (!quest && !place.stage) return;
    this.run = { quest, acts: quest?.objective.acts ?? [{ dramas: [] }], act: -1, fights: 0, turns: 0, lost: 0 };
    this.#nextAct(place);
  }

  /** Sang màn kế tiếp: quái ra trước, vì phân cảnh có thể tự gọi trận đấu với chúng. */
  #nextAct(place) {
    const { run, session, game } = this;
    run.act += 1;
    const act = run.acts[run.act];
    if (!act) {
      this.#won(place);
      return;
    }
    const foes = act.foes ? game.placeFoes(act.foes.map(game.foeOf), place.map) : place.foes;
    const team = act.dramas.map((id) => DRAMA_TEAMS[id]).find(Boolean);
    session.showFoes(foes.map((foe, i) => (i || !team ? foe : { ...foe, team })));
    this.#play(act.dramas, () => {
      if (session.foesLeft === 0) this.#nextAct(place);
      else if (team && session.foesLeft === foes.length) {
        // Trận đấu nằm trong phân cảnh mà thua, nên cảnh này không còn ai để đánh nữa.
        session.enterPlace(TOWN);
        session.notify('Chưa đủ sức', `Bạn đã thua ${foes[0].data.name}. Hãy luyện tập thêm rồi quay lại từ bảng nhiệm vụ.`);
      }
    });
  }

  #won(place) {
    const { quest } = this.run;
    this.#play(quest?.objective.outro ?? [], () => {
      if (place.stage) this.campaign.clear(place, starsFor(this.run));
      if (quest) this.#advance(quest);
    });
  }

  /** battle: trận vừa thắng. */
  battleWon(place, battle) {
    for (const quest of this.log.pending((o) => o.type === 'kill' && o.place === place.key)) this.#advance(quest);
    if (!this.run) return;
    this.run.fights += 1;
    this.run.turns += battle.turns;
    this.run.lost += battle.redLoss;
    if (this.session.foesLeft === 0 && !this.drama) this.#nextAct(place);
  }

  enterStage(id) {
    if (!this.drama) this.campaign.enter(id);
  }
}
