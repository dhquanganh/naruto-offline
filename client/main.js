/*
 * Client riêng cho Naruto Offline: một cửa sổ Electron 11 (bản cuối còn chạy được Flash) mở server nằm cùng thư mục, server ở máy khác, hoặc server của play.bat.
 * Thư mục hoàn chỉnh do scripts/pack.js tạo ra. Electron 11 dùng Node 12 nên file ở đây viết theo kiểu CommonJS.
 */
const { spawn } = require('child_process');
const { BrowserWindow, Menu, app, dialog, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { ServerProcess, localAddresses } = require('./server-process');
const { DEFAULT_TEXT, WEB_PORT, parseLaunch, parseSettings } = require('./settings');

const NAME = 'Naruto Offline';
const HOME = path.dirname(process.execPath);
const DATA = path.join(HOME, 'client-data'); // cookie, bộ nhớ tạm, cỡ cửa sổ
const SETTINGS_FILE = path.join(HOME, 'cai-dat.txt');
const LOG_FILE = path.join(HOME, 'nhat-ky.txt');
const SIZE_FILE = path.join(DATA, 'window.json');
const ICON = path.join(__dirname, 'icon.ico');
const FLASH = path.join(HOME, 'flash', process.platform === 'win32' ? 'pepflashplayer.dll' : 'libpepflashplayer.so');
const FLASH_VERSION = '32.0.0.223'; // bản đi kèm launcher
const FIRST_SIZE = { width: 1400, height: 820 };
const LEAST_SIZE = { minWidth: 1000, minHeight: 600 };

const server = new ServerProcess(path.join(HOME, 'server'), LOG_FILE);
const windows = new Map(); // số thứ tự cửa sổ -> BrowserWindow
let settings = { server: null, shared: false };
let launch = parseLaunch(process.argv); // khác null là do play.bat mở, xem settings.js
let origin = null; // địa chỉ server, null khi chưa sẵn sàng

app.setPath('userData', DATA);
app.commandLine.appendSwitch('ppapi-flash-path', FLASH);
app.commandLine.appendSwitch('ppapi-flash-version', FLASH_VERSION);

// ---- Cửa sổ ----

/** URL tự bỏ cổng 80, nên phải viết địa chỉ của mình theo đúng kiểu đó thì so mới khớp. */
const originOf = ({ host, port }) => new URL(`http://${host}:${port}`).origin;
const isOurs = (url) => {
  try { return new URL(url).origin === origin; } catch (err) { return false; }
};

const NOTICE = fs.readFileSync(path.join(__dirname, 'start.html'), 'utf8');
const escape = (text) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Trang chờ, hoặc trang báo lỗi nếu có error. */
function showNotice(win, error) {
  const words = error ? { kind: 'error', title: 'Chưa vào được game', text: `${error} Sau đó bấm Game > Tải lại.` } : { kind: '', title: 'Đang mở game…', text: 'Lần đầu có thể mất vài giây.' };
  const html = NOTICE.replace(/\{\{(\w+)\}\}/g, (_, key) => escape(words[key]));
  win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {}); // trang khác mở đè lên thì thôi
}
const showGame = (win) => win.loadURL(`${origin}/play`).catch((err) => {
  if (err.code === 'ERR_ABORTED') return undefined; // trang tự chuyển sang màn hình đăng nhập
  if (launch) return showNotice(win, 'Server đã tắt. Hãy đóng game rồi chạy lại play.bat, và giữ cửa sổ lệnh của nó mở trong lúc chơi.');
  return showNotice(win, `Không vào được server ${origin.replace('http://', '')}. Hãy kiểm tra máy chủ đang bật và tường lửa của nó.`);
});

