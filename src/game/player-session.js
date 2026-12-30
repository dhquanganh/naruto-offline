import * as User from '../models/user.model.js';
import * as characterService from '../services/character.service.js';
import { HttpError } from '../utils/http-error.js';
import { createCharacterSchema, parse } from '../utils/validators.js';
import { Battle, RED_WIN, ENEMY_BATTLE_ID } from './battle/battle.js';
import { Recording } from './battle/recording.js';
import { encodeArtAck, encodeResult, encodeSkillAck, encodeStart, encodeTurn } from './battle/encode.js';
import { talentBadges } from './battle/badges.js';
import { traitsOf } from './battle/traits.js';
import { BattleTest } from './battle-test.js';
import { C2S, S2C } from './commands.js';
import { cellCenter } from './data/maps.js';
import { COUPON } from './data/festival.js';
import { UI } from './data/quests.js';
import { ITEM } from './data/tables.js';
import { PROLOGUE, TOWN } from './data/world.js';
import { Achievements } from './achievements.js';
import { Activity, DID } from './activity.js';
import { Bonds } from './bonds.js';
import { Arena } from './arena.js';
import { BossEvent } from './boss.js';
import { Mailbox } from './mailbox.js';
import { NinjaWar } from './ninja-war.js';
import { Club } from './club.js';
import { EliteTrials } from './elite.js';
import { Escort } from './escort.js';
import { Expeditions } from './expedition.js';
import { BinaryWriter } from './codec.js';
import { Features } from './features.js';
import { DuelDesk } from './duel.js';
import { Farm } from './farm.js';
import { Festival } from './festival.js';
import { Foster } from './foster.js';
import { Friends } from './friends.js';
import { Funds } from './funds.js';
import { Fusion } from './fusion.js';
import { Gates } from './gates.js';
import { Gestures } from './gestures.js';
import { Guide } from './guide.js';
import { Holiday } from './holiday.js';
import { HokageRoad } from './hokage-road.js';
import { LoginGifts } from './login-gifts.js';
import { playerOf } from './rivals.js';
import { plainName } from './text.js';
import { HIRE_CARD, USABLES, isHireCard } from './usables.js';
import { Pets, isContract } from './pets.js';
import { Tower } from './tower.js';
import { Transform } from './transform.js';
import { monsterReward, sparringStats, stageStats } from './formulas.js';
import { loadoutOf } from './loadout.js';
import { Incomes } from './incomes.js';
import { Inheritance } from './inheritance.js';
import { Kekkei } from './kekkei.js';
import { Metrics } from './metrics.js';
import * as msg from './messages.js';
import { INSTANT_CARD, openItem, sparringLoot } from './loot.js';
import { HiddenRaids } from './raid.js';
import { EventButtons } from './events/buttons.js';
import { RecruitCamp } from './events/camp.js';
import { Dice } from './events/dice.js';
import { Flowers } from './events/flowers.js';
import { GroupBuy } from './events/group-buy.js';
import { Bookmark, HolidayLogin } from './events/login.js';
import { SecretRealm } from './events/realm.js';
import { ART_SCROLL } from './skill-book.js';
import { Smith } from './smith.js';
import { Insignia } from './insignia.js';
import { Slot } from './events/slot.js';
import { VipThanks } from './events/thanks.js';
import { GuildDesk } from './guild/desk.js';
import { GuildZone } from './guild/zone.js';
import { LeafWarDesk } from './leaf-war.js';
import { TournamentDesk } from './tournament/desk.js';
import { isBehindStatue, statueOf } from './tournament/statue.js';
import { Shop } from './shop.js';
import { Story } from './story.js';
import { Talents } from './talents.js';
import { Team } from './team.js';
import { PERK } from './vip.js';
import { Wallet } from './wallet.js';
import { Workshop } from './workshop.js';

const RESPAWN_MS = 15_000;
const CONFIRMED = 'confirmed';
const CONFIRM_MOST = 10_000;
const RENAME_BOOK = 295_113;
const WAR_HELP = 'ziyuanzhan'; // nút giới thiệu trên bản đồ Đại chiến Nhẫn giả
const BOSS_HELP = ['liudaoprize', 'xiao']; // nút Mô tả phần thưởng ở hoang mạc và ở căn cứ Akatsuki
const NOTICE_WAIT_MS = 7000;
const HIRE_MS = 24 * 3_600_000; // thẻ chiêu mộ tạm thời thuê được một ngày
const RELOAD_DELAY_MS = 300; // đủ để client nhận xong kết quả thăng cấp
const SKIP_PRICE = 2; // xem nhanh kết quả trận đấu
const RATE = 10_000; // các tỉ lệ trong bảng VIP tính trên 10.000
const PLAYER_UID = 1;
const ALONE = 'hideOthers';
const FIRST_MONSTER_UID = 1000;
const FIRST_NPC_UID = 500;
const FIGHT_RANGE = 250; // px; client tự gửi yêu cầu đánh khi đứng sát quái

