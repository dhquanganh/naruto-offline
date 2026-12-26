import { SESSION_COOKIE } from '../middlewares/auth.js';
import { personalResources } from '../middlewares/personal-files.js';
import * as authService from '../services/auth.service.js';
import * as sessionService from '../services/session.service.js';
import { HttpError } from '../utils/http-error.js';
import { watch as watchReplay } from '../game/replay.js';
import { loginSchema, parse, registerSchema, topUpSchema } from '../utils/validators.js';

/*
 * Launcher đọc chữ trên MỌI trang nó tải xong:
 *   - có "OK200" thì mở /launcher/login.php
 *   - có "FAIL"  thì mở /startpage.php
 * Vì vậy không trang nào khác được chứa hai chuỗi này, nếu không launcher sẽ chuyển trang liên tục.
 */
export function handshake(req, res) {
  res.type('text').send('OK200');
}

/** Tạo phiên đăng nhập mới và gắn cookie cho trình duyệt. */
export function startSession(req, res, user) {
  const { sessionTtlMs, cookieSecure } = req.app.get('config');
  const { token, expiresAt } = sessionService.createSession(user, { ttlMs: sessionTtlMs, userAgent: req.get('user-agent'), ip: req.ip });
  res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: cookieSecure, expires: expiresAt });
}

const FORMS = {
  login: { view: 'login', title: 'Đăng nhập', schema: loginSchema, submit: authService.login },
  register: { view: 'register', title: 'Đăng ký', schema: registerSchema, submit: authService.register },
};

export const showForm = (name) => (req, res) => {
  if (req.user) return res.redirect('/play');
  const { view, title } = FORMS[name];
  res.render(view, { title, error: null, username: '' });
};

export const submitForm = (name) => async (req, res) => {
  const { view, title, schema, submit } = FORMS[name];
  let user;
  try {
    user = await submit(parse(schema, req.body));
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    const username = String(req.body?.username ?? '').toLowerCase().slice(0, 20);
    return res.status(err.status).render(view, { title, error: err.message, username });
  }
  startSession(req, res, user);
  res.redirect(303, '/play');
};

export function logout(req, res) {
  if (req.session) sessionService.revokeSession(req.user.id, req.session.id);
  res.clearCookie(SESSION_COOKIE);
  res.redirect(303, '/launcher/login.php');
}

/** Các mốc nạp có sẵn trên trang nạp. */
const PACKS = [100, 500, 1000, 5000, 10_000, 50_000, 100_000, 500_000];

function renderTopUp(req, res, { error = null, done = null, status = 200 } = {}) {
  const game = req.app.get('game');
  let balance = null;
  let reason = error;
  try {
    balance = game?.master.balance(req.user.id) ?? null;
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    reason ??= err.message;
  }
  res.status(status).render('top-up', { title: 'Nạp nguyên bảo', username: req.user.username, balance, packs: PACKS, error: reason, done });
}

export const showTopUp = (req, res) => renderTopUp(req, res);

/** Bản offline không thu tiền: nạp bao nhiêu cũng được, nguyên bảo và kinh nghiệm VIP vào ngay. */
export function topUp(req, res) {
  try {
    const { amount } = parse(topUpSchema, req.body);
    const game = req.app.get('game');
    if (!game) throw new HttpError(503, 'NO_GAME_FILES', 'Server chưa có đủ file game.');
    game.master.topUp(req.user.id, amount);
    renderTopUp(req, res, { done: amount });
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    renderTopUp(req, res, { error: err.message, status: err.status });
  }
}

export function play(req, res) {
  const { gameRoot } = req.app.get('config');
  const game = req.app.get('game');
  const { username } = req.user;
  if (!game) return res.render('play', { title: 'Vào game', username, gameRoot, swfUrl: null, flashvars: '' });

  game.prepareSteps(req.user.id);
  // Đúng bộ tham số mà Client.swf đọc lúc khởi động.
  const flashvars = new URLSearchParams({
    serverip: req.hostname,
    serverport: game.port,
    gamepath: `/${gameRoot}/`,
    respath: personalResources(gameRoot, req.user.id),
    username,
    token: game.tickets.issue(req.user.id),
    source: 'default',
    servername: 'Offline',
    time: 0,
    fcm: 0,
    regdate: 0,
    phoneprize: 2,
    isdebug: '',
    policyfileport: 0,
    rechargeurl: `http://${req.get('host')}/nap`, // nút Nạp trong game
    // Các nút Xem lại: của giải liên server và của đấu trường. Client ghép mã trận vào cuối.
    playerurl: `http://${req.get('host')}/xem-tran?id=`,
    playerurl2: `http://${req.get('host')}/xem-tran?id=`,
  });
  res.set('Cache-Control', 'no-store'); // mỗi lần mở trang cần một vé mới
  // Khi mất kết nối, game tự tải lại trang bằng địa chỉ "javascript:", nên riêng trang này phải cho phép.
  res.set('Content-Security-Policy', `${res.get('Content-Security-Policy')};script-src 'self' 'unsafe-inline'`);
  return res.render('play', { title: 'Vào game', username, gameRoot, swfUrl: `/${gameRoot}/Game/Client.swf`, flashvars: String(flashvars) });
}

/** Client mở trang này khi người chơi bấm Xem lại: server phát trận ngay trong game đang mở, còn trang thì tự đóng. */
export function watch(req, res) {
  const session = req.app.get('game')?.sessionOf(req.user.id);
  const problem = watchReplay(session, Number.parseInt(req.query.id, 10) || 0);
  res.set('Cache-Control', 'no-store').render('watch', { title: 'Xem lại trận đấu', problem });
}
