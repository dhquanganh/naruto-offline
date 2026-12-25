import { DIFFICULTY_NAMES } from './data/raids.js';
import { sparringStats } from './formulas.js';

const PER_ROW = 10; // khung hội thoại chỉ có ba dòng lựa chọn, chương dài nhất 20 màn
const command = (action, value = '') => `@battleTest_${action}${value === '' ? '' : `_${value}`}`;
const rowsOf = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/**
 * Thử trận với Gai ở Làng Lá: đánh bất kỳ màn nào của phó bản ẩn, kể cả màn chưa mở. Không tốn gì, không có thưởng, không tính sao.
 * Mặc định quái được chỉnh cho ngang sức người chơi để xem trọn chiêu thức; đổi sang sức gốc thì giống hệt trong phó bản.
 */
export class BattleTest {
  constructor(session, { random = Math.random } = {}) {
    Object.assign(this, { session, random, even: true, last: -1 });
    this.chapters = session.game.data.raids;
    this.places = this.chapters.flatMap((chapter) => chapter.difficulties.flatMap((sections, difficulty) => sections.map((section, index) => ({ chapter, difficulty, section, index }))));
  }

  get #next() {
    return (this.last + 1) % this.places.length;
  }

  /** Gọi khi chọn một dòng trong hội thoại. Trả về câu nói tiếp, không trả gì là hết chuyện. */
  talk(line) {
    const [, action, value] = line.match(/^@battleTest_([a-z]+)_?(\d*)$/) ?? [];
    if (action === 'close') return undefined;
    if (action === 'fight') return this.#fight(Number(value));
    if (action === 'random') return this.#fight(Math.floor(this.random() * this.places.length));
    if (action === 'strength') this.even = !this.even;
    if (action === 'chapter') return this.#chapterPage(Math.floor(Number(value) / 10), Number(value) % 10);
    return this.#overview();
  }

  #overview() {
    if (!this.places.length) return { tell: 'Chưa có dữ liệu phó bản ẩn trong file game.', options: [{ label: 'Để sau', command: command('close') }] };
    const next = this.places[this.#next];
    const chapters = this.chapters.map(({ id }, i) => ({ label: `Chương ${id}`, command: command('chapter', i * 10) }));
    return {
      tell: 'Tuổi trẻ là phải thử sức! Chọn chương để đánh với quái ở đó. Không tốn thể lực, không có thưởng.',
      options: [
        ...rowsOf(chapters, Math.ceil(chapters.length / 2)),
        [
          { label: `Trận kế ${next.chapter.id}-${next.index + 1}`, command: command('fight', this.#next) },
          { label: 'Ngẫu nhiên', command: command('random') },
          { label: `Sức quái: ${this.even ? 'ngang bạn' : 'gốc'}`, command: command('strength') },
        ],
      ],
    };
  }

  #chapterPage(index, difficulty) {
    const chapter = this.chapters[index];
    const sections = chapter?.difficulties[difficulty];
    if (!sections) return this.#overview();
    const first = this.places.findIndex((p) => p.chapter === chapter && p.difficulty === difficulty);
    // Ngoặc vuông để chỗ bấm rộng ra, một chữ số thì quá nhỏ.
    const numbers = sections.map((_, i) => ({ label: `[${i + 1}]`, command: command('fight', first + i) }));
    const others = chapter.difficulties.map((_, d) => ({ label: DIFFICULTY_NAMES[d], command: command('chapter', index * 10 + d) })).filter((_, d) => d !== difficulty);
    return {
      tell: `${chapter.name}, độ khó ${DIFFICULTY_NAMES[difficulty]}. Đánh màn mấy?`,
      options: [...rowsOf(numbers, PER_ROW), [...others, { label: 'Quay lại', command: command('home') }]],
    };
  }

  #fight(at) {
    const { session, even } = this;
    const place = this.places[at];
    if (!place) return undefined;
    this.last = at;
    const { monsters } = session.game.data;
    const strength = (monster) => (even ? sparringStats(monster, session.character.level, session.team.strength) : monster);
    return session.fight({
      foes: place.section.foes.map((id) => ({ data: strength(monsters.get(id)) })),
      background: String(place.section.background),
      spoils: () => ({ reward: {}, items: [] }),
      won: () => {},
      free: true,
    });
  }
}
