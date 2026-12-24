/*
 * 18 chương cốt truyện của game gốc: 205 ải thường và 18 ải Thủ Lĩnh.
 *
 * Lấy từ file của người chơi:
 *   - thứ tự và tên ải: nhãn trong Resource/ui/dialog/worldmapui/<seq>.swf
 *   - quái: bảng 怪物属性 trong config.xml, xếp đúng một nhóm cho mỗi ải theo thứ tự chương
 *   - mã ải (id): cột 产出副本ID của item.xml, nhờ vậy món nào rơi ở ải nào đúng như bản gốc
 * Phần tự đặt vì chỉ có trên server gốc: tên của vài chương, vị trí trên bản đồ thế giới, chỗ đứng của quái.
 *
 * icon: hình trên bản đồ thế giới, xem worldmapui/mapcoin.swf: 1 tháp, 2 rừng, 3 rừng già, 4 rừng tối, 5 cầu, 6 tượng Hokage.
 * at: chỗ của chương trên bản đồ thế giới, đặt theo tên các quốc gia vẽ trên đó, tính bằng px.
 * Mỗi ải: [mã, tên, thư mục hình trong Resource/map, [quái...], vị trí quái (tùy chọn)]. Quái là mã,
 * hoặc { id, level, power } khi cấp trong bảng không hợp với chỗ này, hay chiêu của quái quá mạnh so với cấp (power dưới 1).
 * Quái đứng trùng chỗ nhân vật xuất hiện trong phân cảnh, nên những ải có phân cảnh thì ghi rõ vị trí.
 */
const numbered = (name, from, count) => Array.from({ length: count }, (_, i) => `${name} (${from + i})`);
/** Các ải liền mã nhau, cùng tên và cùng hình. */
const run = (id, names, res, monsters, spots = {}) =>
  names.map((name, i) => [id + i, name, res, Array.isArray(monsters[i]) ? monsters[i] : [monsters[i]], spots[i]]);

