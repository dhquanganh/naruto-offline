import { NPC } from './world.js';

/** Mã các bảng trong client. */
export const UI = { STRENGTHEN: 1, FORMATION: 4, PACKET: 8, ROLE: 9, STORE: 11, SKILL: 14, TASK: 18, SHOP: 32, CREATE_ROLE: 41, RECRUIT: 90, GEM: 91 };

/*
 * Nhiệm vụ. Cốt truyện và lời thoại trong phân cảnh là của game gốc (drama.xml trong file người chơi);
 * phần ghép thành nhiệm vụ và phần thưởng do bản offline tự đặt.
 *
 * after      nhiệm vụ phải xong trước đó
 * repeat     làm lại được
 * objective  talk:  nói chuyện với npc. drama là phân cảnh diễn ngay tại chỗ.
 *            scene: vào khu vực trong world.js và thắng boss
 *            kill:  thắng count trận bất kỳ trong khu vực
 *            do:    làm một việc trong bảng của client. panel là mã bảng, event xem Story.happened.
 * side       nhiệm vụ phụ
 * reward     items: { mã vật phẩm: số lượng }
 */
export const QUESTS = [
  {
    id: 1,
    name: 'Trình diện Hokage',
    desc: 'Bạn vừa đặt chân đến Làng Lá. Hãy đến chào Hokage Đệ Tam ở gần tòa tháp Hokage.',
    objective: {
      type: 'talk',
      npc: NPC.HOKAGE,
      say: 'Chào mừng đến Làng Lá! Ta là Hokage Đệ Tam. Tương lai của làng nằm trong tay những người trẻ như con. Iruka đang tìm con đấy, có vẻ gấp lắm.',
      answer: 'Con đi ngay, thưa Hokage!',
    },
    reward: { exp: 200, silver: 2000, arcana: 30, items: { 1: 1 } },
  },
  {
    id: 2,
    after: 1,
    name: 'Cuộn phong ấn bị đánh cắp',
    desc: 'Thầy Iruka trông rất lo lắng. Hãy hỏi xem đã xảy ra chuyện gì.',
    objective: { type: 'talk', npc: NPC.IRUKA, say: 'Con đây rồi! Có chuyện lớn rồi, liên quan đến Naruto...', answer: 'Có chuyện gì vậy, thầy Iruka?', drama: 2 },
    reward: { exp: 150, silver: 2000, items: { 101: 1 } },
  },
  {
    id: 3,
    after: 2,
    name: 'Truy tìm Naruto',
    desc: 'Naruto đang trốn trong căn nhà giữa rừng cùng cuộn phong ấn. Hãy tìm cậu ấy trước khi quá muộn.',
    objective: { type: 'scene', place: 'scrollHut' },
    reward: { exp: 250, silver: 4000, arcana: 50, items: { 201: 1 } },
  },
  {
    id: 4,
    after: 3,
    name: 'Bộ mặt thật của Mizuki',
    desc: 'Mizuki đã lừa Naruto để cướp cuộn phong ấn. Hãy chặn hắn lại trong khu rừng đêm.',
    objective: { type: 'scene', place: 'nightForest' },
    reward: { exp: 450, silver: 6000, arcana: 60, items: { 301: 1 } },
  },
  {
    id: 5,
    after: 4,
    name: 'Đơn đăng ký ninja',
    desc: 'Mọi chuyện đã yên. Thầy Iruka có việc muốn nhắc bạn.',
    objective: { type: 'talk', npc: NPC.IRUKA, say: 'Hôm qua con làm tốt lắm. Nhưng hình như con quên mất một việc quan trọng...', answer: 'Con quên gì ạ?', drama: 5 },
    reward: { exp: 400, silver: 5000, items: { 401: 1 } },
  },
  {
    id: 6,
    after: 5,
    name: 'Nộp đơn cho Hokage',
    desc: 'Mang đơn đăng ký ninja đến cho Hokage Đệ Tam.',
    objective: {
      type: 'talk',
      npc: NPC.HOKAGE,
      say: 'Đơn đăng ký ninja à? Để ta xem... Tốt lắm, từ hôm nay con chính thức là ninja của Làng Lá. À, thằng cháu Konohamaru của ta đang tìm con ở cổng học viện, chắc lại bày trò gì đó.',
      answer: 'Con sẽ đến xem sao.',
    },
    reward: { exp: 450, silver: 6000, items: { 501: 1 } },
  },
  {
    id: 7,
    after: 6,
    name: 'Lời thách đấu của Konohamaru',
    desc: 'Konohamaru đang chờ ở cổng học viện và đòi đấu với bạn.',
    objective: { type: 'scene', place: 'schoolGate' },
    reward: { exp: 900, silver: 10_000, arcana: 80, items: { 90012: 1 } },
  },
  {
    id: 8,
    after: 7,
    name: 'Lời nhắn của thầy',
    desc: 'Thầy Iruka có điều muốn nói trước khi bạn rời học viện.',
    objective: { type: 'talk', npc: NPC.IRUKA, say: 'Con trưởng thành nhanh thật. Ta có một yêu cầu cuối cùng.', answer: 'Thầy cứ nói ạ.', drama: 8 },
    reward: { exp: 600, silver: 8000, items: { 250_042: 2 } },
  },
  {
    id: 9,
    after: 8,
    name: 'Bài học cuối cùng',
    desc: 'Đến lớp học cũ và đánh bại thầy Iruka để chứng minh bạn đã sẵn sàng.',
    objective: { type: 'scene', place: 'classroom' },
    reward: { exp: 1200, silver: 15_000, arcana: 100, items: { 250_041: 1 } },
  },
  {
    id: 10,
    after: 9,
    name: 'Đội 7',
    desc: 'Bạn được xếp vào đội của Kakashi. Hãy đến gặp thầy hướng dẫn mới.',
    objective: { type: 'talk', npc: NPC.KAKASHI, say: 'Con là người mới à? Ấn tượng đầu tiên của ta là... cũng được.', answer: 'Con đến trình diện!', drama: 10 },
    reward: { exp: 1100, silver: 12_000, gold: 60 },
  },
  {
    id: 11,
    after: 10,
    name: 'Bài kiểm tra chuông',
    desc: 'Cướp chuông từ tay Kakashi. Hãy ra tay với quyết tâm hạ gục thầy ấy!',
    objective: { type: 'scene', place: 'bellTest' },
    reward: { exp: 4600, silver: 40_000, gold: 100, arcana: 200, items: { 291011: 1, 250_040: 1 } },
  },
  {
    id: 101,
    after: 5,
    side: true,
    name: 'Nâng cấp kỹ năng',
    desc: 'Mở bảng Kỹ năng rồi bấm vào một ô tròn để cộng điểm. Mở đủ 7 điểm thì kỹ năng lên cấp, và mọi đồng đội đều được hưởng.',
    objective: { type: 'do', event: 'skill', panel: UI.SKILL, panelName: 'bảng Kỹ năng' },
    reward: { exp: 200, silver: 3000, arcana: 60 },
  },
  {
    id: 102,
    after: 7,
    side: true,
    name: 'Đồng đội đầu tiên',
    desc: 'Ebisu, thầy của Konohamaru, muốn đi cùng bạn. Dùng thẻ chiêu mộ của thầy ấy trong bảng Chiêu mộ.',
    objective: { type: 'do', event: 'recruit', panel: UI.RECRUIT, panelName: 'bảng Chiêu mộ' },
    reward: { exp: 400, silver: 5000, arcana: 60 },
  },
  {
    id: 103,
    after: 1,
    side: true,
    name: 'Vũ khí đầu tiên',
    desc: 'Mở Túi rồi bấm đúp vào Shuriken để mặc. Mở bảng Nhân vật để xem trang bị và chỉ số của từng người.',
    objective: { type: 'do', event: 'equip', panel: UI.PACKET, panelName: 'Túi' },
    reward: { exp: 100, silver: 3000 },
  },
  {
    id: 104,
    after: 103,
    side: true,
    name: 'Cường hóa trang bị',
    desc: 'Mở bảng Cường hóa, chọn một món rồi bấm nút cường hóa. Trang bị cường hóa được tối đa bằng cấp của bạn.',
    objective: { type: 'do', event: 'strengthen', panel: UI.STRENGTHEN, panelName: 'bảng Cường hóa' },
    reward: { exp: 150, silver: 4000 },
  },
  {
    id: 105,
    after: 104,
    side: true,
    name: 'Đi chợ',
    desc: 'Mở Cửa hàng và mua một món bất kỳ. Trang bị thường giá rẻ, hàng hiếm thì đổi bằng uy danh.',
    objective: { type: 'do', event: 'buy', panel: UI.SHOP, panelName: 'Cửa hàng' },
    reward: { exp: 200, gold: 30, silver: 3000 },
  },
  {
    id: 100,
    after: 4,
    repeat: true,
    name: 'Luyện tập không ngừng',
    desc: 'Thắng 3 trận bất kỳ ở bãi luyện tập. Nhiệm vụ này làm lại được nhiều lần.',
    objective: { type: 'kill', place: 'training', count: 3 },
    reward: { exp: 500, silver: 5000, arcana: 30 },
  },
];
