import { CAMPAIGN } from '../expedition.js';
import { TOKEN, ZONE, ZONES_PER_LEVEL, ZONE_MAPS, zoneFoe, zoneKey, zoneMapNo } from '../data/guilds.js';
import { TOWN } from '../data/world.js';
import { S2C } from '../commands.js';
import { expUnit, monsterReward, squadStats } from '../formulas.js';
import * as sceneMsg from '../messages.js';
import { midnight } from '../calendar.js';
import { plainName } from '../text.js';
import * as msg from './messages.js';
import { lordOf, zoneLords } from './zone-lords.js';

const FEATURE = 'guildZone';
const { FULL, FIGHT_HP, LOSS_HP } = CAMPAIGN;
const FOE_AT = [19, 9];
const GUIDE = { id: 9102, name: 'Shizune', appr: 1102, at: [5, 12] };
const GO = { NEXT: '@next', LEAVE: '@leave', CLOSE: '@close' };

/**
 * Khu cấm địa của bang: hai mươi bảy bậc, mỗi cấp bang mở ba bậc. Mỗi ngày đi một bậc, qua rồi thì hôm sau mở bậc kế tiếp.
 * Cả lượt đi dùng chung một ống máu. Khu cuối có hai boss nối nhau, xem zone-lords.js; hạ xong thì thưởng gửi vào hộp thư.
 */
export class GuildZone {
  constructor(session, { now = Date.now } = {}) {
    Object.assign(this, { session, now, game: session.game });
    this.state = session.features.get(FEATURE, { day: 0, zone: 1, step: 0, hp: 0, beaten: false, passed: false, owed: [] });
  }