const chapters = [
  {
    seq: 10,
    name: 'Rừng Thí Luyện',
    desc: 'Cuộn phong ấn bị đánh cắp, và những bài học đầu tiên của một ninja Làng Lá.',
    icon: 2,
    at: [560, 445],
    boss: [301, 1000, 7],
    stages: [
      [131, 'Nhà Gỗ', 2, [10], [[11, 11]]],
      [132, 'Khoảng Rừng', 22, [11], [[11, 11]]],
      [133, 'Làng Phía Đông', 46, [13], [[11, 10]]],
      [134, 'Đỉnh Tượng Hokage', 3, [14], [[12, 9]]],
      [135, 'Học Viện Ninja', 6, [9992], [[12, 11]]],
      [136, 'Bãi Thí Luyện (1)', 7, [{ id: 9991, level: 12 }], [[17, 8]]],
      [137, 'Bãi Thí Luyện (2)', 8, [49], [[13, 8]]],
      [138, 'Bãi Thí Luyện (3)', 21, [{ id: 12, level: 15 }, { id: 15, level: 16, power: 0.85 }, { id: 16, level: 17, power: 0.8 }], [[17, 9], [14, 6], [16, 6]]],
    ],
  },
  {
    seq: 11,
    name: 'Sóng Quốc',
    desc: 'Hộ tống bác thợ xây cầu Tazuna, và cuộc chạm trán với Zabuza, con quỷ của Làng Sương Mù.',
    icon: 5,
    at: [905, 505],
    boss: [302, 1001, 12],
    stages: [
      [149, 'Đường Hoang Dã', 10, [17], [[14, 9]]],
      [150, 'Cống Ngầm', 11, [18]],
      [151, 'Đường Trong Rừng', 9, [19]],
      [152, 'Khu Rừng Sau Đồi', 12, [26, 20], [[17, 9], [15, 7]]],
      [153, 'Bến Tàu', 14, [21, 22], [[17, 6], [17, 8]]],
      [154, 'Cầu Gãy (1)', 15, [23], [[17, 6]]],
      [155, 'Cầu Gãy (2)', 17, [24], [[18, 6]]],
      [156, 'Cầu Gãy (3)', 16, [27, 28, 25], [[9, 10], [9, 7], [7, 9]]],
    ],
  },
  {
    seq: 13,
    name: 'Kỳ Thi Chunin',
    desc: 'Khu rừng tử thần, các ninja Làng Âm Thanh và âm mưu của Orochimaru.',
    icon: 3,
    at: [700, 420],
    boss: [303, 1002, 24],
    stages: [
      [157, 'Vào Rừng', 18, [29, 30, 31]],
      [158, 'Cổ Thụ', 19, [32], [[14, 10]]],
      [159, 'Bãi Cỏ (1)', 20, [33, 34], [[14, 6], [12, 8]]],
      [160, 'Bãi Cỏ (2)', 21, [35], [[14, 7]]],
      [161, 'Bãi Cỏ (3)', 22, [36, 37], [[12, 6], [13, 9]]],
      // Mã 168 chứ không phải 162: bảng vật phẩm ghi như vậy.
      [168, 'Dưới Chân Tháp', 23, [40, 38, 39]],
      [162, 'Đấu Trường (1)', 24, [41], [[16, 10]]],
      [163, 'Đấu Trường (2)', 25, [42], [[15, 10]]],
      [164, 'Lối Vào Đấu Trường', 26, [43, 44], [[19, 10], [19, 12]]],
      [165, 'Sân Đấu Giải (1)', 27, [{ id: 45, power: 0.9 }], [[22, 8]]],
      [166, 'Sân Đấu Giải (2)', 29, [47, 48, 46]],
    ],
  },
  {
    seq: 14,
    name: 'Hủy Diệt Làng Lá',
    desc: 'Cát và Âm Thanh cùng tấn công. Hãy giữ lấy tường thành và cổng làng.',
    icon: 1,
    at: [620, 485],
    boss: [304, 1003, 35],
    stages: [
      ...run(171, numbered('Đỉnh Tường Thành', 1, 6), 30, [50, 51, 52, 53, 54, 55], { 2: [[11, 6]], 5: [[11, 6]] }),
      ...run(177, numbered('Cổng Konoha', 1, 6), 35, [56, 57, 58, 59, 60, 61], { 2: [[13, 8]], 5: [[12, 8]] }),
    ],
  },
  {
    seq: 15,
    name: 'Nhất Vĩ Shukaku',
    desc: 'Truy đuổi Gaara vào Rừng Chết, rồi đối mặt với linh hồn của hai vị Hokage trên đỉnh tháp cổng.',
    icon: 4,
    at: [555, 525],
    boss: [305, { id: 1004, power: 0.9 }, 31],
    stages: [
      ...run(183, numbered('Rừng Chết', 1, 6), 31, [62, 63, 64, 65, 66, 67], { 1: [[18, 8]], 3: [[14, 6]], 4: [[14, 7]], 5: [[16, 8]] }),
      ...run(189, numbered('Trên Đỉnh Tháp Cổng', 1, 6), 32, [68, 69, 70, 71, 72, 73], { 2: [[11, 9]], 5: [[11, 8]] }),
    ],
  },
  {
    seq: 19,
    name: 'Tìm Kiếm Tsunade',
    desc: 'Lên đường tìm vị Hokage Đệ Ngũ tương lai ở thị trấn cờ bạc Tanzaku.',
    icon: 1,
    at: [765, 510],
    boss: [306, 1005, 34],
    stages: [
      ...run(197, numbered('Rừng Ngoại Thành', 1, 6), 33, [74, 75, 76, 77, 78, 79], { 0: [[14, 8]], 2: [[15, 8]] }),
      ...run(203, numbered('Thế Giới Giải Trí', 1, 9), 34, [[80, 81], [82, 83], 84, [85, 86], [87, 88], 89, [90, 91], [92, 93], 94], {
        0: [[17, 8], [15, 10]], 2: [[16, 8]], 5: [[10, 10]], 8: [[16, 7]],
      }),
    ],
  },
  {
    seq: 20,
    name: 'Trà Quốc',
    desc: 'Chặn cuộc trao đổi giữa Tsunade và Orochimaru, rồi hộ tống chàng chạy thi Idate.',
    icon: 5,
    at: [850, 680],
    boss: [307, 1006, 37],
    stages: [
      ...run(212, numbered('Tàn Tích Lâu Đài', 1, 6), 35, [95, 96, 97, 98, 99, 100], { 2: [[14, 9]], 5: [[15, 8]] }),
      ...run(218, numbered('Cảng Trà Xanh', 1, 3), 36, [101, 102, 103], { 0: [[18, 8]], 2: [[18, 8]] }),
      ...run(221, numbered('Cầu Treo', 1, 3), 37, [104, [107, 106, 105], 111], { 1: [[16, 10], [16, 5], [14, 6]], 2: [[15, 7]] }),
    ],
  },
  {
    seq: 21,
    name: 'Bốn Ninja Âm Thanh',
    desc: 'Bài kiểm tra của Làng Lá, và đêm Sasuke bị bốn ninja Âm Thanh đưa đi.',
    icon: 1,
    at: [845, 425],
    boss: [308, 1007, 38],
    stages: [
      ...run(225, numbered('Phòng Khảo Nghiệm', 1, 9), 38, [112, 113, 114, 115, 116, 117, 118, 119, 120], {
        0: [[15, 10]], 2: [[14, 9]], 5: [[14, 9]], 8: [[14, 9]],
      }),
      ...run(234, numbered('Làng Phía Tây', 1, 6), 39, [121, 122, 123, 124, 125, 126], { 0: [[17, 11]], 2: [[16, 10]], 5: [[16, 10]] }),
    ],
  },
  {
    seq: 22,
    name: 'Sasuke Bỏ Đi',
    desc: 'Đuổi theo Sasuke qua Rừng Lạc Lối tới tận Thung Lũng Tận Cùng.',
    icon: 3,
    at: [600, 300],
    boss: [309, 1008, 44],
    stages: [
      ...run(240, numbered('Rừng Lạc Lối', 1, 8), 40, [127, 128, 129, 130, 131, 132, 133, 134], {
        1: [[13, 7]], 3: [[16, 8]], 5: [[17, 8]], 7: [[18, 7]],
      }),
      ...run(248, numbered('Thung Lũng Tận Cùng', 1, 3), 44, [135, [{ id: 121, level: 69 }, { id: 122, level: 69 }], 137], { 2: [[15, 7]] }),
    ],
  },
  {
    seq: 23,
    name: 'Ảo Cảnh Đồng Thuật',
    desc: 'Rơi vào ảo thuật giữa rừng: những kẻ địch cũ và cả bạn bè đều quay lại chống bạn.',
    icon: 4,
    at: [790, 575],
    boss: [310, 1009, 41],
    stages: [
      ...run(251, numbered('Rừng Rậm Konoha', 1, 8), 41, [138, 139, 140, 141, 142, [143, 144], 145, 146], {
        0: [[14, 7]], 1: [[14, 6]], 2: [[14, 6]], 5: [[15, 7], [13, 7]], 7: [[15, 7]],
      }),
      ...run(259, numbered('Khu Rừng Chết', 1, 4), 43, [147, 148, 149, [150, 151, 152]], { 2: [[16, 4]], 3: [[11, 4], [12, 3], [12, 5]] }),
    ],
  },
  {
    seq: 24,
    name: 'Rừng Trúc Ảo Ảnh',
    desc: 'Càng vào sâu, ảo ảnh càng giống thật. Chỉ có Kakashi mới phá được thuật này.',
    icon: 2,
    at: [650, 590],
    boss: [311, 1010, 45],
    stages: [
      ...run(265, numbered('Rừng Chết', 5, 4), 43, [155, 156, 157, 158], { 0: [[12, 4]], 3: [[16, 4]] }),
      ...run(269, numbered('Rừng Trúc', 1, 8), 45, [159, 160, 161, 162, 163, 164, 165, 166], {
        0: [[13, 6]], 3: [[13, 4]], 4: [[14, 5]], 5: [[13, 2]], 6: [[14, 4]], 7: [[13, 4]],
      }),
    ],
  },
  {
    seq: 26,
    name: 'Tung Tích Orochimaru',
    desc: 'Cùng Jiraiya lần theo dấu vết của Orochimaru, qua quán trọ và gia tộc Fuma.',
    icon: 2,
    at: [735, 290],
    boss: [312, 1011, 47],
    stages: [
      ...run(277, numbered('Quán Trọ', 1, 9), 46, [167, 168, 169, 170, 171, 172, 173, 174, 175], { 2: [[8, 9]], 5: [[9, 9]], 8: [[10, 11]] }),
      ...run(286, numbered('Rừng Rậm Nguyên Sinh', 1, 3), 47, [176, 177, 178]),
    ],
  },
  {
    seq: 27,
    name: 'Hang Ổ Làng Âm Thanh',
    desc: 'Những linh hồn bị Orochimaru hồi sinh canh giữ con đường vào hang ổ của hắn.',
    icon: 4,
    at: [775, 245],
    boss: [313, 1012, 48],
    stages: [
      ...run(289, numbered('Rừng Rậm Nguyên Sinh', 4, 3), 47, [179, 180, 181], { 2: [[14, 8]] }),
      ...run(292, numbered('Hang Ổ', 1, 9), 48, [182, 183, 184, 185, 186, 187, 188, 189, 190], { 1: [[12, 7]], 3: [[12, 10]], 5: [[13, 9]], 6: [[12, 8]] }),
    ],
  },
  {
    seq: 28,
    name: 'Hải Quốc',
    desc: 'Lời đồn về quỷ biển, và thí nghiệm mà Orochimaru bỏ lại trên hòn đảo xa.',
    icon: 5,
    at: [1130, 555],
    boss: [338, 203, 14],
    stages: [
      ...run(314, numbered('Bến Cảng Ven Biển', 1, 4), 14, [191, 192, 193, 194], { 0: [[14, 6]] }),
      ...run(318, numbered('Thuyền Đánh Cá', 1, 4), 11, [195, 196, 197, 198]),
      ...run(322, numbered('Căn Cứ Bí Mật', 1, 4), 42, [199, 200, 201, 202], { 0: [[16, 9]], 3: [[16, 8]] }),
    ],
  },
  {
    seq: 29,
    name: 'Làng Sao',
    desc: 'Thiên thạch bí ẩn ban sức mạnh cho Làng Sao, và cái giá phải trả của nó.',
    icon: 3,
    at: [95, 415],
    boss: [339, 216, 25],
    stages: [
      ...run(326, numbered('Rừng Ngoại Ô', 1, 6), 19, [204, 205, 206, 207, 208, 209], { 0: [[13, 7]] }),
      ...run(332, numbered('Mật Thất Kho Báu', 1, 6), 42, [210, 211, 212, 213, 214, 215], { 0: [[15, 11]], 5: [[16, 11]] }),
    ],
  },
  {
    seq: 30,
    name: 'Giải Cứu Gaara',
    desc: 'Akatsuki bắt cóc Kazekage. Vượt sa mạc và sông Hà Quốc để tới căn cứ của chúng.',
    icon: 1,
    at: [330, 600],
    boss: [353, 229, 48],
    stages: [
      ...run(341, numbered('Ngoài Làng Cát', 1, 2), 2033, [217, 218]),
      ...run(343, numbered('Làng Cát', 1, 2), 2032, [219, 220]),
      ...run(345, numbered('Biên Giới Hà Quốc', 1, 2), 10, [221, 222]),
      ...run(347, numbered('Hà Quốc', 1, 4), 12, [223, 224, 225, 226]),
      ...run(351, numbered('Căn Cứ Akatsuki', 1, 2), 42, [{ id: 227, power: 0.7 }, 228]),
    ],
  },
  {
    seq: 31,
    name: 'Cầu Thiên Địa',
    desc: 'Cuộc hẹn trên cầu Thiên Địa dẫn tới Sasuke, và tới hai kẻ bất tử của Akatsuki.',
    icon: 5,
    at: [430, 330],
    boss: [366, 242, 23],
    stages: [
      ...run(354, numbered('Cầu Thiên Địa', 1, 4), 37, [230, 231, 232, 233]),
      ...run(358, numbered('Căn Cứ Làng Âm Thanh', 1, 5), 48, [234, 235, 236, 237, 238]),
      ...run(363, numbered('Chùa Lửa', 1, 2), 18, [{ id: 239, power: 0.6 }, 240]),
      [365, 'Rừng Hươu', 23, [241]],
    ],
  },
  {
    seq: 32,
    name: 'Vũ Quốc',
    desc: 'Thủ lĩnh Akatsuki ẩn mình ở đất nước không bao giờ ngớt mưa.',
    icon: 4,
    at: [395, 425],
    boss: [372, 250, 36],
    stages: [
      ...run(367, numbered('Căn Cứ', 1, 2), 42, [243, 244]),
      [369, 'Rừng Rậm', 41, [245]],
      ...run(370, numbered('Vũ Quốc', 1, 2), 36, [246, 247]),
    ],
  },
];

const toStage = (chapter) => ([id, name, res, monsters, spots = []], index) => ({
  id, name, res, index, seq: chapter.seq,
  foes: monsters.map((m, i) => ({ ...(typeof m === 'number' ? { id: m } : m), at: spots[i] })),
});

/** Mỗi chương có thêm ải cuối là ải Thủ Lĩnh, khai báo dạng [mã, mã quái, hình]. */
export const CHAPTERS = chapters.map((chapter, i) => {
  const [bossId, bossMonster, bossRes] = chapter.boss;
  const stages = [...chapter.stages, [bossId, 'Thủ Lĩnh', bossRes, [bossMonster]]].map(toStage(chapter));
  stages.at(-1).boss = true;
  return { ...chapter, number: i + 1, title: `Chương ${i + 1}: ${chapter.name}`, stages };
});

export const STAGES = new Map(CHAPTERS.flatMap((c) => c.stages.map((s) => [s.id, s])));
/** Khóa của ải trong danh sách khu vực. */
export const stageKey = (id) => `stage_${id}`;
