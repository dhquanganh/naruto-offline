import { QUESTS } from './data/quests.js';

/** Tiến độ nhiệm vụ của một nhân vật. store: { list(id), save(id, questId, state) }. */
export class QuestLog {
  /** isOpened: một bảng của client đã mở chưa; nhiệm vụ đòi dùng bảng nào thì đợi bảng đó mở. */
  constructor(characterId, store, quests = QUESTS, isOpened = () => true) {
    this.characterId = characterId;
    this.store = store;
    this.quests = quests;
    this.isOpened = isOpened;
    this.states = store.listByCharacter(characterId);
  }

  #state = (id) => this.states.get(id) ?? { progress: 0, done: false };

  #save(id, state) {
    this.states.set(id, state);
    this.store.save(this.characterId, id, state);
  }

  isDone = (id) => this.#state(id).done;
  /** Đã nhận được nhiệm vụ này, kể cả khi đã làm xong. */
  isOpen = (quest) => (!quest.after || this.isDone(quest.after)) && (quest.objective.type !== 'do' || this.isOpened(quest.objective.panel));

  /** Các nhiệm vụ đang làm: đã mở và chưa nhận thưởng. */
  active() {
    return this.quests.filter((q) => this.isOpen(q) && !this.isDone(q.id));
  }

  find = (id) => this.active().find((q) => q.id === id);
  progress = (quest) => this.#state(quest.id).progress;
  goal = (quest) => quest.objective.count ?? 1;
  isReady = (quest) => this.progress(quest) >= this.goal(quest);

  /** Nhiệm vụ đang làm mà mục tiêu chưa xong. */
  pending = (match) => this.active().filter((q) => !this.isReady(q) && match(q.objective));

  advance(quest) {
    if (this.isReady(quest)) return;
    this.#save(quest.id, { progress: this.progress(quest) + 1, done: false });
  }

  /** Nhận thưởng. Trả về { quest, added } hoặc null nếu chưa đủ điều kiện. */
  claim(id) {
    const before = this.active();
    const quest = before.find((q) => q.id === id);
    if (!quest || !this.isReady(quest)) return null;
    this.#save(id, { progress: 0, done: !quest.repeat });
    return { quest, added: this.active().filter((q) => q === quest || !before.includes(q)) };
  }
}
