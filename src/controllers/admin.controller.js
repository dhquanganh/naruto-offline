import { GROUPS } from '../game/art/effect-gallery.js';
import { BUFF_STATS, COLORS, MOST_EFFECTS } from '../game/custom-buffs.js';
import { MONEY, MOST_THINGS, SHOP_MONEY } from '../game/settings/fields.js';
import { register, setPassword } from '../services/auth.service.js';
import * as characterService from '../services/character.service.js';
import * as userService from '../services/user.service.js';
import { HttpError } from '../utils/http-error.js';
import {
  addItemSchema, addNinjasSchema, addPetSchema, allPowerSchema, boostSchema, buffParamSchema, buffSchema, changeNinjaSchema, elitesSchema, entryParamSchema, eventsQuerySchema, fighterPowerSchema, formationSchema, giveBuffSchema, heroProgressSchema, idParamSchema, itemParamSchema,
  newHeroSchema, pageQuerySchema, parse, pictureSchema, questSchema, registerSchema, resetPasswordSchema, sharedPowerSchema, skillsSchema, updateItemSchema, updatePetSchema, updateUserSchema,
} from '../utils/validators.js';

const gameOf = (req) => req.app.get('game');
const idOf = (req) => parse(idParamSchema, req.params).id;

/** Nhân vật chỉ xem và sửa được khi server đã có file game, vì cần các bảng dữ liệu trong đó. */
function masterOf(req) {
  const game = gameOf(req);
  if (!game) throw new HttpError(503, 'NO_GAME_FILES', 'Server chưa có đủ file game. Hãy chạy play.bat một lần để thêm.');
  return game.master;
}

/** Tài khoản cùng toàn bộ dữ liệu nhân vật. Mọi thao tác sửa đều trả về đúng dạng này để trang vẽ lại. Địa chỉ có ?power thì kèm các hệ thống sức mạnh. */
function detail(req, id) {
  const user = userService.getUser(id);
  const master = gameOf(req)?.master;
  const character = master?.describe(id) ?? null;
  return { user, status: master?.status(id) ?? 'offline', character, ...(character && 'power' in req.query && { power: master.power(id).describe() }) };
}

/** Bọc một thao tác sửa: kiểm tra tài khoản, làm, rồi trả về dữ liệu mới. */
const edit = (change) => async (req, res) => {
  const id = idOf(req);
  userService.getUser(id);
  const extra = await change(req, id);
  res.json({ ...detail(req, id), ...extra });
};

const notSelf = (req, id, message) => {
  if (id === req.user.id) throw new HttpError(400, 'SELF_EDIT', message);
};

// ---- Tài khoản ----

export function listUsers(req, res) {
  const query = parse(pageQuerySchema, req.query);
  const { users, total } = userService.listUsers(query);
  const game = gameOf(req);
  res.json({
    users: users.map(({ character, ...user }) => ({
      ...user,
      status: game?.master.status(user.id) ?? 'offline',
      character: character && { name: character.name, level: character.level, appr: game?.data.ninjas.get(character.heroId)?.appr ?? character.heroId },
    })),
    total,
    page: query.page,
    limit: query.limit,
  });
}

export async function createUser(req, res) {
  const user = await register(parse(registerSchema, req.body));
  res.status(201).json(detail(req, user.id));
}

export const showUser = edit(() => {});

export const updateUser = edit((req, id) => {
  const changes = parse(updateUserSchema, req.body);
  if (changes.disabled) notSelf(req, id, 'Không thể tự khóa tài khoản của mình');
  if (changes.role) notSelf(req, id, 'Không thể tự đổi quyền của mình');
  userService.updateUser(id, changes);
  if (changes.disabled) gameOf(req)?.kick(id);
});

export const resetPassword = edit(async (req, id) => {
  const { password } = parse(resetPasswordSchema, req.body);
  await setPassword(id, password, id === req.user.id ? req.session.id : undefined);
});

export const kick = edit((req, id) => { gameOf(req)?.kick(id); });

export function deleteUser(req, res) {
  const id = idOf(req);
  notSelf(req, id, 'Không thể tự xóa tài khoản của mình');
  userService.getUser(id);
  gameOf(req)?.kick(id);
  userService.deleteUser(id);
  res.status(204).end();
}

// ---- Danh mục ----

export function catalog(req, res) {
  masterOf(req);
  res.json(gameOf(req).catalog);
}
const picturesOf = (req) => {
  masterOf(req);
  return gameOf(req).pictures;
};
const itemIdOf = (req) => parse(itemParamSchema, req.params).item;
export const changePicture = (req, res) => res.json({ item: picturesOf(req).change(itemIdOf(req), parse(pictureSchema, req.body)) });
export const resetPicture = (req, res) => res.json({ item: picturesOf(req).reset(itemIdOf(req)) });

// ---- Sự kiện ----

const settingsOf = (req) => {
  masterOf(req);
  return gameOf(req).settings;
};
export const listEvents = (req, res) => res.json({ events: settingsOf(req).list(parse(eventsQuerySchema, req.query).group), money: MONEY, mostThings: MOST_THINGS });
export const previewEvent = (req, res) => res.json({ previews: settingsOf(req).preview(req.params.key, req.body) });
export const saveEvent = (req, res) => res.json({ event: settingsOf(req).save(req.params.key, req.body) });
export const resetEvent = (req, res) => res.json({ event: settingsOf(req).reset(req.params.key) });

