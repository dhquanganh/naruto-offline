import { BinaryWriter } from './codec.js';
import { S2C } from './commands.js';
import { CURRENCY_CODE } from './currency.js';

export const guidOf = ({ uid }) => `pet-${uid}`;

const writeProps = (w, props) => w.list(props, (_, p) => w.ints(p.type, p.value));

/** Đọc bởi PetSimpleInfo của client. pet: xem Pets.#view. */
function writePet(w, { row, next, max, wearer, skills, fed, ...pet }) {
  w.str(guidOf(pet)).int(pet.kind).str(row.name).ints(row.appr, row.quality, pet.level, pet.exp, row.exp, wearer);
  writeProps(w, row.props).ints(max, Math.min(max, pet.level + 1), row.needLevel);
  writeProps(w, (next ?? row).props).ints(fed, -CURRENCY_CODE[row.currency], row.price);
  return w.list(row.skills.map((id) => skills.get(id)).filter(Boolean), (_, s) => w.int(s.id).str(s.name).int(pet.level).ints(s.prop.type, s.prop.value));
}

export const pets = (list) => [S2C.PETS, new BinaryWriter().list(list, writePet).end()];
/** crit: gấp mấy lần, 0 là không trúng. */
export const petTrained = ({ crit, gained, top, pet }) => [S2C.PET_TRAINED, writePet(new BinaryWriter().ints(crit, gained).bool(top), pet).end()];
export const petDowngraded = (fruit, pet) => [S2C.PET_DOWNGRADED, writePet(new BinaryWriter().int(fruit), pet).end()];
export const fastTrainingStopped = () => [S2C.PET_FAST_STOPPED, Buffer.alloc(0)];
export const starCost = (itemId) => [S2C.PET_STAR_COST, new BinaryWriter().int(itemId).end()];
export const starRolled = (pet) => [S2C.PET_STAR_ROLLED, writePet(new BinaryWriter(), pet).end()];
export const starKept = (pet) => [S2C.PET_STAR_KEPT, writePet(new BinaryWriter(), pet).end()];
