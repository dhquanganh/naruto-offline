import { NPC } from './world.js';

/*
 * Nhiệm vụ. Cốt truyện và lời thoại trong phân cảnh là của game gốc (drama.xml trong file người chơi);
 * phần ghép thành nhiệm vụ và phần thưởng do bản offline tự đặt.
 *
 * after      nhiệm vụ phải xong trước đó
 * repeat     làm lại được
 * objective  talk:  nói chuyện với npc. drama là phân cảnh diễn ngay tại chỗ.
 *            scene: vào khu vực trong world.js và thắng boss
 *            kill:  thắng count trận bất kỳ trong khu vực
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
    reward: { exp: 120, silver: 500 },
  },
  {
    id: 2,
    after: 1,
    name: 'Cuộn phong ấn bị đánh cắp',
    desc: 'Thầy Iruka trông rất lo lắng. Hãy hỏi xem đã xảy ra chuyện gì.',
    objective: { type: 'talk', npc: NPC.IRUKA, say: 'Con đây rồi! Có chuyện lớn rồi, liên quan đến Naruto...', answer: 'Có chuyện gì vậy, thầy Iruka?', drama: 2 },
    reward: { exp: 100, silver: 300 },
  },
  {
    id: 3,
    after: 2,
    name: 'Truy tìm Naruto',
    desc: 'Naruto đang trốn trong căn nhà giữa rừng cùng cuộn phong ấn. Hãy tìm cậu ấy trước khi quá muộn.',
    objective: { type: 'scene', place: 'scrollHut' },
    reward: { exp: 150, silver: 800 },
  },
  {
    id: 4,
    after: 3,
    name: 'Bộ mặt thật của Mizuki',
    desc: 'Mizuki đã lừa Naruto để cướp cuộn phong ấn. Hãy chặn hắn lại trong khu rừng đêm.',
    objective: { type: 'scene', place: 'nightForest' },
    reward: { exp: 250, silver: 1000 },
  },
  {
    id: 5,
    after: 4,
    name: 'Đơn đăng ký ninja',
    desc: 'Mọi chuyện đã yên. Thầy Iruka có việc muốn nhắc bạn.',
    objective: { type: 'talk', npc: NPC.IRUKA, say: 'Hôm qua con làm tốt lắm. Nhưng hình như con quên mất một việc quan trọng...', answer: 'Con quên gì ạ?', drama: 5 },
    reward: { exp: 150, silver: 400 },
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
    reward: { exp: 150, silver: 500 },
  },
  {
    id: 7,
    after: 6,
    name: 'Lời thách đấu của Konohamaru',
    desc: 'Konohamaru đang chờ ở cổng học viện và đòi đấu với bạn.',
    objective: { type: 'scene', place: 'schoolGate' },
    reward: { exp: 350, silver: 1200 },
  },
  {
    id: 8,
    after: 7,
    name: 'Lời nhắn của thầy',
    desc: 'Thầy Iruka có điều muốn nói trước khi bạn rời học viện.',
    objective: { type: 'talk', npc: NPC.IRUKA, say: 'Con trưởng thành nhanh thật. Ta có một yêu cầu cuối cùng.', answer: 'Thầy cứ nói ạ.', drama: 8 },
    reward: { exp: 200, silver: 500 },
  },
  {
    id: 9,
    after: 8,
    name: 'Bài học cuối cùng',
    desc: 'Đến lớp học cũ và đánh bại thầy Iruka để chứng minh bạn đã sẵn sàng.',
    objective: { type: 'scene', place: 'classroom' },
    reward: { exp: 500, silver: 1500 },
  },
  {
    id: 10,
    after: 9,
    name: 'Đội 7',
    desc: 'Bạn được xếp vào đội của Kakashi. Hãy đến gặp thầy hướng dẫn mới.',
    objective: { type: 'talk', npc: NPC.KAKASHI, say: 'Con là người mới à? Ấn tượng đầu tiên của ta là... cũng được.', answer: 'Con đến trình diện!', drama: 10 },
    reward: { exp: 250, silver: 600 },
  },
  {
    id: 11,
    after: 10,
    name: 'Bài kiểm tra chuông',
    desc: 'Cướp chuông từ tay Kakashi. Hãy ra tay với quyết tâm hạ gục thầy ấy!',
    objective: { type: 'scene', place: 'bellTest' },
    reward: { exp: 900, silver: 3000 },
  },
  {
    id: 100,
    after: 4,
    repeat: true,
    name: 'Luyện tập không ngừng',
    desc: 'Thắng 3 trận bất kỳ ở bãi luyện tập. Nhiệm vụ này làm lại được nhiều lần.',
    objective: { type: 'kill', place: 'training', count: 3 },
    reward: { exp: 250, silver: 600 },
  },
];
