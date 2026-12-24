import * as userService from '../services/user.service.js';
import { HttpError } from '../utils/http-error.js';
import { idParamSchema, pageQuerySchema, parse, setDisabledSchema } from '../utils/validators.js';

export async function listUsers(req, res) {
  const paging = parse(pageQuerySchema, req.query);
  const { users, total } = await userService.listUsers(paging);
  res.json({ users: users.map((u) => u.toPublic()), total, ...paging });
}

export async function setDisabled(req, res) {
  const { id } = parse(idParamSchema, req.params);
  const { disabled } = parse(setDisabledSchema, req.body);
  if (id.toLowerCase() === req.user.id) throw new HttpError(400, 'SELF_DISABLE', 'Không thể tự khóa tài khoản của mình');
  const user = await userService.setDisabled(id, disabled);
  res.json({ user: user.toPublic() });
}
