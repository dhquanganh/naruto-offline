/* Đọc file cai-dat.txt nằm cạnh file .exe. Mỗi dòng "tên = giá trị", dòng bắt đầu bằng # là ghi chú. */
const WEB_PORT = 8017; // cổng web khi cho máy khác vào
const GAME_PORT = 9010;
const YES = /^(co|có|yes|true|1)$/i;
const ADDRESS = /^(?:http:\/\/)?([a-z0-9][a-z0-9.-]*)(?::(\d{1,5}))?\/?$/i;

const DEFAULT_TEXT = `# Cài đặt Naruto Offline. Sửa bằng Notepad, lưu lại rồi mở lại game.

# Chơi ở server nào. Để trống là chơi ngay trên máy này.
# Muốn vào server ở máy khác thì ghi địa chỉ của máy đó, ví dụ: may-chu = 192.168.1.5
may-chu =

# Ghi "co" để máy khác trong mạng vào chơi được ở máy này.
cho-may-khac-vao = khong
`;

/** Trả về { server, shared }. server: null là chơi trên máy này, không thì { host, port }. Ghi sai thì ném lỗi có câu giải thích. */
function parseSettings(text) {
  const values = {};
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const [, key, value] = /^\s*([^#=\s][^=]*?)\s*=\s*(.*?)\s*$/.exec(line) || [];
    if (key) values[key.toLowerCase()] = value;
  }
  const address = values['may-chu'];
  const shared = YES.test(values['cho-may-khac-vao'] || '');
  if (!address) return { server: null, shared };
  const [, host, port = WEB_PORT] = ADDRESS.exec(address) || [];
  if (!host || Number(port) < 1 || Number(port) > 65535) throw new Error(`Địa chỉ máy chủ "${address}" không đúng. Ví dụ đúng: 192.168.1.5`);
  return { server: { host: host.toLowerCase(), port: Number(port) }, shared: false };
}

/**
 * play.bat mở client bằng các tham số này để dùng server đang chạy ở thư mục dự án, thay cho server nằm cùng client.
 * Trả về null nếu không có, không thì { host, port, project, node, fresh }. fresh: server vừa mở nên trang game cũ phải tải lại.
 */
function parseLaunch(argv) {
  const value = (name) => { const found = argv.find((a) => a.startsWith(`--naruto-${name}=`)); return found && found.slice(found.indexOf('=') + 1); };
  const [, host, port] = ADDRESS.exec(value('server') || '') || [];
  return host && port ? { host, port: Number(port), project: value('project'), node: value('node'), fresh: argv.includes('--naruto-fresh') } : null;
}

module.exports = { DEFAULT_TEXT, GAME_PORT, WEB_PORT, parseLaunch, parseSettings };
