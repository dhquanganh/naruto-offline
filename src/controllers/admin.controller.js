import * as userService from '../services/user.service.js';
import { HttpError } from '../utils/http-error.js';
import { idParamSchema, pageQuerySchema, parse, setDisabledSchema } from '../utils/validators.js';

export function listUsers(req, res) {
  const paging = parse(pageQuerySchema, req.query);
  const { users, total } = userService.listUsers(paging);
  res.json({ users: users, total, ...paging });
}

export function setDisabled(req, res) {
  const { id } = parse(idParamSchema, req.params);
  const { disabled } = parse(setDisabledSchema, req.body);
  if (id === req.user.id) throw new HttpError(400, 'SELF_DISABLE', 'Không thể tự khóa tài khoản của mình');
  const user = userService.setDisabled(id, disabled);
  res.json({ user });
}
