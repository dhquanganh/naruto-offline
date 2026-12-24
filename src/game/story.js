import * as questModel from '../models/quest.model.js';
import { S2C } from './commands.js';
import { TOWN } from './data/world.js';
import * as msg from './messages.js';
import { QuestLog } from './quest-log.js';

const MAIN = '@main'; // client gửi khi mở hội thoại
const TALK = '@quest_';
const GO = '@go_';
const CLOSE = '@close';

/** Nhiệm vụ, NPC và phân cảnh của một người chơi. session lo kết nối, bản đồ và trận đấu. */
export class Story {
  constructor(session, store = questModel) {
    this.session = session;
    this.game = session.game;
    this.log = new QuestLog(session.character.id, store);
    this.drama = null; // phân cảnh client đang diễn: { id, onEnd }
    this.bossBeaten = false;
  }

  /** Vật phẩm thưởng của nhiệm vụ, dạng { item, count }. */
  #items = ({ reward }) =>
    Object.entries(reward.items ?? {}).map(([id, count]) => ({ item: this.game.data.items.get(Number(id)), count })).filter((i) => i.item);

  #task = (quest) => ({ quest, progress: this.log.progress(quest), goal: this.log.goal(quest), items: this.#items(quest) });
  #talkQuest = (npcId) => this.log.pending((o) => o.type === 'talk' && o.npc === npcId)[0];
  hasQuestFor = (npcId) => Boolean(this.#talkQuest(npcId));

  sendTasks() {
    this.session.send(msg.taskList(this.log.active().map(this.#task), this.game));
  }

  // ---- NPC ----

  clickNpc(npc, command) {
    const { session } = this;
    const quest = this.#talkQuest(npc.id);
    if (command === MAIN) {
      const options = (npc.options ?? []).map((o) => ({ label: o.label, command: GO + o.go }));
      if (quest) options.unshift({ label: quest.objective.answer, command: TALK + quest.id });
      session.send(msg.npcDialog(npc, quest?.objective.say ?? npc.idle, [...options, { label: 'Tạm biệt', command: CLOSE }]));
      return;
    }
    session.send([S2C.CLOSE_NPC_DIALOG, { npcid: npc.uid }]);
    const place = npc.options?.find((o) => GO + o.go === command)?.go;
    if (place) session.enterPlace(place);
    else if (quest && command === TALK + quest.id) {
      const { drama } = quest.objective;
      if (drama) this.#play(drama, () => this.#advance(quest));
      else this.#advance(quest);
    }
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
    const { quest, added } = claimed;
    session.reward({ ...quest.reward, exp: Math.round((quest.reward.exp ?? 0) * session.team.boosts.questExp) }, this.#items(quest));
    if (quest.objective.type === 'scene' && session.place.key !== TOWN) session.enterPlace(TOWN);
    session.send(msg.deleteTask(quest.id));
    for (const q of added) session.send(msg.addTask(this.#task(q), this.game));
    session.refreshNpcs();
  }

  // ---- Khu vực và phân cảnh ----

  #play(id, onEnd) {
    this.drama = { id, onEnd };
    this.session.send(msg.playDrama(id));
  }

  dramaComplete(id) {
    if (this.drama?.id !== id) return;
    const { onEnd } = this.drama;
    this.drama = null;
    onEnd();
  }

  #sceneQuest = () => this.log.pending((o) => o.type === 'scene' && o.place === this.session.place.key)[0];

  placeEntered(place) {
    this.drama = null;
    this.bossBeaten = false;
    if (place.intro && this.#sceneQuest()) this.#play(place.intro, () => this.#introEnded(place));
  }

  #introEnded(place) {
    if (this.bossBeaten) this.#sceneWon(place);
    else if (place.boss.team) {
      // Trận đấu nằm trong phân cảnh mà thua, nên cảnh này không còn ai để đánh nữa.
      this.session.enterPlace(TOWN);
      this.session.send(msg.messageBox('Chưa đủ sức', `Bạn đã thua ${place.boss.data.name}. Hãy luyện tập thêm rồi quay lại từ bảng nhiệm vụ.`));
    }
  }

  #sceneWon(place) {
    const quest = this.#sceneQuest();
    if (!quest) return;
    if (place.outro) this.#play(place.outro, () => this.#advance(quest));
    else this.#advance(quest);
  }

  /** Người chơi vừa làm một việc trong bảng của client, ví dụ 'skill', 'recruit' hoặc 'equip'. */
  happened(event) {
    for (const quest of this.log.pending((o) => o.type === 'do' && o.event === event)) this.#advance(quest);
  }

  battleWon(place) {
    for (const quest of this.log.pending((o) => o.type === 'kill' && o.place === place.key)) this.#advance(quest);
    if (!place.boss) return;
    this.bossBeaten = true;
    if (!this.drama) this.#sceneWon(place);
  }
}
