/*
 * Thế giới của bản offline. Client không chứa vị trí quái và NPC (chỉ server gốc có),
 * nên phần này do ta tự đặt. Tọa độ tính bằng ô.
 *
 * Bản đồ:
 *   no      số bản đồ báo cho client, không được trùng nhau
 *   res     thư mục hình trong Resource/map, đồng thời là số hình nền trận đấu
 *   ui      loại bản đồ theo client: 1 là làng, 3 là khu vực riêng có nút thoát.
 *           Đừng dùng loại 2: lúc thoát client mở bản đồ thế giới khi chưa tải xong rồi treo.
 *   sparring vị trí các đối thủ luyện tập, chọn theo cấp người chơi
 *   intro   phân cảnh (drama.xml) tự diễn khi vào
 *   outro   phân cảnh diễn sau khi thắng boss
 *   boss    đối thủ của nhiệm vụ. Có team nghĩa là phân cảnh intro tự gọi trận đấu với team đó.
 *           power tăng máu và công so với bảng dữ liệu, để boss vừa sức với cấp lúc gặp.
 */
const TOWN_UI = 1;
const SCENE_UI = 3;

// Mã NPC phải khớp với LeaveNpc trong drama.xml, để NPC không bị ẩn khi diễn phân cảnh.
export const NPC = { HOKAGE: 42, IRUKA: 472, KAKASHI: 36, NARUTO: 9001, SAKURA: 9002 };

export const PLACES = {
  town: {
    no: 10001,
    name: 'Làng Lá',
    res: 10001,
    ui: TOWN_UI,
    spawn: [36, 25],
    npcs: [
      { id: NPC.HOKAGE, name: 'Hokage Đệ Tam', appr: 20001, at: [22, 16], idle: 'Ngọn lửa ý chí vẫn cháy trong tim mỗi người dân Làng Lá.' },
      { id: NPC.IRUKA, name: 'Iruka', appr: 5020, at: [28, 22], idle: 'Học viện lúc nào cũng ồn ào, nhưng ta thích thế.' },
      {
        id: NPC.KAKASHI,
        name: 'Kakashi',
        appr: 5004,
        at: [45, 21],
        idle: 'Xin lỗi, ta đang đọc dở... À, muốn luyện tập thì cứ ra bãi tập. Thắng ai ở đó thì có thể nhận được thẻ chiêu mộ của người ấy.',
        options: [{ label: 'Đến bãi luyện tập', go: 'training' }],
      },
      { id: NPC.NARUTO, name: 'Naruto', appr: 5006, at: [50, 28], idle: 'Ramen Ichiraku là ngon nhất! Rồi có ngày tớ sẽ trở thành Hokage, tin tớ đi!' },
      { id: NPC.SAKURA, name: 'Sakura', appr: 5009, at: [24, 27], idle: 'Cậu có thấy Sasuke ở đâu không?' },
    ],
  },

  training: {
    no: 1007,
    name: 'Bãi luyện tập',
    res: 7,
    ui: SCENE_UI,
    spawn: [13, 11],
    respawn: true,
    // Đối thủ được chọn theo cấp người chơi mỗi lần vào, xem recruitable.js.
    sparring: [[8, 6], [18, 5], [21, 9], [6, 10], [13, 4], [23, 6]],
  },

  scrollHut: { no: 1002, name: 'Căn nhà trong rừng', res: 2, ui: SCENE_UI, spawn: [17, 12], intro: 3, boss: { monsterId: 10, team: 339, power: 1.3, at: [11, 11] } },
  nightForest: { no: 1022, name: 'Khu rừng đêm', res: 22, ui: SCENE_UI, spawn: [6, 7], intro: 4, boss: { monsterId: 11, team: 340, power: 2.2, at: [11, 11] } },
  schoolGate: { no: 1046, name: 'Cổng học viện', res: 46, ui: SCENE_UI, spawn: [6, 10], intro: 6, boss: { monsterId: 13, team: 341, power: 2.6, at: [11, 10] } },
  classroom: { no: 1006, name: 'Lớp học của Iruka', res: 6, ui: SCENE_UI, spawn: [18, 9], intro: 9, boss: { monsterId: 9992, power: 3.5, at: [12, 11] } },
  bellTest: { no: 1107, name: 'Bãi thử thách', res: 7, ui: SCENE_UI, spawn: [9, 7], intro: 11, outro: 12, boss: { monsterId: 9991, power: 4.2, at: [17, 8] } },
};

export const TOWN = 'town';