// ---- Buff tự tạo ----

const buffsOf = (req) => {
  masterOf(req);
  return gameOf(req).buffs;
};
/** Hiệu ứng có sẵn để gắn cho buff. url: ảnh xem trước, null nếu không có. */
const looksOf = (req) => {
  const { effects } = gameOf(req);
  return { groups: GROUPS, list: effects.list.map((e) => ({ ...e, url: effects.preview(e.id) ? `/admin/effects/${e.id}.svg` : null })) };
};
const buffIdOf = (req) => parse(buffParamSchema, req.params).buff;

export const listBuffs = (req, res) => {
  const buffs = buffsOf(req);
  res.json({ buffs: buffs.list.map(buffs.describe), stats: BUFF_STATS, colors: COLORS, mostEffects: MOST_EFFECTS, looks: looksOf(req), shopMoney: SHOP_MONEY, events: settingsOf(req).list().map(({ key, name }) => ({ key, name })) });
};
export const createBuff = (req, res) => {
  const buffs = buffsOf(req);
  res.status(201).json({ buff: buffs.describe(buffs.create(parse(buffSchema, req.body))) });
};
export const updateBuff = (req, res) => {
  const buffs = buffsOf(req);
  res.json({ buff: buffs.describe(buffs.update(buffIdOf(req), parse(buffSchema, req.body))) });
};
export const removeBuff = (req, res) => {
  buffsOf(req).remove(buffIdOf(req));
  res.status(204).end();
};
export const giveBuff = (req, res) => {
  const id = buffIdOf(req);
  if (!buffsOf(req).list.some((b) => b.id === id)) throw new HttpError(404, 'BUFF_NOT_FOUND', 'Không có buff này');
  res.json(masterOf(req).giveBuff(id, parse(giveBuffSchema, req.body)));
};

// ---- Nhân vật ----

export const createCharacter = edit((req, id) => {
  const master = masterOf(req);
  if (characterService.findByOwner(id)) throw new HttpError(409, 'HAS_CHARACTER', 'Tài khoản này đã có nhân vật');
  const hero = parse(newHeroSchema, req.body);
  if (master.status(id) !== 'offline') gameOf(req).kick(id); // đang ở màn hình tạo nhân vật
  characterService.createCharacter(id, hero);
});

export const updateCharacter = edit((req, id) => masterOf(req).setProgress(id, parse(heroProgressSchema, req.body)));

export const updateIdentity = edit((req, id) => {
  masterOf(req).setIdentity(id, parse(newHeroSchema, req.body));
});

export const deleteCharacter = edit((req, id) => {
  masterOf(req);
  gameOf(req).kick(id);
  const character = characterService.findByOwner(id);
  if (character) characterService.deleteCharacter(id, character.id);
});

export const updateSkills = edit((req, id) => masterOf(req).setSkills(id, parse(skillsSchema, req.body)));
export const updateQuest = edit((req, id) => masterOf(req).setQuest(id, parse(questSchema, req.body).quest));
export const updateElites = edit((req, id) => masterOf(req).setElites(id, parse(elitesSchema, req.body).last));

// ---- Vật phẩm ----

const entryOf = (req) => parse(entryParamSchema, req.params).entry;

export const addItem = edit((req, id) => ({ added: masterOf(req).addItem(id, parse(addItemSchema, req.body)) }));
export const updateItem = edit((req, id) => masterOf(req).updateItem(id, entryOf(req), parse(updateItemSchema, req.body)));
export const removeItem = edit((req, id) => masterOf(req).removeItem(id, entryOf(req)));

// ---- Nhẫn giả ----

export const addNinjas = edit((req, id) => ({ added: masterOf(req).addNinjas(id, parse(addNinjasSchema, req.body).ids) }));
export const changeNinja = edit((req, id) => masterOf(req).changeNinja(id, entryOf(req), parse(changeNinjaSchema, req.body).to));
export const maxRanks = edit((req, id) => ({ changed: masterOf(req).maxRanks(id) }));
export const removeNinja = edit((req, id) => masterOf(req).removeNinja(id, entryOf(req)));
export const updateFormation = edit((req, id) => masterOf(req).setFormation(id, parse(formationSchema, req.body).slots));

// ---- Các hệ thống sức mạnh ----

const powerOf = (req, id) => masterOf(req).power(id);

export const updateShared = edit((req, id) => powerOf(req, id).setShared(parse(sharedPowerSchema, req.body)));
export const updateAll = edit((req, id) => powerOf(req, id).setAll(parse(allPowerSchema, req.body)));
export const updateFighter = edit((req, id) => powerOf(req, id).setFighter(entryOf(req), parse(fighterPowerSchema, req.body)));
export const unlockTalents = edit((req, id) => powerOf(req, id).unlockTalents(entryOf(req)));

export const addPet = edit((req, id) => powerOf(req, id).addPet(parse(addPetSchema, req.body)));
export const updatePet = edit((req, id) => powerOf(req, id).setPet(entryOf(req), parse(updatePetSchema, req.body)));
export const removePet = edit((req, id) => powerOf(req, id).removePet(entryOf(req)));

export const addBoost = edit((req, id) => masterOf(req).addBoost(id, parse(boostSchema, req.body).id));
export const removeBoost = edit((req, id) => powerOf(req, id).removeBoost(entryOf(req)));
