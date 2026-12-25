const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { GAME_PORT, WEB_PORT } = require('./settings');

const STOP_WAIT_MS = 8000; // server lưu dữ liệu xong thì tự thoát, quá lâu mới phải ép

/** Địa chỉ của máy này trong mạng, để máy khác gõ vào. */
const localAddresses = () => Object.values(os.networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal).map((n) => n.address);

/** Biến môi trường cho server. Chơi một mình thì để hệ điều hành chọn cổng trống; cho máy khác vào thì cổng phải cố định. */
function environmentFor(shared) {
  const env = { ...process.env, CAPTURE_UNKNOWN: 'false', HOST: '127.0.0.1', PORT: '0', GAME_PORT: '0', ALLOWED_HOSTS: '127.0.0.1,localhost' };
  if (shared) Object.assign(env, { HOST: '0.0.0.0', PORT: String(WEB_PORT), GAME_PORT: String(GAME_PORT), ALLOWED_HOSTS: ['127.0.0.1', 'localhost', ...localAddresses()].join(',') });
  delete env.NODE_OPTIONS;
  delete env.ELECTRON_RUN_AS_NODE;
  return env;
}

/** Server chạy kèm client, xem scripts/embedded.js về cách hai bên nói chuyện. dir: thư mục server; logFile: nơi ghi nhật ký. */
class ServerProcess {
  constructor(dir, logFile) {
    Object.assign(this, { dir, logFile, child: null, ready: false, waiting: new Map() });
  }

  /** Chờ một dòng trả lời bắt đầu bằng từ này. */
  _answer(word) {
    return new Promise((resolve, reject) => this.waiting.set(word, { resolve, reject }));
  }

  _line(line) {
    const [, word, rest] = /^(READY|ADMIN|ERROR) (.*)$/.exec(line) || [];
    if (!word) return void this.log.write(`${line}\n`);
    if (word === 'ERROR') return this._fail(new Error(rest));
    const one = this.waiting.get(word);
    this.waiting.delete(word);
    return one && one.resolve(rest);
  }

  _fail(err) {
    for (const { reject } of this.waiting.values()) reject(err);
    this.waiting.clear();
  }

  /** Trả về cổng web của server. onexit: gọi khi server tự tắt giữa chừng. */
  async start({ shared, onexit }) {
    const node = path.join(this.dir, process.platform === 'win32' ? 'node.exe' : 'node');
    this.log = fs.createWriteStream(this.logFile);
    const child = spawn(node, ['--disable-warning=ExperimentalWarning', path.join('scripts', 'embedded.js')], { cwd: this.dir, env: environmentFor(shared), windowsHide: true });
    this.child = child;
    let rest = '';
    child.stdout.setEncoding('utf8').on('data', (text) => {
      const lines = (rest + text).split(/\r?\n/);
      rest = lines.pop();
      lines.forEach((line) => this._line(line));
    });
    child.stderr.setEncoding('utf8').on('data', (text) => this.log.write(text));
    child.stdin.on('error', () => {}); // server đã tắt
    child.on('error', (err) => this._fail(new Error(`Không chạy được server: ${err.message}`)));
    child.on('exit', () => {
      const wasReady = this.ready;
      Object.assign(this, { child: null, ready: false });
      this._fail(new Error('Server đã tắt. Xem nhat-ky.txt để biết lý do.'));
      if (wasReady && !this.stopping) onexit();
    });
    const { port } = JSON.parse(await this._answer('READY'));
    this.ready = true;
    return port;
  }

  /** Địa chỉ vào thẳng trang quản lý, dùng được một lần. */
  adminLink() {
    if (!this.child) return Promise.reject(new Error('Server chưa chạy.'));
    const answer = this._answer('ADMIN');
    this.child.stdin.write('admin\n');
    return answer;
  }

  /** Đóng stdin là server tự lưu rồi thoát. */
  stop() {
    this.stopping = true;
    const { child } = this;
    if (!child) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => child.kill(), STOP_WAIT_MS);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
      child.stdin.end();
    });
  }
}

module.exports = { ServerProcess, localAddresses };