/** Một người chơi đang kết nối. Mỗi người có bản đồ và quái riêng, vì đây là bản chơi một mình. */
export class PlayerSession {
  #handlers = {
    [C2S.LOGIN]: this.#login,
    [C2S.SELECT_SEX]: this.#selectSex,
    [C2S.ENTER_GAME]: this.#enterGame,
    [C2S.CREATE_ROLE]: this.#createRole,
    [C2S.MOVE]: (data) => this.#move(data) && this.game.crowd.walks(this),
    [C2S.MOVE_END]: (data) => this.#move(data) && this.game.crowd.stands(this),
    [C2S.LEAVE_SCENE]: this.#leaveScene,
    [C2S.GO_TO_MAP]: this.#goToMap,
    [C2S.ENTER_STAGE]: this.#enterStage,
    [C2S.OPEN_CHEST]: () => this.story?.campaign.openChest(),
    [C2S.CLAIM_STARS]: ({ id }) => this.story?.campaign.claimStars(id),
    [C2S.CHAPTER_RANK]: ({ bigmappt }) => this.story?.campaign.sendRank(bigmappt),
    [C2S.CLAIM_RANK]: ({ bigmappt }) => this.story?.campaign.claimRank(bigmappt),
    [C2S.SWEEP]: this.#sweep,
    [C2S.SWEEP_STOP]: () => {}, // càn quét xong ngay trong một lượt gửi
    [C2S.SWEEP_FASTER]: () => {},
    [C2S.ELITE_INFO]: () => this.elites?.send(),
    [C2S.ELITE_FIGHT]: ({ id }) => this.battle || this.elites?.fight(id),
    [C2S.ELITE_CLAIM]: (data) => this.elites?.claim(data),
    [C2S.ELITE_RESET]: () => this.battle || this.elites?.reset(),
    [C2S.ELITE_SWEEP]: (data) => this.battle || this.elites?.sweep(data),
    [C2S.EXPEDITION_ENTER]: (data) => this.battle || this.expeditions?.enter(data),
    [C2S.EXPEDITION_FLIP]: (data) => this.expeditions?.flip(data),
    [C2S.EXPEDITION_HEAL]: () => this.expeditions?.buyHeal(),
    [C2S.EXPEDITION_RESET]: () => this.battle || this.expeditions?.reset(),
    [C2S.EXPEDITION_SWEEP]: (data) => this.battle || this.expeditions?.sweep(data),
    [C2S.BOSS_ENTER]: () => this.battle || this.desert?.enter(),
    [C2S.HIDEOUT_ENTER]: () => this.battle || this.akatsuki?.enter(),
    [C2S.BOSS_POLL]: () => this.#bossEvent?.poll(),
    [C2S.BOSS_POTION]: () => this.#bossEvent?.potion(),
    [C2S.BOSS_REVIVE]: (data) => this.#bossEvent?.revive(data),
    [C2S.BOSS_JUMP]: () => this.#bossEvent?.jump(),
    [C2S.BOSS_CHEER]: () => this.#bossEvent?.cheer(),
    [C2S.WAR_OPEN]: () => this.war?.open(),
    [C2S.WAR_VILLAGE]: (data) => this.war?.sendVillage(data),
    [C2S.WAR_FIGHT]: (data) => this.battle || this.war?.challenge(data),
    [C2S.WAR_GARRISON]: (data) => this.war?.garrison(data),
    [C2S.WAR_UNLOCK]: () => this.war?.unlock(),
    [C2S.WAR_HEAL]: (data) => this.war?.heal(data),
    [C2S.WAR_GIVE_UP]: (data) => this.war?.giveUp(data),
    [C2S.WAR_MINES]: () => this.war?.sendMines(),
    [C2S.WAR_PEACE]: (data) => this.war?.addPeace(data),
    [C2S.WAR_AWARDS]: (data) => this.war?.awards(data),
    [C2S.DESERT_PRIZE]: () => this.battle || this.desert?.claim(),
    [C2S.AKATSUKI_PRIZE]: () => this.battle || this.akatsuki?.claim(),
    [C2S.ELITE_RANKS]: ({ rankid }) => this.team && this.game.ranking.sendTo(this, rankid),
    [C2S.BOSS_TREASURE]: () => {}, // bảo vật tranh giữa nhiều người chơi, bản một người không có
    [C2S.BOSS_PK_MODE]: () => {},
    [C2S.ELITE_SWEEP_STOP]: () => {},
    [C2S.ELITE_SWEEP_FASTER]: () => {},
    [C2S.BUY_VIGOUR]: () => this.wallet?.buyVigour(),
    [C2S.FORTUNE_CAT]: () => this.wallet?.fortuneCat(),
    [C2S.VIP_PRIZE]: (data) => this.wallet?.claimPrize(data),
    [C2S.GATES]: (data) => this.gates?.sendGates(data),
    [C2S.GATE_OPEN]: (data) => this.gates?.open(data),
    [C2S.GATE_TRAIN]: (data) => this.gates?.train(data),
    [C2S.GATE_TRAIN_ALL]: (data) => this.gates?.train(data, true),
    [C2S.GATE_RANK_UP]: (data) => this.gates?.rankUp(data),
    [C2S.FURNACE]: () => this.gates?.sendFurnace(),
    [C2S.REFINE_CRYSTAL]: (data) => this.gates?.refine(data),
    [C2S.REFINE_AUTO]: () => this.gates?.refineAll(),
    [C2S.REFINE_AUTO_STOP]: () => {}, // luyện xong ngay trong một lượt gửi
    [C2S.REFINE_FAST]: (data) => this.gates?.refineFast(data),
    [C2S.CRYSTAL_SELL]: (data) => this.gates?.sell(data),
    [C2S.CRYSTAL_PICK]: (data) => this.gates?.pick(data),
    [C2S.FOSTER_INFO]: (data) => this.foster?.send(data),
    [C2S.FOSTER]: (data) => this.foster?.train(data),
    [C2S.INHERIT_INFO]: (data) => this.inheritance?.preview(data),
    [C2S.INHERIT]: (data) => this.inheritance?.inherit(data),
    [C2S.GESTURES]: () => this.gestures?.send(),
    [C2S.GESTURE_ROLL]: () => this.gestures?.roll(),
    [C2S.GESTURE_FAST]: () => this.gestures?.startFast(),
    [C2S.GESTURE_FAST_STOP]: () => this.gestures?.stopFast(),
    [C2S.ACTIVITY]: () => this.activity?.send(),
    [C2S.ACTIVITY_CLAIM]: (data) => this.activity?.claim(data),
    [C2S.CHECK_IN]: (data) => this.activity?.checkIn(data),
    [C2S.CHECK_IN_CLAIM]: (data) => this.activity?.claimCheckIn(data),
    [C2S.ONLINE_GIFT]: () => this.loginGifts?.claimOnline(),
    [C2S.LOGIN_WEEK]: (data) => this.loginGifts?.claimWeek(data),
    [C2S.TOWER]: () => this.tower?.send(),
    [C2S.TOWER_FIGHT]: () => this.battle || this.tower?.fight(),
    [C2S.TOWER_RESET]: () => this.battle || this.tower?.reset(),
    [C2S.TOWER_HEAL]: () => this.battle || this.tower?.heal(),
    [C2S.TOWER_AUTO]: () => this.tower?.auto(),
    [C2S.PETS]: () => this.pets?.send(),
    [C2S.PET_SHOW]: (data) => this.pets?.show(data),
    [C2S.PET_BIND]: (data) => this.pets?.bind(data),
    [C2S.PET_UNBIND]: (data) => this.pets?.unbind(data),
    [C2S.PET_SELL]: (data) => this.pets?.sell(data),
    [C2S.PET_TRAIN]: (data) => this.pets?.train(data),
    [C2S.PET_DOWNGRADE]: (data) => this.pets?.downgrade(data),
    [C2S.PET_FAST]: (data) => this.pets?.startFast(data),
    [C2S.PET_FAST_STOP]: () => this.pets?.stopFast(),
    [C2S.PET_STAR_COST]: (data) => this.pets?.sendStarCost(data),
    [C2S.PET_STAR_ROLL]: (data) => this.pets?.rerollStar(data),
    [C2S.PET_STAR_KEEP]: (data) => this.pets?.keepStar(data),
    [C2S.FARM]: (data) => this.farm?.open(data),
    [C2S.FARM_LOGS]: () => this.farm?.sendLogs(),
    [C2S.FARM_ACT]: (data) => this.farm?.act(data),
    [C2S.FARM_CHEST]: (data) => this.farm?.openChest(data),
    [C2S.FARM_HURRY]: (data) => this.farm?.hurry(data),
    [C2S.FARM_TREE]: () => this.farm?.pickTree(),
    [C2S.FARM_TREE_HURRY]: (data) => this.farm?.hurryTree(data),
    [C2S.KEKKEI_OPEN]: () => this.kekkei?.open(),
    [C2S.KEKKEI_LEVEL_UP]: (data) => this.kekkei?.levelUp(data),
    [C2S.KEKKEI_SKILL_UP]: (data) => this.kekkei?.skillUp(data),
    [C2S.KEKKEI_RESET]: (data) => this.kekkei?.reset(data),
    [C2S.BOND_ACTIVATE]: (data) => this.bonds?.activate(data),
    [C2S.BOND_USE]: (data) => this.bonds?.use(data),
    [C2S.BOND_REMOVE]: (data) => this.bonds?.remove(data),
    [C2S.BOND_SLOT]: (data) => this.bonds?.openSlot(data),
    [C2S.CLUB]: (data) => this.club?.send(data),
    [C2S.CLUB_START]: (data) => this.club?.deal(data),
    [C2S.CLUB_REFRESH]: (data) => this.club?.deal(data),
    [C2S.CLUB_DISCARD]: (data) => this.club?.discard(data),
    [C2S.CLUB_SHUFFLE]: (data) => this.club?.shuffle(data),
    [C2S.CLUB_PICK]: (data) => this.club?.pick(data),
    [C2S.CLUB_CLAIM]: () => this.club?.claim(),
    [C2S.ROAD]: () => this.road?.send(),
    [C2S.ROAD_BOX]: (data) => this.road?.openBox(data),
    [C2S.ROAD_CLAIM]: (data) => this.road?.claim(data),
    [C2S.OTHER_ROLE]: (data) => this.arena?.showProfile(data),
    [C2S.ARENA]: () => this.arena?.send(),
    [C2S.ARENA_RANKING]: () => this.arena?.openRanking(),
    [C2S.ARENA_CHALLENGE]: (data) => this.battle || this.arena?.challenge(data),
    [C2S.ARENA_CHALLENGE_RANKED]: (data) => this.battle || this.arena?.challengeRanked(data),
    [C2S.ARENA_REFRESH]: () => this.battle || this.arena?.refreshOpponents(),
    [C2S.ARENA_HEAL]: (data) => this.battle || this.arena?.heal(data),
    [C2S.ARENA_FAME]: () => this.arena?.buyFame(),
    [C2S.ARENA_PRIZE]: () => this.arena?.claimPrize(),
    [C2S.ARENA_STREAK]: (data) => this.arena?.claimStreak(data),
    [C2S.INCOME_CLAIM]: (data) => this.incomes?.claim(data),
    [C2S.INCOMES]: () => this.incomes?.send(),
    [C2S.PEAK_OPEN]: (data) => ('p' in data ? this.fusion?.move(data) : this.team && this.game.peaks.open(this, data)),
    [C2S.PEAK_CLAIM]: (data) => this.team && this.game.peaks.claim(this, data),
    [C2S.SLOT_INFO]: () => this.slot?.send(),
    [C2S.SLOT_START]: (data) => this.slot?.start(data),
    [C2S.SLOT_GUESS]: (data) => this.slot?.guess(data),
    [C2S.SLOT_CLAIM]: () => this.slot?.claim(),
    [C2S.REALM_OPEN]: () => this.realm?.open(),
    [C2S.REALM_BLESS]: () => this.realm?.bless(),
    [C2S.REALM_ROLL]: (data) => this.realm?.roll(data),
    [C2S.REALM_COLLECT]: () => this.realm?.collect(),
    [C2S.DICE_OPEN]: () => this.dice?.open(),
    [C2S.DICE_RANKING]: () => this.dice?.sendRanking(),
    [C2S.DICE_LOG]: () => this.dice?.sendLog(),
    [C2S.DICE_ENDS]: () => this.dice?.sendEnds(),
    [C2S.DICE_CHALLENGE]: () => this.dice?.challenge(),
    [C2S.DICE_GUESS]: (data) => this.dice?.guess(data),
    [C2S.DICE_ANSWER]: (data) => this.dice?.answer(data),
    [C2S.DICE_CLAIM]: (data) => this.dice?.claim(data),
    [C2S.THANKS_OPEN]: () => this.thanks?.open(),
    [C2S.THANKS_DAYS]: (data) => this.thanks?.sendDays(data),
    [C2S.THANKS_BUY]: (data) => this.thanks?.buy(data),
    [C2S.THANKS_CLAIM]: (data) => this.thanks?.claim(data),
    [C2S.HOLIDAY_LOGIN]: (data) => this.holidayLogin?.claim(data),
    [C2S.BOOKMARK_GIFT]: () => this.bookmark?.claim(),
    [C2S.TALK]: (data) => this.friends?.talk(data),
    [C2S.FRIEND_ADD]: (data) => this.friends?.add(data),
    [C2S.FRIEND_REMOVE]: (data) => this.friends?.remove(data),
    [C2S.BLOCK]: (data) => this.friends?.block(data),
    [C2S.UNBLOCK]: (data) => this.friends?.unblock(data),
    [C2S.FRIENDS]: () => this.friends?.send(),
    [C2S.INBOX]: () => this.friends?.readInbox(),
    [C2S.GUILD_CREATE]: (data) => this.guild?.create(data),
    [C2S.GUILD_INFO]: (data) => this.guild?.info(data),
    [C2S.GUILD_VICE_ADD]: (data) => this.guild?.addVice(data),
    [C2S.GUILD_VICE_REMOVE]: (data) => this.guild?.removeVice(data),
    [C2S.GUILD_APPLIES]: () => this.guild?.applies(),
    [C2S.GUILD_APPLY]: (data) => this.guild?.apply(data),
    [C2S.GUILD_LIST]: (data) => this.guild?.list(data),
    [C2S.GUILD_WITHDRAW]: (data) => this.guild?.withdraw(data),
    [C2S.GUILD_PERMIT]: (data) => this.guild?.permit(data),
    [C2S.GUILD_KICK]: (data) => this.guild?.kick(data),
    [C2S.GUILD_MASTER]: (data) => this.guild?.giveMaster(data),
    [C2S.GUILD_EXIT]: () => this.battle || this.guild?.exit(),
    [C2S.GUILD_HALL]: () => this.guild?.enterHall(),
    [C2S.GUILD_NOTICE]: (data) => this.guild?.setNotice(data),
    [C2S.GUILD_REJECT]: (data) => this.guild?.reject(data),
    [C2S.GUILD_POWERS]: () => this.guild?.sendPowers(),
    [C2S.GUILD_SIGN]: () => this.guild?.signIn(),
    [C2S.GUILD_DUTIES]: () => this.guild?.sendDuties(),
    [C2S.GUILD_TOKENS]: () => this.guild?.giveTokens(),
    [C2S.GUILD_FEAST]: () => this.guild?.feast(),
    [C2S.GUILD_HONORS]: () => this.guild?.sendHonors(),
    [C2S.GUILD_HONOR_PRIZE]: () => this.guild?.claimHonor(),
    [C2S.ZONE_INFO]: () => this.zone?.send(),
    [C2S.ZONE_ENTER]: () => this.zone?.enter(),
    [C2S.ZONE_HEAL]: () => this.zone?.heal(),
    [C2S.ZONE_PRIZE]: () => this.battle || this.zone?.claim(),
    [C2S.FLOWER_OPEN]: () => this.flowers?.open(),
    [C2S.FLOWER_POLL]: () => this.flowers?.update(),
    [C2S.FLOWER_PRIZE]: () => this.battle || this.flowers?.claim(),
    [C2S.FLOWER_GIVE]: (data) => this.flowers?.give(data),
    [C2S.GROUP_BUY_OPEN]: () => this.groupBuy?.open(),
    [C2S.GROUP_BUY_SIGN]: () => this.groupBuy?.sign(),
    [C2S.GROUP_BUY]: () => this.groupBuy?.buy(),
    [C2S.CAMP_OPEN]: () => this.camp?.open(),
    [C2S.CAMP_BOOK]: () => this.camp?.openBook(),
    [C2S.CAMP_RECRUIT]: (data) => this.camp?.recruit(data),
    [C2S.CAMP_COLLECT]: () => this.camp?.collect(),
    [C2S.LEAF_WAR]: () => this.leafWar?.open(),
    [C2S.LEAF_WAR_FIGHT]: () => this.battle || this.leafWar?.fight(),
    [C2S.LEAF_WAR_LEAVE]: () => this.leafWar?.leave(),
    [C2S.LEAF_WAR_CLOSE]: () => this.leafWar?.leave(),
    [C2S.LEAF_WAR_POWER]: (data) => this.leafWar?.powerUp(data),
    [C2S.TOURNAMENT_OPEN]: () => this.tournament?.open(),
    [C2S.TOURNAMENT_CLOSE]: () => this.tournament?.close(),
    [C2S.TOURNAMENT_SIGN_UP]: () => this.tournament?.signUp(),
    [C2S.TOURNAMENT_BET]: (data) => this.tournament?.bet(data),
    [C2S.TOURNAMENT_FIGHTER]: (data) => this.tournament?.showFighter(data),
    [C2S.TOURNAMENT_RECORD]: () => this.tournament?.sendRecord(),
    [C2S.TOURNAMENT_BETS]: () => this.tournament?.sendBets(),
    [C2S.TOURNAMENT_WORTH]: () => this.tournament?.sendWorths(),
    [C2S.TOURNAMENT_ZONES]: () => this.tournament?.sendZones(),
    [C2S.TOURNAMENT_PRIZE]: () => this.battle || this.tournament?.claim(),
    [C2S.CONFIRM_CHECK]: this.#stopAsking,
    [C2S.RENAME]: this.#rename,
    [C2S.MERGE_ALL_GEMS]: (data) => this.workshop?.mergeAll(data),
    [C2S.GUARD_INVITE]: (data) => this.escort?.invite(data),
    [C2S.GUARD_REPLY]: (data) => this.escort?.reply(data),
    [C2S.GUARD_CANCEL]: () => this.escort?.dismiss(),
    [C2S.GUIDE_SEEN]: (data) => this.guide?.mark(data),
    [C2S.RAID_FIGHT]: ({ id }) => this.battle || this.raids?.fight(id),
    [C2S.RAID_CHEST]: (data) => this.raids?.claimChest(data),
    [C2S.RAID_SWEEP]: (data) => this.battle || this.raids?.sweep(data),
    [C2S.RAID_SWEEP_STOP]: () => {},
    [C2S.RAID_SWEEP_FASTER]: () => {},
    [C2S.ESCORT_POLL]: () => {}, // bản cũ của gói mở bảng, client vẫn gửi theo giờ
    [C2S.ESCORT_OPEN]: () => this.escort?.open(),
    [C2S.ESCORT_CLOSE]: () => this.escort?.close(),
    [C2S.ESCORT_START]: (data) => this.battle || this.escort?.start(data),
    [C2S.ESCORT_FINISH]: () => this.escort?.finishNow(),
    [C2S.ESCORT_END_WAIT]: () => this.escort?.finishNow(),
    [C2S.ESCORT_ROB]: (data) => this.battle || this.escort?.rob(data),
    [C2S.FUND]: (data) => this.funds?.open(data),
    [C2S.FUND_BUY]: (data) => this.funds?.buy(data),
    [C2S.FUND_CLAIM]: (data) => this.funds?.claim(data),
    [C2S.TRANSFORMS]: () => this.transform?.send(),
    [C2S.TRANSFORM_BUY]: () => this.transform?.buyPoints(),
    [C2S.TRANSFORM_TRAIN]: () => this.transform?.train(),
    [C2S.TRANSFORM_LEVEL_UP]: () => this.transform?.levelUp(),
    [C2S.TRANSFORM_USE]: (data) => this.transform?.use(data),
    [C2S.TRANSFORM_EVOLVE]: (data) => this.transform?.evolve(data),
    [C2S.FORM_SKILLS]: (data) => this.transform?.useFormSkills(data),
    [C2S.CRYSTAL_PICK_ALL]: () => this.gates?.pickAll(),
    [C2S.CLICK_NPC]: this.#clickNpc,
    [C2S.CLAIM_QUEST]: this.#claimQuest,
    [C2S.CALL_FUNCTION]: this.#callFunction,
    [C2S.DRAMA_COMPLETE]: this.#dramaComplete,
    [C2S.DRAMA_BATTLE]: this.#startDramaBattle,
    [C2S.BATTLE_REQUEST]: this.#startBattle,
    [C2S.BATTLE_NEXT_ROUND]: this.#nextTurn,
    [C2S.BATTLE_USE_SKILL]: this.#useSkill,
    [C2S.BATTLE_USE_ART]: this.#useArt,
    [C2S.BATTLE_AUTO]: this.#setAuto,
    [C2S.BATTLE_SKIP]: this.#skipBattle,
    [C2S.BATTLE_CANCEL]: this.#leaveBattle,
    [C2S.BATTLE_ESCAPE]: this.#leaveBattle,
    [C2S.BATTLE_PRELOADED]: () => this.duel?.loaded(this),
    [C2S.DUEL_ASK]: (data) => this.duels?.request(data),
    [C2S.DUEL_ANSWER]: (data) => this.duels?.answer(data),
    [C2S.HIDE_OTHERS]: ({ hide }) => this.#hideOthers(hide === true),
    [C2S.BATTLE_NEXT_MATCH]: () => {},
    [C2S.SKILL_INFO]: () => this.team?.sendSkills(),
    [C2S.OPEN_SKILL_NODE]: (data) => this.team?.openNode(data),
    [C2S.UPGRADE_SKILL]: (data) => this.team?.upgradeSkill(data),
    [C2S.EQUIP_ART]: (data) => this.team?.equipArt(data),
    [C2S.OPEN_ART_SLOT]: () => this.#openArtSlot(),
    [C2S.RECRUIT_LIST]: () => this.team?.sendRecruits(),
    [C2S.RECRUIT]: (data) => this.team?.recruit(data),
    [C2S.UPGRADE_NINJA]: (data) => this.team?.upgrade(data),
    [C2S.SET_FORMATION]: (data) => this.team?.setFormation(data),
    [C2S.UNSET_FORMATION]: (data) => this.team?.unsetFormation(data),
    [C2S.EQUIP]: this.#equip,
    [C2S.UNEQUIP]: this.#unequip,
    [C2S.USE_ITEM]: this.#useItem,
    [C2S.SELL_ITEM]: this.#sellItems,
    [C2S.BAG_POSITIONS]: (data) => this.team?.inventory.savePositions('bag', data),
    [C2S.STORE_POSITIONS]: (data) => this.team?.inventory.savePositions('store', data),
    [C2S.STACK_ITEM]: (data) => this.team?.inventory.stack(data),
    [C2S.TO_STORE]: (data) => this.team?.inventory.toStore(data),
    [C2S.FROM_STORE]: (data) => this.team?.inventory.fromStore(data),
    [C2S.CLEAR_BOOST]: this.#clearBoost,
    [C2S.SHOW_INSIGNIA]: (data) => this.insignia?.choose(data),
    [C2S.FORGE]: (data) => this.workshop?.forge(data),
    [C2S.OPEN_SHOP]: (data) => this.shop?.open(data),
    [C2S.SHOP_TAB_ENDED]: (data) => this.shop?.tabEnded(data),
    [C2S.SHOP_BUY]: (data) => this.shop?.buy(data),
    [C2S.STRENGTHEN_RATE]: () => this.workshop?.sendRate(),
    [C2S.STRENGTHEN]: (data) => this.workshop?.strengthen(data),
    [C2S.REFINE_QUERY]: (data) => this.workshop?.refineQuery(data),
    [C2S.REFINE]: (data) => this.workshop?.refine(data),
    [C2S.REFINE_SAVE]: (data) => this.workshop?.refineSave(data),
    [C2S.EMBED_GEM]: (data) => this.workshop?.embed(data),
    [C2S.REMOVE_GEM]: (data) => this.workshop?.remove(data),
    [C2S.MERGE_GEM]: (data) => this.workshop?.merge(data),
    [C2S.FUSION_OPEN]: () => this.fusion?.send(),
    [C2S.FUSION_PUT]: (data) => this.fusion?.put(data),
    [C2S.FUSION_TAKE]: (data) => this.fusion?.take(data),
    [C2S.FUSE]: () => this.fusion?.fuse(),
  };

  #battle = null;

  constructor({ game, send, close }) {
    this.game = game;
    this.close = close;
    this.send = ([cmd, payload]) => send(cmd, payload);
    this.userId = null;
    this.steps = null; // những bậc nhẫn giả mà client này biết, null là biết hết
    this.reloading = null;
    this.character = null;
    this.pendingSex = null;
    this.story = null;
    this.elites = null;
    this.expeditions = null;
    this.desert = null;
    this.akatsuki = null;
    this.war = null;
    this.mailbox = null;
    this.arena = null;
    this.raids = null;
    this.escort = null;
    this.achievements = null;
    this.battleTest = null;
    this.insignia = null;
    this.smith = null;
    this.tower = null;
    this.farm = null;
    this.features = null;
    this.guide = null;
    this.metrics = null;
    this.incomes = null;
    this.slot = null;
    this.realm = null;
    this.dice = null;
    this.thanks = null;
    this.holidayLogin = null;
    this.bookmark = null;
    this.buttons = null;
    this.friends = null;
    this.guild = null;
    this.guildShop = null;
    this.zone = null;
    this.flowers = null;
    this.groupBuy = null;
    this.camp = null;
    this.leafWar = null;
    this.tournament = null;
    this.wallet = null;
    this.holiday = null;
    this.funds = null;
    this.festival = null;
    this.gates = null;
    this.transform = null;
    this.foster = null;
    this.inheritance = null;
    this.pets = null;
    this.club = null;
    this.bonds = null;
    this.kekkei = null;
    this.talents = null;
    this.gestures = null;
    this.activity = null;
    this.road = null;
    this.loginGifts = null;
    this.team = null;
    this.shop = null;
    this.workshop = null;
    this.place = null;
    this.position = null;
    this.leftFrom = null; // chỗ đứng ngay trước khi dịch chuyển
    this.townPosition = null; // chỉ vị trí trong làng được lưu lại
    this.monsters = new Map();
    this.npcs = new Map();
    this.duel = null; // trận đang đánh với một người chơi khác
    this.duels = null;
    this.alone = false; // đang ẩn những người chơi khác
    this.notices = [];
    this.news = null;
    this.timers = new Set();
    this.disposed = false;
  }

  /** Trả về false nếu server chưa biết xử lý mã này. */
  handle(cmd, data) {
    if (this.disposed) return true;
    if (!this.userId && cmd !== C2S.LOGIN) throw new Error('chưa đăng nhập');
    const handler = this.#handlers[cmd];
    if (!handler) return false;
    handler.call(this, data);
    return true;
  }

  /** Kết thúc phiên. Gọi nhiều lần cũng được. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.reloading);
    this.wallet?.stop();
    this.gestures?.stopFast();
    clearInterval(this.pets?.timer);
    this.loginGifts?.stop();
    this.desert?.stop();
    this.akatsuki?.stop();
    this.war?.stop();
    this.arena?.stop();
    this.friends?.stop();
    this.duels?.stop();
    this.duel?.leave(this);
    this.game.crowd.leave(this);
    this.#clearTimers();
    this.#savePosition();
  }

  get battle() { return this.#battle; }
  /** Người đứng gần thấy ai đang đánh nhau. */
  set battle(battle) {
    const changed = Boolean(battle) !== Boolean(this.#battle);
    this.#battle = battle;
    if (changed) this.game.crowd.changed(this);
  }

  /** Làm một việc sau ít lâu, trừ khi người chơi đã thoát. */
  later(work, wait) {
    setTimeout(() => { if (!this.disposed) work(); }, wait).unref();
  }

  #clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  get hero() {
    return this.game.data.ninjas.get(this.character.heroId);
  }

  // ---- Đăng nhập và tạo nhân vật ----

  #login({ token }) {
    if (this.userId) return;
    const userId = typeof token === 'string' ? this.game.tickets.redeem(token) : null;
    const user = userId && User.findById(userId);
    if (!user || user.disabled) {
      this.send([S2C.LOGIN, { success: false, errorCode: 1, first: false }]);
      this.close();
      return;
    }
    this.userId = user.id;
    this.steps = this.game.stepsOf(user.id);
    this.game.replaceSession(this);
    this.character = characterService.findByOwner(user.id);
    if (this.character) this.#loggedIn(false);
    else this.send([S2C.SELECT_SEX, {}]);
  }

  #loggedIn(first) {
    this.send([S2C.LOGIN, { success: true, errorCode: 0, first }]);
  }

  #selectSex({ sex }) {
    if (this.character || this.pendingSex !== null) return;
    this.pendingSex = sex === 1 ? 1 : 0;
    this.#loggedIn(true);
  }

  #enterGame() {
    if (this.position) return;
    this.send(msg.baseTime(this.game.startedAt));
    this.send([S2C.CONFIRM_CHECK, { checks: this.character ? new Features(this.character.id).get(CONFIRMED, []) : [] }]);
    if (this.character) {
      this.townPosition = this.character.position;
      this.#startPlaying();
    } else if (this.pendingSex !== null) {
      // Chưa đặt tên: cho đứng tạm trong làng với hình mặc định, mở bảng tạo nhân vật đè lên.
      const heroId = characterService.heroIdFor(0, this.pendingSex);
      this.character = characterService.draft(heroId, this.pendingSex);
      this.#sendRole(new Team(this));
      this.enterPlace(TOWN);
      this.character = null;
      this.townPosition = null;
      this.send([S2C.OPEN_UI, { ui: UI.CREATE_ROLE, param: 0 }]);
    }
  }

  #createRole({ playername, type }) {
    if (this.character || this.pendingSex === null) return;
    try {
      const { name, school } = parse(createCharacterSchema, { name: playername, school: type });
      this.character = characterService.createCharacter(this.userId, { name, school, sex: this.pendingSex });
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      this.send([S2C.CREATE_ROLE_ERROR, { why: 1 }]);
      return;
    }
    this.pendingSex = null;
    this.send([S2C.CREATE_ROLE_OK, {}]);
    this.#startPlaying(true);
  }

  /** isNew: nhân vật vừa tạo xong. */
  #startPlaying(isNew = false) {
    this.features = new Features(this.character.id);
    this.guide = new Guide(this);
    if (isNew) this.guide.begin();
    this.metrics = new Metrics(this, { now: this.game.clock });
    this.character.watch = {
      gained: (reward) => ['exp', 'silver', 'arcana', 'fame'].forEach((key) => this.metrics.add(key, reward[key])),
      spent: ({ gold }) => this.metrics.add('spent', gold),
    };
    this.incomes = new Incomes(this, { now: this.game.clock });
    this.activity = new Activity(this);
    this.road = new HokageRoad(this);
    this.loginGifts = new LoginGifts(this);
    this.wallet = new Wallet(this);
    this.holiday = new Holiday(this, { now: this.game.clock });
    this.funds = new Funds(this, { now: this.game.clock });
    this.festival = this.game.data.festivals.length ? new Festival(this, { now: this.game.clock }) : null;
    this.gates = new Gates(this);
    this.transform = new Transform(this);
    this.foster = new Foster(this);
    this.pets = new Pets(this);
    this.club = new Club(this);
    this.bonds = new Bonds(this);
    this.gestures = new Gestures(this);
    this.team = new Team(this);
    this.kekkei = new Kekkei(this);
    this.inheritance = new Inheritance(this);
    this.talents = new Talents(this);
    this.wallet.start();
    this.team.endHires();
    this.checkSteps(); // đội có thể đã đổi từ lúc mở trang
    this.story = new Story(this);
    this.elites = new EliteTrials(this);
    this.expeditions = new Expeditions(this);
    this.desert = new BossEvent(this, 'desert');
    this.akatsuki = new BossEvent(this, 'akatsuki');
    this.war = new NinjaWar(this);
    this.mailbox = new Mailbox(this);
    this.arena = new Arena(this);
    this.tower = new Tower(this);
    this.raids = new HiddenRaids(this);
    this.escort = new Escort(this);
    this.farm = new Farm(this);
    this.achievements = new Achievements(this);
    this.battleTest = new BattleTest(this);
    this.insignia = new Insignia(this);
    this.smith = new Smith(this);
    const clock = { now: () => this.game.clock() };
    this.slot = new Slot(this);
    this.realm = new SecretRealm(this, clock);
    this.dice = new Dice(this, clock);
    this.thanks = new VipThanks(this, clock);
    this.holidayLogin = new HolidayLogin(this, clock);
    this.bookmark = new Bookmark(this);
    this.buttons = new EventButtons(this);
    this.friends = new Friends(this, clock);
    this.guild = new GuildDesk(this, clock);
    this.guildShop = { talk: () => this.shop.open({ fun: 'guild' }) }; // hội thoại của thủ kho trong tổng đàn
    this.zone = new GuildZone(this, clock);
    this.flowers = new Flowers(this, clock);
    this.groupBuy = new GroupBuy(this, clock);
    this.camp = new RecruitCamp(this, clock);
    this.leafWar = new LeafWarDesk(this, clock);
    this.tournament = new TournamentDesk(this, clock);
    this.duels = new DuelDesk(this);
    this.alone = this.features.get(ALONE, false);
    const { inventory, pay } = this.team;
    this.shop = new Shop({ session: this, inventory, pay });
    this.workshop = new Workshop({ session: this, inventory, pay, changed: (entry) => this.#gearChanged(entry.wearer) });
    this.fusion = new Fusion({ session: this, inventory, pay });
    this.story.campaign.sendWorld();
    this.#sendRole(this.team);
    const atPrologue = !this.townPosition && !this.story.log.states.size && this.character.level === 1;
    if (!atPrologue) this.enterPlace(TOWN);
    else this.story.visit(PROLOGUE.place, [PROLOGUE.drama], () => this.enterPlace(TOWN));
    this.news = [];
    this.activity.record(DID.LOGIN);
    this.loginGifts.start();
    this.desert.watch();
    this.akatsuki.watch();
    this.war.start();
    this.mailbox.start();
    this.arena.catchUp();
    this.raids.send();
    this.escort.resume();
    this.festival?.start();
    this.holiday.start();
    this.funds.start();
    this.incomes.start();
    for (const event of [this.realm, this.thanks, this.holidayLogin, this.bookmark]) event.start();
    this.buttons.check();
    this.friends.start();
    this.guild.start();
    this.leafWar.start();
    this.tournament.start();
    this.#tellNews();
    this.story.sendTasks(); // client cần có bản đồ rồi mới nhận nhiệm vụ
    if (this.team.owned.size) this.story.happened('recruit'); // có đồng đội từ trước thì nhiệm vụ chiêu mộ coi như xong
    this.guide.check();
  }

  #sendRole(team) {
    (this.guide ?? new Guide(this)).send();
    this.send(msg.roleInfo(this.character, this.hero, team.members, team.formation, this.game.itemMsg, this.wallet?.status()));
    this.wallet?.send();
    team.inventory.send();
    team.boosts.send();
    this.transform?.sendBonus();
    this.pets?.send();
    this.bonds?.send();
    this.kekkei?.send();
    this.shownLook = this.#lookKey;
    this.shownLevel = this.character.level;
  }

  // ---- Bản đồ ----

  /** changes: thay vài thứ của bản đồ, như mã bản đồ của từng bậc khu cấm địa. */
  enterPlace(key, changes = {}) {
    const place = { ...this.game.places.get(key), ...changes };
    const { map } = place;
    const statue = key === TOWN && this.tournament ? statueOf(this.game) : null;
    const saved = key === TOWN && !(statue && isBehindStatue(this.townPosition)) ? this.townPosition : null;
    this.leftFrom = null;
    this.position = saved && map.canStand(saved.x, saved.y) ? saved : cellCenter(...place.spawn);
    this.place = place;
    if (key === TOWN) this.townPosition = this.position;
    this.#clearTimers();
    this.#clearScene();

    this.npcs = new Map([...(place.npcs ?? []), ...(statue ? [statue] : [])].map((n, i) => [FIRST_NPC_UID + i, { ...n, uid: FIRST_NPC_UID + i, ...this.#stand(n.appr, n.at) }]));

    this.send(msg.sceneInfo(place, this.position));
    this.send([S2C.SCENE_NPCS, { npces: [...this.npcs.values()].map((n) => ({ npcId: n.id, x: n.at[0], y: n.at[1] })) }]);
    this.#showMonsters(this.#sparringPartners(place));
    if (key === TOWN) this.expeditions?.send();
    this.send(msg.selfObject(PLAYER_UID, this.appearance, this.position));
    this.team?.boosts.send(); // client chỉ gắn được danh hiệu và huy chương khi nhân vật đã đứng trên bản đồ
    for (const n of this.npcs.values()) this.#showNpc(n);
    for (const m of this.monsters.values()) this.send(msg.monsterAppear(m));
    this.story?.placeEntered(place);
    if (place.expedition) this.expeditions.placeEntered(place);
    else if (place.zone) this.zone.placeEntered(place);
    else if (place.event) this.#bossEvent.placeEntered(place);
    this.game.crowd.enter(this);
  }

  #hideOthers(alone) {
    if (!this.features) return;
    this.features.set(ALONE, alone);
    this.game.crowd.hide(this, alone);
  }

  /** Chỗ đứng và hướng nhìn: ai chỉ có hình nhìn ngang thì quay về phía người chơi. */
  #stand(appr, at) {
    const { x, y } = cellCenter(...at);
    return { x, y, facing: this.game.art.facing(appr, x > this.position.x) };
  }

  /** list: [{ data, card, team, at }], data đã có chỉ số ra trận. */
  #showMonsters(list) {
    this.monsters = new Map(list.map((m, i) => [FIRST_MONSTER_UID + i, { ...m, uid: FIRST_MONSTER_UID + i, ...this.#stand(m.data.appr, m.at), alive: true }]));
    this.send([S2C.SCENE_MONSTERS, { monsters: [...this.monsters.values()].map((m) => ({ id: m.uid, x: m.at[0], y: m.at[1] })) }]);
  }

  /** Cho quái của một màn trong ải ra bản đồ, thay những quái cũ. */
  showFoes(foes) {
    this.#clearMonsters();
    this.#showMonsters(foes.map((foe) => ({ ...foe, card: null, data: stageStats(foe.data, foe, this.team.strength) })));
    for (const m of this.monsters.values()) this.send(msg.monsterAppear(m));
  }

  /** Cho các toán quái của chiến dịch ra bản đồ. Chỉ số tính lúc vào trận. squads: [{ data, at, squad, foes }]. */
  showSquads(squads) {
    this.#clearMonsters();
    this.#showMonsters(squads.map((s) => ({ ...s, card: null })));
    for (const m of this.monsters.values()) this.send(msg.monsterAppear(m));
  }

  /** Sự kiện boss của bản đồ đang đứng, undefined nếu không phải bản đồ sự kiện. */
  get #bossEvent() {
    return this[this.place?.event];
  }

  /** Đưa nhân vật tới một ô khác trên bản đồ đang đứng. */
  teleport([x, y]) {
    this.leftFrom = this.position;
    this.position = cellCenter(x, y);
    this.send(msg.adjustPlayer(PLAYER_UID, this.position));
    this.game.crowd.jumped(this);
  }

  removeMonster(monster) {
    monster.alive = false;
    this.send(msg.monsterDisappear(monster.uid));
  }

  /** Thêm một NPC vào bản đồ đang đứng. */
  showGuide(npc, uid = FIRST_NPC_UID + this.npcs.size) {
    const [x, y] = this.place.map.nearest(npc.at);
    const guide = { ...npc, uid, at: [x, y], ...this.#stand(npc.appr, [x, y]), shown: true, marked: false };
    this.npcs.set(uid, guide);
    this.send(msg.npcAppear(guide, false));
  }

  /** Giải liên server có nhà vô địch mới: thay tượng giữa làng, trao danh hiệu nếu là mình. */
  championChanged() {
    this.tournament?.honor();
    const statue = this.place?.key === TOWN && statueOf(this.game);
    if (!statue) return;
    const [old] = [...this.npcs.values()].filter((n) => n.id === statue.id);
    if (old?.shown) this.send(msg.npcDisappear(old.uid));
    this.showGuide(statue, old?.uid);
  }

  get foesLeft() {
    return [...this.monsters.values()].filter((m) => m.alive).length;
  }

  /** Đối thủ ở bãi luyện tập: nhẫn giả thật với kỹ năng thật, sức mạnh theo cấp người chơi. */
  #sparringPartners({ sparring }) {
    if (!sparring) return [];
    const { level } = this.character;
    return this.game.recruitable.pickSparring(level, sparring.length).map(({ ninja, card }, i) => ({
      at: sparring[i],
      card,
      data: { ...sparringStats(ninja, Math.max(1, level - 2 + i), this.team.strength), name: plainName(ninja.name) },
    }));
  }

  /** Đổi bản đồ mà không báo thì client để nguyên NPC và quái của bản đồ cũ. */
  #clearScene() {
    for (const n of this.npcs.values()) if (n.shown) this.send(msg.npcDisappear(n.uid));
    this.#clearMonsters();
  }

  #clearMonsters() {
    for (const m of this.monsters.values()) if (m.alive) this.send(msg.monsterDisappear(m.uid));
    this.monsters.clear();
  }

  /** NPC có thể chưa tới lúc xuất hiện trong cốt truyện, hoặc đã rời đi. */
  #showNpc(npc) {
    npc.shown = this.story ? this.story.isPresent(npc) : !npc.after;
    npc.marked = this.story?.hasQuestFor(npc.id) ?? false;
    if (npc.shown) this.send(msg.npcAppear(npc, npc.marked));
  }

  /** Cập nhật NPC và mũi tên nhiệm vụ. Client không gỡ được mũi tên, nên phải cho NPC hiện lại. */
  refreshNpcs() {
    for (const n of this.npcs.values()) {
      if (n.marked === this.story.hasQuestFor(n.id) && n.shown === this.story.isPresent(n)) continue;
      if (n.shown) this.send(msg.npcDisappear(n.uid));
      this.#showNpc(n);
    }
  }

  #leaveScene() {
    if (this.battle || !this.story || this.place.key === TOWN) return;
    this.enterPlace(TOWN);
  }

  /** Người chơi chọn một nơi trên bản đồ thế giới. Các chương thì client tự mở bảng ải, chỉ có làng là đi thẳng. */
  #goToMap({ seq }) {
    if (seq === msg.TOWN_POINT) this.#leaveScene();
  }

  #enterStage({ id }) {
    if (this.battle) return;
    this.guide?.fillFormation();
    this.story?.enterStage(id);
  }

  #sweep(data) {
    if (!this.battle) this.story?.campaign.sweep(data);
  }

  /** Ghi chỗ đứng mới, trả về false nếu không nhận. */
  #move({ x, y, pet }) {
    if (pet || this.battle || !this.position) return false;
    if (this.leftFrom) {
      const from = ({ x: a, y: b }) => Math.hypot(a - x, b - y);
      if (from(this.leftFrom) < from(this.position)) return false; // client báo trễ chỗ đứng trước khi dịch chuyển
      this.leftFrom = null;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y) || !this.place.map.canStand(x, y)) {
      this.send(msg.adjustPlayer(PLAYER_UID, this.position));
      return false;
    }
    this.position = { x: Math.round(x), y: Math.round(y) };
    if (this.place.key === TOWN) this.townPosition = this.position;
    return true;
  }

  #savePosition() {
    if (this.character && this.townPosition) characterService.savePosition(this.character, this.townPosition);
  }

  // ---- NPC và nhiệm vụ (chi tiết ở story.js) ----

  #clickNpc({ id, command }) {
    const npc = this.npcs.get(id);
    if (npc?.shown && this.place.expedition && !this.battle) return this.expeditions.talk(npc, command);
    if (npc?.shown && this.place.zone && !this.battle) return this.zone.talk(npc, command);
    if (npc?.shown && this.story && !this.battle) this.story.clickNpc(npc, command);
  }

  #claimQuest({ id }) {
    if (this.battle) return;
    if (this.achievements?.owns(id)) this.achievements.claim(id);
    else this.story?.claim(id);
  }

  #callFunction({ guide }) {
    if (guide === WAR_HELP) return this.war?.help();
    if (BOSS_HELP.includes(guide)) return this.#bossEvent?.tellPrizes();
    return this.battle || this.story?.callFunction(guide);
  }

  #dramaComplete({ dId }) {
    this.story?.dramaComplete(dId);
  }

  /** Cộng thưởng và cập nhật thanh trạng thái. items: mảng { item, count }. */
  reward(reward, items = []) {
    this.gain(reward, items);
    this.sendProgress();
  }

  /** Cộng thưởng mà chưa báo thanh trạng thái. Trả về false nếu có món bị mất vì hết chỗ. */
  gain(reward, items = []) {
    characterService.addReward(this.character, reward);
    this.achievements?.earned(reward);
    for (const key of ['gateChakra', 'transform']) this.metrics?.add(key, reward[key]);
    if (reward.gateChakra || reward.gateShards) this.gates.gain({ chakra: reward.gateChakra, shards: reward.gateShards });
    if (reward.vigour) this.wallet.addVigour(reward.vigour);
    if (reward.vipExp) this.wallet.addVipExp(reward.vipExp);
    if (reward.transform) this.transform.gain(reward.transform);
    const lost = items.filter(({ item, count }) => this.team.inventory.add(item, count) > 0);
    if (lost.length) this.notify('Hết chỗ chứa', 'Túi và kho đều đầy nên một số vật phẩm đã bị mất. Hãy bán bớt đồ.');
    return !lost.length;
  }

  /** Trang quản lý vừa sửa một sự kiện: gửi lại những phần mà client nhận một lần lúc vào game. */
  eventsChanged() {
    this.incomes?.refresh();
    this.holidayLogin?.start();
    this.bookmark?.start();
    this.buttons?.check();
  }

  knowsStep = (id) => !this.steps || this.steps.has(id);

  /**
   * Gọi sau khi đội thay đổi. Có người ở bậc mà client chưa biết, hay đã đi hết số bậc nạp sẵn, thì cho game tải lại để nạp tiếp, xem dictionary.js.
   * Đợi một chút vì trang quản lý có thể đổi cả đội một lượt.
   */
  checkSteps() {
    if (!this.steps || this.reloading) return;
    const { data: { upgrades }, recruitable } = this.game;
    const families = new Set([...this.team.owned].map(recruitable.familyOf));
    const needed = [...this.team.owned].flatMap((id) => [id, upgrades.get(id)]).concat(recruitable.list.filter((id) => !families.has(id)));
    if (needed.every((id) => !id || this.steps.has(id))) return;
    this.reloading = setTimeout(() => this.game.sessionOf(this.userId) === this && this.game.kick(this.userId), RELOAD_DELAY_MS);
  }

  /** Client chỉ có một hộp thông báo, cái sau đè cái trước. Lúc vào game có thể có nhiều tin nên gom lại thành một. */
  notify(title, text) {
    if (this.news) this.news.push([title, text]);
    else this.send(msg.messageBox(title, text));
  }

  #tellNews() {
    const { news } = this;
    this.news = null;
    if (news.length === 1) this.notify(...news[0]);
    else if (news.length) this.notify('Tin mới', news.map(([title, text]) => `[${title}]<br>${text}`).join('<br><br>'));
  }

  sendProgress() {
    this.send(msg.levelExp(this.character));
    if (this.shownLevel !== this.character.level) {
      this.game.crowd.changed(this);
      this.game.herald.leveled(this.character.name, this.shownLevel, this.character.level);
    }
    this.shownLevel = this.character.level;
    this.team.refresh();
    this.raids?.levelChanged();
    this.funds?.levelChanged();
    this.buttons?.check();
    this.tournament?.levelChanged();
    this.achievements?.refresh();
    this.guide?.check();
  }

  // ---- Vật phẩm (chi tiết ở inventory.js, workshop.js và shop.js) ----

  /** Báo chỉ số mới của người mặc. Với món trong túi thì báo nhân vật chính, để client vẽ lại bảng Cường hóa. */
  #gearChanged(wearer) {
    this.team.sendMember(wearer || msg.MAIN_FIGHTER_ID);
  }

  /** Mặc hộ một món, như khi người chơi tự mặc. */
  wear = (data) => this.#equip(data);

  #equip(data) {
    if (!this.team?.inventory.equip(data)) return;
    this.#gearChanged(data.ft);
    this.story.happened('equip');
  }

  #unequip(data) {
    const wearer = this.team?.inventory.unequip(data);
    if (wearer) this.#gearChanged(wearer);
  }

  #sellItems(data) {
    const earned = this.team?.inventory.sell(data) ?? {};
    if (!Object.keys(earned).length) return;
    characterService.addReward(this.character, earned);
    this.team.sendWallet();
  }

  #clearBoost({ id }) {
    if (this.team?.boosts.clear(id)) this.#boostsChanged();
  }

  /** Bùa đang dùng vừa đổi từ bên ngoài, ví dụ từ trang quản lý. */
  boostsChanged = () => this.#boostsChanged();

  #boostsChanged() {
    this.team.boosts.send();
    if (!this.appearanceMayChange()) this.game.crowd.changed(this); // người khác bấm vào thì thấy đủ bùa mới
    this.team.refresh();
  }

  /** Hình đang mang trên bản đồ và lúc ra trận: của mình hoặc của người đang biến hình thành. */
  get look() {
    return this.transform?.form?.appr ?? this.hero.appr;
  }

  /** Những gì người khác thấy trên bản đồ. */
  get appearance() {
    return { appr: this.look, pet: this.pets?.follower ?? this.team?.boosts.pet, boosts: this.insignia?.list() ?? [] };
  }

  /** Báo hình mới nếu hình biến thân, thú đi theo hoặc danh hiệu vừa đổi. Trả về true nếu có. */
  appearanceMayChange() {
    if (this.#lookKey === this.shownLook) return false;
    this.lookChanged();
    return true;
  }

  /** Chỉ những thứ nhìn thấy được: bùa thì chỉ tính cái đang hiện hình. */
  get #lookKey() {
    const { boosts, ...rest } = this.appearance;
    return JSON.stringify({ ...rest, shown: boosts.filter((b) => b.shown).map((b) => b.effect) });
  }

  lookChanged() {
    this.shownLook = this.#lookKey;
    const { name, level } = this.character;
    this.send(msg.playerChanged(PLAYER_UID, { name, level, ...this.appearance, mine: true }, this.position));
    this.game.crowd.changed(this);
    this.team.boosts.send();
    this.team.refresh();
  }

  #openArtSlot() {
    const refused = this.team?.openArtSlot();
    if (refused !== undefined) this.notify('Cấm thuật', refused ?? 'Đã mở ô cấm thuật thứ ba.');
  }

  #useItem({ guid }) {
    const entry = this.team?.inventory.find(guid, 'bag');
    if (!entry || this.battle) return;
    const { item } = entry;
    if (item.useLevel > this.character.level) {
      this.notify('Chưa dùng được', `Vật phẩm này cần cấp ${item.useLevel}.`);
      return;
    }
    if (this.smith.handles(item)) return void this.smith.use(item);
    if (item.type === ITEM.RECIPE) {
      this.workshop.openRecipe(entry);
      return;
    }
    if (item.type === ITEM.BOOST && !USABLES[item.id]) {
      const refused = this.team.boosts.use(item.boost);
      if (refused) this.notify('Chưa dùng được', refused);
      else {
        this.team.inventory.consume(entry);
        this.transform.cardUsed(item.id);
        this.#boostsChanged();
      }
      return;
    }
    if (item.id > INSTANT_CARD && this.team.recruitNow(item.id - INSTANT_CARD)) {
      this.team.inventory.consume(entry);
      return;
    }
    if (isHireCard(item.id, this.game.data.ninjas)) {
      if (this.team.hire(item.id - HIRE_CARD, HIRE_MS)) this.team.inventory.consume(entry);
      else this.notify('Chưa dùng được', 'Bạn đã có nhẫn giả này, hoặc nhẫn giả này không có hình trong file game.');
      return;
    }
    if (isContract(item.id)) {
      const refused = this.pets.summon(item.id);
      if (refused) this.notify('Chưa dùng được', refused);
      else this.team.inventory.consume(entry);
      return;
    }
    const { inventory } = this.team;
    if (item.id === COUPON && this.festival) {
      const why = this.festival.redeemCoupons();
      if (why) this.notify('Chưa dùng được', why);
      return;
    }
    if (item.id === ART_SCROLL && this.team.book.canOpenSlot && !this.team.book.hasExtraSlot) return void this.#openArtSlot();
    const opened = openItem(item, this.character.level, this.game.data, { has: (id) => inventory.count(id) > 0, hasPet: this.pets.has, coin: this.festival?.current.coin });
    if (!opened) {
      if (item.id === this.festival?.current.coin) return void this.notify(this.festival.coinName, 'Dùng để đổi quà ở trang Sự kiện của Cửa hàng.');
      this.notify('Chưa dùng được', 'Vật phẩm này không dùng trực tiếp, hoặc thuộc phần chưa có trong bản offline.');
      return;
    }
    if (opened.panel) return void this.send([S2C.OPEN_UI, { ui: opened.panel, param: 0 }]);
    if (opened.renames) return void this.send([S2C.RENAME, new BinaryWriter().int(0).end()]);
    const refused = this.#cannotOpen(item, opened);
    if (refused) {
      this.notify('Chưa dùng được', refused);
      return;
    }
    inventory.consume(entry);
    if (opened.daily) this.features.use(`item${item.id}`);
    if (opened.boost) {
      this.team.boosts.use(opened.boost, { force: true });
      this.#boostsChanged();
    }
    for (const id of opened.uses ?? []) inventory.take(id, 1);
    this.reward(opened.reward, opened.items);
    this.send(msg.awardHint(opened.reward, opened.items, this.game.itemMsg));
  }

  /** Điều kiện riêng của vài món (xem usables.js). Trả về lý do nếu chưa dùng được; tiền mở hộp bị trừ ở bước cuối. */
  /** Người chơi đánh dấu "không hỏi lại" ở một hộp xác nhận. */
  #stopAsking({ confirmId, check }) {
    if (!this.features || !Number.isInteger(confirmId) || confirmId < 0 || confirmId > CONFIRM_MOST) return;
    const others = this.features.get(CONFIRMED, []).filter((id) => id !== confirmId);
    this.features.set(CONFIRMED, check === 1 ? [...others, confirmId] : others);
  }

  /** Đổi tên bằng Sách Đổi tên. */
  #rename({ playername }) {
    const { inventory } = this.team ?? {};
    if (!inventory?.count(RENAME_BOOK)) return;
    try {
      const { name } = parse(createCharacterSchema, { name: playername, school: this.hero.school });
      characterService.rename(this.character, name);
    } catch (err) {
      if (!(err instanceof HttpError)) throw err;
      this.notify('Đổi tên', 'Tên không hợp lệ hoặc đã có người dùng.');
      return;
    }
    inventory.take(RENAME_BOOK, 1);
    this.send([S2C.RENAMED, new BinaryWriter().str(this.character.name).end()]);
    this.team.sendWallet();
    this.notify('Đổi tên', `Từ giờ bạn tên là ${this.character.name}.`);
  }

  #cannotOpen({ id }, { vip = 0, daily, heal, cost = 0, refused, needsBoost }) {
    if (refused) return refused;
    if (needsBoost && !this.team.boosts.active.some((b) => b.id === needsBoost)) return `Phải đang đeo ${this.game.data.boosts.get(needsBoost)?.name ?? 'huy hiệu bậc dưới'} thì mới nâng cấp được.`;
    if (this.wallet.vip.level < vip) return `Cần VIP ${vip}.`;
    if (daily && this.features.used(`item${id}`) >= daily) return 'Hôm nay đã dùng hết lượt.';
    if (heal && !this.expeditions.heal(heal)) return 'Chỉ dùng được khi máu chiến dịch chưa đầy.';
    if (cost && !this.team.pay({ gold: cost })) return `Cần ${cost} nguyên bảo hoặc phiếu.`;
    return null;
  }

  // ---- Trận đấu ----

  #startBattle({ id }) {
    if (this.battle || !this.story) return;
    const monster = this.monsters.get(id);
    if (monster?.alive && this.#distanceTo(monster) <= FIGHT_RANGE) this.#fight(monster);
    // Client coi như đang đánh từ lúc gửi yêu cầu. Không báo lại thì nó kẹt luôn: không đánh được nữa, nút đóng bản đồ cũng không chạy.
    if (!this.battle) this.send(msg.fightRefused());
  }

  /** Phân cảnh tự gọi trận đấu, dù nhân vật đang đứng ở đâu. Từ chối thì client kẹt trong phân cảnh. */
  #startDramaBattle({ id }) {
    const monster = this.monsters.get(id);
    if (!this.battle && this.story?.drama && monster?.alive) this.#fight(monster);
  }

  #distanceTo = ({ x, y }) => Math.hypot(x - this.position.x, y - this.position.y);

  /** Vào trận với quái còn sống gần nhất, bất kể xa gần. */
  fightNearest() {
    const [monster] = [...this.monsters.values()].filter((m) => m.alive).sort((a, b) => this.#distanceTo(a) - this.#distanceTo(b));
    if (monster && !this.battle) this.#fight(monster);
  }

  /** Kinh nghiệm và tiền khi hạ một đối thủ, đã tính vật phẩm tăng kinh nghiệm đang dùng. */
  battleSpoils(foe) {
    const reward = monsterReward(foe);
    return { ...reward, exp: Math.round(reward.exp * (this.team.boosts.battleExp + this.wallet.perk(PERK.BATTLE_EXP) / RATE)) };
  }

  /** Đánh một quái trên bản đồ. */
  #fight(monster) {
    const { data, card } = monster;
    if (monster.bossIndex !== undefined || monster.isMob) return this.#bossEvent.fight(monster);
    if (monster.squad !== undefined) return (this.place.zone ? this.zone : this.expeditions).fight(monster);
    this.fight({
      foes: [{ data, card, uid: monster.uid }],
      background: this.place.map.background,
      spoils: () => ({ reward: this.battleSpoils(data), items: card ? sparringLoot({ card, level: data.level }, this.game) : [] }),
      won: (battle) => {
        this.removeMonster(monster);
        if (this.place.respawn) this.#respawn(monster);
        this.story.battleWon(this.place, battle);
      },
    });
  }

  /**
   * Mở một trận. foes: đối thủ theo thứ tự ra trận [{ data, card, uid }], data đã có chỉ số ra trận.
   * spoils: trả về { reward, items } khi thắng; won, lost: gọi sau khi client đã nhận kết quả.
   * always: thua hay hòa cũng có spoils; red: chỉnh chỉ số từng người bên mình, trả về false thì người đó không ra trận; maxTurns, timeUp: số lượt tối đa và kết quả khi hết lượt, hết thì hòa;
   * recorded: ghi lại để xem lại được, bản ghi nằm ở battle.recording; pvp: đấu với bot như đấu với người chơi; rival, foeArts: chủ của đội đối thủ và cấm thuật của họ, xem sideOf trong rivals.js; drains: hai đội có rút được phần trăm máu của nhau không (quái và boss thì lúc nào cũng được); free: xem nhanh kết quả không tốn tiền; award: hàm viết gói phần thưởng; foes có ready thì data đã đủ thanh kỹ năng và thiên phú.
   */
  fight({ foes, background, spoils, won, lost = () => {}, always = false, free = false, pvp = false, drains = pvp, rival = null, foeArts = null, red = (spec) => spec, maxTurns, timeUp, award = msg.award, recorded = false }) {
    if (this.battle) return;
    if (this.team.boosts.expire()) this.#boostsChanged();
    const blue = foes.map(({ data, card, uid, ready }, i) => {
      if (ready) return data;
      // Đối thủ luyện tập dùng kỹ năng của nhẫn giả, mạnh dần theo cấp. Quái khác thì bảng dữ liệu đã ghi đúng mã từng chiêu.
      const skillLevel = card ? Math.min(10, 1 + Math.floor(data.level / 8)) : 1;
      return {
        ...data,
        battleId: ENEMY_BATTLE_ID + (uid ?? i),
        loadout: loadoutOf(data, this.game, Array(4).fill(skillLevel)),
        traits: traitsOf(data.talents, this.game.data.talents, pvp),
        badges: talentBadges(data.talents, this.game.data, pvp),
      };
    });
    this.battle = new Battle({ red: this.team.battleSpecs({ pvp }).map(red).filter(Boolean), blue, arts: this.team.battleArts(), foeArts, drains: { red: drains, blue: drains || !rival }, data: this.game.data, maxTurns, timeUp });
    Object.assign(this.battle, { rival, spoils, won, lost, always, free, award });
    const effects = this.game.battleEffects.of(this.battle);
    if (recorded) this.battle.recording = new Recording(this.battle, { red: playerOf(this), blue: rival, effects, background });
    for (const size of [2, 3]) if (this.battle.teams.red.length >= size) this.achievements?.best(`squad:${size}`, 1);
    const { id, name, level } = this.character;
    this.send([
      S2C.BATTLE_DATA,
      encodeStart(this.battle, { player: { guid: id, name, level, appr: this.look, boosts: this.team.boosts.list() }, rival, effects, background }),
    ]);
  }

  #nextTurn() {
    if (this.duel) return void this.duel.next(this);
    const { battle } = this;
    if (!battle || battle.result !== null) return;
    const attacker = battle.redActs ? battle.red : battle.blue;
    const turn = battle.nextTurn();
    battle.recording?.add(turn, attacker);
    // Kỹ năng do người chơi bấm đã báo lúc bấm, chỉ báo thêm kỹ năng do máy chọn.
    const packet = encodeTurn(battle, turn, attacker, !turn.isRed || battle.auto, !turn.isRed && Boolean(battle.rival));
    if (battle.result !== null) this.#battleReward();
    this.send([S2C.BATTLE_DATA, packet]);
    if (battle.result !== null) this.#endBattle();
  }

  #useSkill({ idx, powerup }) {
    if (this.duel) return this.duel.useSkill(this, { idx, powerup });
    if (this.battle) this.send([S2C.BATTLE_DATA, encodeSkillAck(this.battle.queueSkill(idx, powerup))]);
  }

  #useArt({ idx }) {
    if (this.duel) return this.duel.useArt(this, { idx });
    if (this.battle) this.send([S2C.BATTLE_DATA, encodeArtAck(this.battle.queueArt(idx))]);
  }

  #setAuto({ enable }) {
    if (this.duel) this.duel.setAuto(this, enable);
    else if (this.battle) this.battle.auto = Boolean(enable);
  }

  #skipBattle() {
    if (this.duel?.skip) return void this.duel.skip(this);
    if (!this.battle || this.duel || this.battle.result !== null) return;
    if (!this.battle.free && !this.wallet.perk(PERK.SKIP_BATTLE) && !this.team.pay({ gold: SKIP_PRICE })) {
      this.notify('Không đủ nguyên bảo', `Xem nhanh kết quả tốn ${SKIP_PRICE} nguyên bảo hoặc phiếu. Từ VIP 6 thì miễn phí.`);
      return;
    }
    if (this.battle.recording) this.battle.recording.playOut();
    else this.battle.finish();
    this.#battleReward();
    this.send([S2C.BATTLE_DATA, encodeResult(this.battle.result)]);
    this.#endBattle();
  }

  #leaveBattle() {
    this.duel?.leave(this);
    this.battle = null;
    this.#showNotices();
  }

  #showNotices() {
    for (const [title, text] of this.notices.splice(0)) this.notify(title, text);
  }

  /**
   * Hiện thông báo sau khi người chơi đóng bảng kết quả trận, để không che mất phần thưởng. Trận ở đấu trường thì client
   * không báo lúc đóng, nên quá một lúc cũng hiện.
   */
  notifyLater(title, text) {
    this.notices.push([title, text]);
    this.later(() => this.battle || this.#showNotices(), NOTICE_WAIT_MS);
  }

  /** Gửi phần thưởng trước kết quả. Thua cũng phải gửi (rỗng), nếu không client kẹt ở màn hình K.O. */
  #battleReward() {
    const { result, spoils, always, award } = this.battle;
    const { reward, items } = result === RED_WIN || always ? spoils(this.battle) : { reward: {}, items: [] };
    this.gain(reward, items);
    this.send(award(reward, items, this.game.itemMsg));
  }

  #endBattle() {
    const { battle } = this;
    this.battle = null;
    if (battle.result !== RED_WIN) return battle.lost(battle);
    this.sendProgress();
    battle.won(battle);
  }

  #respawn(monster) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      monster.alive = true;
      this.send(msg.monsterAppear(monster));
    }, RESPAWN_MS);
    this.timers.add(timer);
  }
}