  #save(change = {}) {
    Object.assign(this.state, change);
    this.session.features.set(FEATURE, this.state);
  }

  /** Sang ngày mới: máu đầy lại, qua được bậc cũ thì lên bậc mới nếu cấp bang cho phép. */
  #refresh() {
    const today = midnight(this.now());
    const top = (this.session.guild.mine?.level ?? 1) * ZONES_PER_LEVEL;
    const most = this.game.data.zones;
    if (this.state.day === today) return;
    this.#save({ day: today, zone: Math.min(most, top, this.state.zone + Number(this.state.passed)), step: 0, beaten: false, passed: false, hp: this.session.expeditions.fullHp() });
  }

  /** Có bang, và bảng dữ liệu có quái của khu cấm địa. */
  get #isOpen() { return Boolean(this.session.guild.mine && this.game.data.zones); }

  send() {
    if (!this.#isOpen) return;
    this.#refresh();
    this.session.send(msg.zoneInfo(this.state));
  }

  enter() {
    const { session } = this;
    if (!this.#isOpen || session.battle) return;
    this.#refresh();
    if (this.state.passed) return void session.notify('Khu cấm địa', 'Hôm nay đã qua rồi, mai quay lại nhé.');
    this.#go();
  }

  #go() {
    const { zone, step } = this.state;
    this.send();
    this.session.send(msg.zoneScene(zone));
    this.session.enterPlace(zoneKey(step), { no: zoneMapNo(zone, step) });
  }

  /** Gọi khi đã đứng trong một khu. */
  placeEntered(place) {
    const { zone, step, beaten } = this.state;
    const foe = { ...this.game.foeOf({ id: zoneFoe(zone, step) }), squad: step, foes: [zoneFoe(zone, step)], at: FOE_AT };
    const lord = this.#atLord && lordOf(this.game, zone);
    if (lord) foe.data = { ...foe.data, name: plainName(lord.record.name), appr: lord.record.appr }; // đứng trên bản đồ là trùm, boss của bảng ra trận trước
    this.session.showSquads(beaten ? [] : this.game.placeFoes([foe], place.map));
    this.session.showGuide({ ...GUIDE, idle: '' });
  }

  /** Đang ở khu cuối, nơi có trùm. */
  get #atLord() { return this.state.step === ZONE_MAPS.length - 1; }

  fight(monster) {
    const { session, game, state } = this;
    if (state.hp <= 0) return void session.notify('Hết máu', 'Bấm dấu + cạnh ống máu để hồi 30%, tốn một Cấm thuật.');
    const { data, level } = game.foeOf({ id: monster.foes[0] });
    const { strength } = session.team;
    session.fight({
      foes: this.#atLord ? zoneLords(game, state.zone, { level: session.character.level, strength }) : [{ data: squadStats(data, { level, count: 1, power: 1 }, strength) }],
      background: (this.#atLord && game.data.lordScene) || session.place.map.background,
      spoils: () => ({ reward: session.battleSpoils({ level }), items: [] }),
      won: (battle) => this.#won(monster, battle),
      lost: () => this.#hurt(LOSS_HP),
    });
  }

  #hurt(amount) {
    this.#save({ hp: Math.max(0, this.state.hp - Math.round(amount)) });
    this.session.send(msg.zoneInfo(this.state));
  }

  #won(monster, battle) {
    const { session, state } = this;
    session.removeMonster(monster);
    this.#save({ beaten: true });
    this.#hurt(battle.redLoss * FIGHT_HP);
    if (!this.#atLord) return void session.notify('Đã hạ thủ vệ', 'Gặp Shizune để đi tiếp vào trong.');
    this.#save({ passed: true, owed: [...state.owed, state.zone] });
    session.mailbox.send();
    this.send();
    session.notify('Khu cấm địa', 'Boss đã bị hạ. Phần thưởng nằm trong hộp thư ở góc trên bên phải.');
  }

  talk(npc, command) {
    const { session, state } = this;
    if (command === '@main') {
      const next = state.beaten && !state.passed;
      const options = [next && { label: 'Đi tiếp', command: GO.NEXT }, { label: 'Rời cấm địa', command: GO.LEAVE }, { label: 'Ở lại', command: GO.CLOSE }].filter(Boolean);
      const tell = state.passed ? 'Boss đã bị hạ. Hôm nay vậy là đủ rồi.' : state.beaten ? 'Đường đã thông. Vào sâu hơn chứ?' : 'Phải hạ thủ vệ ở đây thì mới đi tiếp được.';
      return void session.send(sceneMsg.npcDialog(npc, tell, options));
    }
    session.send([S2C.CLOSE_NPC_DIALOG, { npcid: npc.uid }]);
    if (command === GO.NEXT && state.beaten && !state.passed) {
      this.#save({ step: state.step + 1, beaten: false });
      this.#go();
    }
    if (command === GO.LEAVE) session.enterPlace(TOWN);
    return undefined;
  }

  heal() {
    if (!this.#isOpen) return;
    const { inventory } = this.session.team;
    this.#refresh();
    if (this.state.hp >= FULL) return;
    if (!inventory.count(ZONE.heal)) return void this.session.notify('Cấm thuật', 'Hồi máu cần một Cấm thuật, đổi bằng cống hiến ở cửa hàng của bang.');
    inventory.take(ZONE.heal, 1);
    this.#hurt(-Math.min(ZONE.healPart, FULL - this.state.hp));
  }

  // ---- Phần thưởng ----

  get hasPrize() { return this.state.owed.length > 0; }

  /** Phần thưởng lớn dần theo bậc: bạc, bí kỹ, uy danh, kinh nghiệm như bảng của game ghi, kèm dấu ấn hiến tế. */
  prizeOf(zone) {
    const { level } = this.game.foeOf({ id: zoneFoe(zone, ZONE_MAPS.length - 1) });
    const { arcana, fame, silver } = monsterReward({ level });
    const { zoneRate: rate, zoneTribute, zoneTributeStep } = this.game.settings.get('guild');
    const scaled = (n) => Math.round(n * rate);
    const token = this.game.data.items.get(TOKEN);
    return {
      reward: { silver: scaled(silver * 40), arcana: scaled(arcana * 15), fame: scaled(fame * 15), exp: scaled(expUnit(level) * 0.8), tribute: zoneTribute + zone * zoneTributeStep },
      items: token ? [{ item: token, count: 2 + Math.ceil(zone / 2) }] : [],
    };
  }

  claim() {
    const { session } = this;
    const [zone] = this.state.owed;
    if (!zone || !session.mailbox.hasRoom(1)) return;
    this.#save({ owed: this.state.owed.slice(1) });
    const { reward, items } = this.prizeOf(zone);
    session.mailbox.open(`Khu cấm địa, bậc ${zone}`, { reward, items });
  }
}
