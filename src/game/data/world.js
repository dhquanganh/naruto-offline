import { NPC } from './npcs.js';

/*
 * Các khu vực ngoài bản đồ chương (các ải nằm ở chapters.js). Client không chứa vị trí NPC (chỉ server gốc có);
 * chỗ đứng ở đây chọn theo tọa độ nhân vật trong các phân cảnh. Tọa độ tính bằng ô.
 *
 *   no       số bản đồ báo cho client, không được trùng nhau và không trùng mã ải
 *   res      thư mục hình trong Resource/map, đồng thời là số hình nền trận đấu
 *   ui       loại bản đồ theo client, xem MAP_UI
 *   sparring vị trí các đối thủ luyện tập, chọn theo cấp người chơi
 *   worldAt  chỗ trên bản đồ thế giới, tính bằng px
 *   npcs     options: các dòng để chọn, go là nơi dẫn tới, call là hệ thống nói chuyện tiếp (tên thuộc tính của PlayerSession),
 *            topic là chuyện muốn nói khi một hệ thống có nhiều dòng;
 *            after, until: chỉ xuất hiện sau khi xong, hoặc biến mất khi xong một nhiệm vụ
 */

/**
 * Loại bản đồ của client. Khi rời một ải (STAGE), client mở lại bản đồ chương, và treo nếu bảng đó chưa từng được tải;
 * vì vậy chỉ dùng cho nơi đi vào từ bản đồ chương. Các khu vực khác dùng SCENE.
 */
export const MAP_UI = { TOWN: 1, STAGE: 2, SCENE: 3 };

export const TOWN = 'town';
/** Nơi nhân vật mới xuất hiện lần đầu, và phân cảnh mở màn ở đó. */
export const PROLOGUE = { place: 'road', drama: 1 };

export const PLACES = {
  [TOWN]: {
    no: 10001,
    name: 'Làng Lá',
    res: 10001,
    ui: MAP_UI.TOWN,
    spawn: [37, 32], // ngay trước tượng nhà vô địch, xem STATUE trong data/tournament.js
    worldAt: [630, 390],
    worldIcon: 6,
    npcs: [
      { id: NPC.HOKAGE, until: 90, name: 'Hokage Đệ Tam', appr: 20001, at: [22, 16], idle: 'Ngọn lửa ý chí vẫn cháy trong tim mỗi người dân Làng Lá.' },
      { id: NPC.TSUNADE, after: 90, name: 'Hokage Đệ Ngũ', appr: 5029, at: [22, 16], idle: 'Đừng gọi ta là bà. Và đừng nhắc đến tiền nợ sòng bạc.' },
      { id: NPC.IRUKA, name: 'Iruka', appr: 5020, at: [22, 13], idle: 'Học viện lúc nào cũng ồn ào, nhưng ta thích thế.', options: [{ label: 'Thành tựu', call: 'achievements' }] },
      {
        id: NPC.KAKASHI,
        name: 'Kakashi',
        appr: 5004,
        at: [40, 21],
        idle: 'Xin lỗi, ta đang đọc dở... À, muốn luyện tập thì cứ ra bãi tập. Thắng ai ở đó thì có thể nhận được thẻ chiêu mộ của người ấy.',
        options: [{ label: 'Đến bãi luyện tập', go: 'training' }],
      },
      { id: NPC.GAI, name: 'Gai', appr: 5021, at: [33, 22], idle: 'Hôm nay ngươi đã đổ mồ hôi chưa? Muốn thử sức thì cứ nói, ta gọi đối thủ ra ngay!', options: [{ label: 'Thử trận', call: 'battleTest' }] },
      { id: NPC.IBIKI, name: 'Ibiki Morino', appr: 20021, at: [28, 17], idle: 'Nhìn ta làm gì? Ngươi có gì muốn khai à?', options: [{ label: 'Hoang mạc Lục Đạo', call: 'desert' }, { label: 'Căn cứ Akatsuki', call: 'akatsuki' }, { label: 'Đại chiến Làng Lá', call: 'leafWar' }] },
      { id: NPC.KURENAI, name: 'Yūhi Kurenai', appr: 20018, at: [30, 19], idle: 'Ảo thuật không đánh vào mắt, nó đánh vào lòng người.' },
      { id: NPC.ICHIRAKU, name: 'Chú Ichiraku', appr: 20008, at: [54, 9], idle: 'Ramen Ichiraku đây! Ăn no rồi hãy làm nhiệm vụ.' },
      { id: NPC.NARUTO, name: 'Naruto', appr: 5006, at: [50, 28], idle: 'Ramen Ichiraku là ngon nhất! Rồi có ngày tớ sẽ trở thành Hokage, tin tớ đi!' },
      { id: NPC.SAKURA, name: 'Sakura', appr: 5009, at: [24, 27], idle: 'Cậu có thấy Sasuke ở đâu không?' },
      {
        id: NPC.SMITH,
        name: 'Thợ rèn',
        appr: 20020,
        at: [20, 25],
        idle: 'Sắt phải đập lúc còn nóng! Có cuộn thăng cấp nhẫn giả thì đưa đây, ta gộp lên hạng trên hoặc tách xuống hạng dưới cho.',
        options: [{ label: 'Gộp cuộn lên hạng trên', call: 'smith', topic: 'up' }, { label: 'Tách cuộn xuống hạng dưới', call: 'smith', topic: 'down' }],
      },
    ],
  },
  road: { no: 1019, name: 'Đường về Làng Lá', res: 19, ui: MAP_UI.SCENE, spawn: [8, 10] },
  plaza: {
    no: 2008,
    name: 'Trước tòa tháp Hokage',
    res: 2008,
    ui: MAP_UI.SCENE,
    spawn: [6, 11],
    npcs: [
      { id: NPC.HOKAGE, name: 'Hokage Đệ Tam', appr: 20001, at: [10, 6], idle: 'Con làm tốt lắm.' },
    ],
  },
  training: {
    no: 1007,
    name: 'Bãi luyện tập',
    res: 7,
    ui: MAP_UI.SCENE,
    spawn: [13, 11],
    respawn: true,
    // Đối thủ được chọn theo cấp người chơi mỗi lần vào, xem recruitable.js.
    sparring: [[8, 6], [18, 5], [21, 9], [6, 10], [13, 4], [23, 6]],
  },
};