function readSize() {
  try { return JSON.parse(fs.readFileSync(SIZE_FILE, 'utf8')); } catch (err) { return {}; }
}
function saveSize(win) {
  try { fs.writeFileSync(SIZE_FILE, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch (err) { /* thư mục chỉ đọc thì thôi */ }
}

/** Chỉ cho mở trang của server. Trang mở thêm (như trang nạp) hiện trong một cửa sổ nhỏ dùng chung đăng nhập. */
function guard(win, partition) {
  const { webContents } = win;
  webContents.on('will-navigate', (event, url) => { if (!isOurs(url)) event.preventDefault(); });
  webContents.on('new-window', (event, url) => {
    event.preventDefault();
    if (!isOurs(url)) return;
    const child = new BrowserWindow({ parent: win, width: 920, height: 720, title: NAME, icon: ICON, backgroundColor: '#1f2628', show: false, webPreferences: { partition, contextIsolation: true } });
    child.once('ready-to-show', () => child.show()); // trang Xem lại tự đóng ngay, đợi vẽ xong mới hiện thì nó không nháy lên
    child.removeMenu();
    guard(child, partition);
    child.webContents.on('will-navigate', (_, next) => { if (new URL(next).pathname === '/play') child.close(); }); // liên kết "Vào game": game đang mở sẵn ở cửa sổ chính
    child.loadURL(url);
  });
}

/** Mỗi cửa sổ giữ đăng nhập riêng, nên mở hai cửa sổ thì chơi được hai tài khoản. */
function openWindow() {
  let number = 1;
  while (windows.has(number)) number += 1;
  const partition = number === 1 ? 'persist:main' : `persist:window-${number}`;
  const { maximized, ...bounds } = number === 1 ? readSize() : {};
  const win = new BrowserWindow({ ...FIRST_SIZE, ...bounds, ...LEAST_SIZE, title: number === 1 ? NAME : `${NAME} (${number})`, icon: ICON, backgroundColor: '#000000', webPreferences: { partition, plugins: true, contextIsolation: true } });
  if (maximized) win.maximize();
  windows.set(number, win);
  win.on('page-title-updated', (event) => event.preventDefault());
  win.on('close', () => { if (number === 1) saveSize(win); });
  win.on('closed', () => windows.delete(number));
  win.webContents.on('plugin-crashed', () => showNotice(win, 'Flash vừa bị lỗi. Hãy đóng bớt chương trình khác nếu máy đang nặng.'));
  win.webContents.session.setPermissionRequestHandler((contents, permission, answer) => answer(false));
  guard(win, partition);
  if (origin) showGame(win);
  else showNotice(win);
  return win;
}

// ---- Khởi động ----

function readSettings() {
  if (!fs.existsSync(SETTINGS_FILE)) fs.writeFileSync(SETTINGS_FILE, DEFAULT_TEXT.replace(/\n/g, '\r\n'));
  return parseSettings(fs.readFileSync(SETTINGS_FILE, 'utf8'));
}

const tellAll = (error) => { for (const win of windows.values()) showNotice(win, error); };

/** Đọc cài đặt, mở server nếu chơi trên máy này, rồi vào game. */
async function start() {
  tellAll();
  try {
    if (!fs.existsSync(FLASH)) throw new Error('Thiếu file Flash trong thư mục flash. Hãy đóng gói lại client.');
    if (!launch) settings = readSettings();
    if (launch) origin = originOf(launch);
    else if (settings.server) origin = originOf(settings.server);
    else {
      const port = await server.start({ shared: settings.shared, onexit: () => { origin = null; tellAll('Server vừa tắt. Xem nhat-ky.txt để biết lý do.'); } });
      origin = originOf({ host: '127.0.0.1', port });
    }
  } catch (err) {
    origin = null;
    return tellAll(err.message);
  }
  setMenu();
  for (const win of windows.values()) showGame(win);
  return undefined;
}

// ---- Menu ----

const focused = () => BrowserWindow.getFocusedWindow() || windows.values().next().value;
const inform = (message, detail) => dialog.showMessageBox(focused(), { type: 'info', title: NAME, message, detail, noLink: true });

function reload() {
  if (!origin && !server.child) return void start();
  const win = focused();
  return origin && win && showGame(win);
}

async function switchAccount() {
  const win = focused();
  if (!win || !origin) return;
  await win.webContents.session.clearStorageData({ storages: ['cookies'] });
  showGame(win);
}

/** Trang quản lý cần trình duyệt mới hơn Electron 11, nên mở bằng trình duyệt của máy. */
async function openAdmin() {
  if (launch) {
    const failed = () => inform('Chưa mở được trang quản lý', 'Hãy bấm đúp admin.bat trong thư mục của play.bat để xem lý do.');
    // Làm đúng như bấm admin.bat: script đó thấy server đang chạy thì chỉ mở trình duyệt.
    spawn(launch.node, ['--disable-warning=ExperimentalWarning', path.join('scripts', 'admin.js'), '--no-server'], { cwd: launch.project, windowsHide: true, stdio: 'ignore' })
      .on('error', failed).on('exit', (code) => code && failed());
    return;
  }
  try { shell.openExternal(await server.adminLink()); } catch (err) { inform('Chưa mở được trang quản lý', err.message); }
}

const showAddress = () => (settings.shared
  ? inform('Máy khác vào chơi bằng cách ghi một trong các địa chỉ này vào cai-dat.txt của họ, ở dòng may-chu:', `${localAddresses().join('\n') || 'Máy này chưa nối mạng.'}\n\nNếu Windows hỏi về tường lửa thì chọn cho phép. Server dùng cổng ${WEB_PORT} và 9010.`)
  : inform('Máy khác chưa vào được', 'Mở Cài đặt, sửa dòng cho-may-khac-vao thành "co", lưu lại rồi mở lại game.'));

function setMenu() {
  const isLocal = !settings.server;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Game', submenu: [
      { label: 'Tải lại', accelerator: 'F5', click: reload },
      { label: 'Thêm cửa sổ (tài khoản khác)', click: openWindow },
      { label: 'Đổi tài khoản', click: switchAccount },
      { type: 'separator' },
      { label: 'Thoát', role: 'quit' },
    ] },
    { label: 'Hiển thị', submenu: [{ label: 'Toàn màn hình', accelerator: 'F11', role: 'togglefullscreen' }] },
    { label: 'Server', submenu: [
      { label: 'Trang quản lý', enabled: isLocal, click: openAdmin },
      ...(launch ? [] : [{ label: 'Địa chỉ cho máy khác vào', enabled: isLocal, click: showAddress }]),
      { type: 'separator' },
      ...(launch ? [] : [{ label: 'Cài đặt', click: () => shell.openPath(SETTINGS_FILE) }]),
      { label: 'Mở thư mục game', click: () => shell.openPath(launch ? launch.project : HOME) },
    ] },
  ]));
}

// ---- Vòng đời ----

if (!app.requestSingleInstanceLock()) app.quit(); // hai server cùng ghi một database thì hỏng dữ liệu
else {
  app.on('second-instance', (event, argv) => {
    const again = parseLaunch(argv);
    if (launch && again) {
      launch = again;
      if (again.fresh) start(); // play.bat vừa mở lại server
    }
    const win = focused();
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.on('window-all-closed', () => app.quit());
  let isStopped = false;
  app.on('will-quit', (event) => {
    if (isStopped) return;
    event.preventDefault();
    server.stop().then(() => { isStopped = true; app.quit(); });
  });
  app.whenReady().then(() => {
    session.fromPartition('persist:main'); // tạo sẵn thư mục dữ liệu trước khi ghi cỡ cửa sổ
    setMenu();
    openWindow();
    return start();
  });
}
