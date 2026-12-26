import { NPC } from './npcs.js';

/** Mã các bảng trong client. */
export const UI = {
  STRENGTHEN: 1, ELITE: 3, FORMATION: 4, PET: 6, PACKET: 8, ROLE: 9, STORE: 11, FOSTER: 12, SKILL: 14, CHEST: 17, TASK: 18, SWEEP: 19, WORLD_MAP: 21, GESTURE: 20, FORTUNE_CAT: 24, TRANSFORM: 31, FURNACE: 59, GATES: 60, KEKKEI: 125, FUSION: 128, EXPEDITION: 62, FARM: 66, TOWER: 73, PET_BAG: 83, BONDS: 126, ARENA_RANKING: 44, ARENA: 52, ARENA_STREAK: 89, ARENA_REPORT: 107, CLOCK: 324, ESCORT: 63, ESCORT_PATH: 65, RAID: 85, RAID_INFO: 86, RAID_CHEST: 87, GROWTH_FUND: 328, HOLIDAY_FUND: 329, CLUB: 70, CLUB_B: 251, CLUB_A: 252, CLUB_S: 253, ACTIVITY: 320, LOGIN_WEEK: 323, ONLINE_GIFT: 2016,
  SHOP: 32, FRIENDS: 26, ADD_FRIEND: 27, GUILD_CREATE: 45, GUILD_SEARCH: 46, GUILD: 47, LEAF_WAR: 72, GUILD_ZONE: 110, GUILD_LEVEL: 111, CREATE_ROLE: 41, CHAPTER: 50, RECRUIT: 90, GEM: 91, CHAPTER_RANK: 106, VIP: 300, VIP_PRIZE: 302,
};

/*
 * Nhiệm vụ. Thứ tự cốt truyện, phân cảnh và quái là của game gốc (chengjiu.xml, drama.xml, config.xml trong file người chơi).
 * Tên, mô tả và phần thưởng của nhiệm vụ chỉ có trên server gốc nên do bản offline viết lại. Ba chương cuối
 * không có phân cảnh nào trong file game, nên lời dẫn ở đó cũng do bản offline viết.
 *
 * Mã nhiệm vụ chính là mã phân cảnh mở đầu của nó; nhiệm vụ không có phân cảnh thì cộng ải vào STAGE_QUEST.
 * Đừng đổi mã cũ: tiến độ của người chơi lưu theo mã.
 *
 * after      nhiệm vụ phải xong trước đó. Nhiệm vụ chính tự nối tiếp nhau theo thứ tự trong danh sách.
 * repeat     làm lại được
 * objective  talk:  nói chuyện với npc. drama là phân cảnh diễn sau khi trả lời; at là khu vực diễn, bỏ trống thì diễn tại chỗ.
 *            stage: thắng một ải trong chapters.js
 *            scene: như ải nhưng ở một khu vực riêng trong world.js, không nằm trên bản đồ chương
 *            kill:  thắng count trận bất kỳ trong khu vực
 *            do:    làm một việc trong bảng của client. panel là mã bảng, event xem Story.happened.
 *            acts:  các màn của ải: [{ dramas: [...], foes: [...] }]. Mỗi màn diễn phân cảnh rồi đánh.
 *                   foes chỉ ghi khi khác với quái có sẵn của ải: { id, level, at, power }.
 *                   power dưới 1 khi đối thủ có chiêu quá mạnh so với cấp lúc gặp.
 *            outro: phân cảnh sau khi thắng hết
 * reward     phần cộng thêm ngoài mức thưởng chung tính theo cấp (xem pace.js). items: { mã vật phẩm: số lượng }
 */
const STAGE_QUEST = 5000;
const CARD = { SASUKE: 90000, SAKURA: 90001, NARUTO: 90002, SHIKAMARU: 90003, HINATA: 90004, LEE: 90005, GAI: 90006, GAARA: 90007, KAKASHI: 90008, TSUNADE: 90009, JIRAIYA: 90010, EBISU: 90012 };
const ITEMS = { INSTANT_NARUTO: 291_011, GOLD_CHEST: 250_040, SILVER_CHEST: 250_041, BRONZE_CHEST: 250_042, SCROLL_B: 250_501, SCROLL_A: 250_502, SCROLL_S: 250_503, SCROLL_SS: 250_504 };

const talk = (id, npc, name, desc, say, answer, { drama = id, at, ...reward } = {}) => ({
  id, name, desc, objective: { type: 'talk', npc, say, answer, drama, at }, reward,
});
const fight = (type, place) => (id, target, name, desc, { acts = [{ dramas: [id] }], outro = [], ...reward } = {}) => ({
  id, name, desc, objective: { type, [place]: target, acts, outro }, reward,
});
const stage = fight('stage', 'stage');
const scene = fight('scene', 'place');
/** Ải không có phân cảnh mở đầu. */
const plain = (stageId, name, desc, options = {}) => stage(STAGE_QUEST + stageId, stageId, name, desc, { acts: [{ dramas: [] }], ...options });
const boss = (stageId, name, desc, options = {}) => plain(stageId, `Thử thách Thủ Lĩnh: ${name}`, desc, { gift: 60, items: { [ITEMS.SILVER_CHEST]: 1 }, ...options });

const { HOKAGE, IRUKA, KAKASHI, ICHIRAKU, IBIKI, KURENAI, TSUNADE } = NPC;

const MAIN = [
  // ---- Chương 1: Rừng Thí Luyện ----
  talk(4000, HOKAGE, 'Lệnh triệu tập của Hokage', 'Jiraiya nói Hokage Đệ Tam đang tìm bạn. Hãy đến gặp ngài ở gần tòa tháp Hokage.',
    'Con về rồi à? Jiraiya đã kể cho ta nghe chuyện trên đường. Lại đây, ta có thứ này cho con.', 'Hokage tìm con ạ?', { drama: 168, items: { 1: 1 } }),
  talk(2, IRUKA, 'Cuộn phong ấn bị đánh cắp', 'Thầy Iruka trông rất lo lắng. Hãy hỏi xem đã xảy ra chuyện gì.',
    'Con đây rồi! Có chuyện lớn rồi, liên quan đến Naruto...', 'Có chuyện gì vậy, thầy Iruka?', { items: { 101: 1 } }),
  stage(3, 131, 'Truy tìm Naruto', 'Naruto đang trốn trong căn nhà giữa rừng cùng cuộn phong ấn. Hãy tìm cậu ấy trước khi quá muộn.', { items: { 201: 1 } }),
  stage(4, 132, 'Bộ mặt thật của Mizuki', 'Mizuki đã lừa Naruto để cướp cuộn phong ấn. Hãy chặn hắn lại trong khu rừng đêm.', { items: { 301: 1 } }),
  talk(5, IRUKA, 'Đơn đăng ký ninja', 'Mọi chuyện đã yên. Thầy Iruka có việc muốn nhắc bạn.',
    'Hôm qua con làm tốt lắm. Nhưng hình như con quên mất một việc quan trọng...', 'Con quên gì ạ?', { items: { 401: 1 } }),
  talk(4013, HOKAGE, 'Nộp đơn cho Hokage', 'Mang đơn đăng ký ninja đến cho Hokage Đệ Tam.',
    'Đơn đăng ký ninja à? Để ta xem... Tốt lắm, từ hôm nay con chính thức là ninja của Làng Lá. À, thằng cháu Konohamaru của ta đang tìm con ở phía đông làng, chắc lại bày trò gì đó.',
    'Con sẽ đến xem sao.', { drama: null, items: { 501: 1 } }),
  stage(6, 133, 'Lời thách đấu của Konohamaru', 'Konohamaru đang chờ ở phía đông làng và đòi đấu với bạn.'),
  stage(7, 134, 'Người thầy nghiêm khắc', 'Ebisu, thầy riêng của Konohamaru, không muốn bạn đến gần cậu chủ. Ông ấy đang chờ trên đỉnh tượng Hokage.', { items: { [CARD.EBISU]: 1 } }),
  talk(1108, HOKAGE, 'Cầu cứu Hokage', 'Ebisu vẫn chưa nguôi giận. Có lẽ chỉ Hokage mới khuyên được ông ấy.',
    'Có chuyện gì mà con hớt hải thế?', 'Thầy Ebisu đuổi theo con!', { at: 'plaza' }),
  talk(8, IRUKA, 'Lời nhắn của thầy', 'Thầy Iruka có điều muốn nói trước khi bạn rời học viện.',
    'Con trưởng thành nhanh thật. Ta có một yêu cầu cuối cùng.', 'Thầy cứ nói ạ.', { items: { [ITEMS.BRONZE_CHEST]: 2 } }),
  stage(9, 135, 'Bài học cuối cùng', 'Đến lớp học cũ và đánh bại thầy Iruka để chứng minh bạn đã sẵn sàng.', { items: { [ITEMS.SILVER_CHEST]: 1 } }),
  talk(1003, IRUKA, 'Phân đội', 'Bạn đã tốt nghiệp. Hãy hỏi thầy Iruka xem mình vào đội nào.', 'Chúc mừng con! Danh sách phân đội đây rồi, để ta xem...', 'Con vào đội nào ạ?'),
  talk(10, KAKASHI, 'Đội 7', 'Bạn được xếp vào đội của Kakashi. Hãy đến gặp thầy hướng dẫn mới.',
    'Con là người mới à? Ấn tượng đầu tiên của ta là... cũng được.', 'Con đến trình diện!'),
  stage(11, 136, 'Bài kiểm tra chuông', 'Cướp chuông từ tay Kakashi ở bãi thí luyện. Hãy ra tay với quyết tâm hạ gục thầy ấy!',
    { outro: [12], gift: 100, items: { [ITEMS.INSTANT_NARUTO]: 1, [ITEMS.GOLD_CHEST]: 1 } }),
  talk(13, KAKASHI, 'Con mèo Tora', 'Nhiệm vụ đầu tiên của Đội 7. Hãy nhận lệnh từ Kakashi.', 'Đội 7 có nhiệm vụ đầu tiên rồi đây. Đừng mong đợi quá nhiều.', 'Nhiệm vụ gì vậy thầy?'),
  stage(14, 137, 'Bóng đen trong rừng', 'Tìm con mèo Tora ở bãi thí luyện. Hình như ở đó không chỉ có mình nó.', { outro: [1004] }),
  talk(1005, KAKASHI, 'Báo cáo nhiệm vụ', 'Ninja Làng Âm Thanh xuất hiện gần làng. Hãy báo cho Kakashi ngay.', 'Sao mặt con căng thẳng thế? Không tìm thấy mèo à?', 'Có ninja Âm Thanh trong rừng!'),
  scene(1104, 'plaza', 'Akatsuki đột nhập', 'Hai kẻ mặc áo choàng mây đỏ đang đối mặt với Hokage ngay trong làng!',
    { acts: [{ dramas: [1104], foes: [{ id: 203, level: 16, power: 0.6, at: [17, 6] }] }] }),
  talk(1105, HOKAGE, 'Sau cuộc đột nhập', 'Itachi và Kisame đã rút lui. Hãy hỏi Hokage xem chúng muốn gì.', 'Con có bị thương không? Thật may là có Jiraiya ở đây.', 'Bọn chúng là ai vậy ạ?'),
  talk(1006, KAKASHI, 'Xin được luyện tập', 'Bạn cần mạnh hơn nữa. Hãy xin Kakashi chỉ dạy.', 'Hiếm khi thấy ai tự tìm đến để bị hành hạ.', 'Em muốn mạnh hơn!'),
  stage(1106, 138, 'Buổi tập hỗn loạn', 'Naruto và Sasuke lại gây gổ ở bãi thí luyện. Hãy ngăn họ lại, trước khi có thêm người nhảy vào.', {
    acts: [
      { dramas: [1106], foes: [{ id: 12, level: 14, at: [13, 9] }] },
      { dramas: [1107], foes: [{ id: 13, level: 15, at: [15, 6] }] },
      { dramas: [1110], foes: [{ id: 15, level: 16, power: 0.85, at: [14, 6] }] },
      { dramas: [1111], foes: [{ id: 16, level: 17, power: 0.8, at: [16, 6] }] },
    ],
    items: { [CARD.SASUKE]: 2, [CARD.LEE]: 2 },
  }),
  talk(1112, HOKAGE, 'Sức mạnh tuổi trẻ', 'Cả thầy Gai cũng nhảy vào đánh! Hãy kể cho Hokage nghe.', 'Ta nghe tiếng ồn từ tận đây. Bãi thí luyện vẫn còn nguyên chứ?', 'Thầy Gai cũng tham gia luôn!'),
  talk(1001, KAKASHI, 'Trận đấu thật sự', 'Kakashi muốn xem bạn đã tiến bộ tới đâu.', 'Bọn trẻ hôm nay sung sức quá nhỉ.', 'Em sẵn sàng rồi!'),
  boss(301, 'Sakura', 'Cửa ải cuối của Rừng Thí Luyện. Qua được Sakura thì con đường tới Sóng Quốc mới mở ra.', { acts: [{ dramas: [1002, 1093] }], items: { [CARD.SAKURA]: 3 } }),

  // ---- Chương 2: Sóng Quốc ----
  talk(15, HOKAGE, 'Nhiệm vụ cấp C', 'Naruto chán việc vặt và đòi nhiệm vụ khó hơn. Hãy đến gặp Hokage.', 'Naruto cứ làm ầm lên từ sáng. Thôi được, vào đây.', 'Bọn con muốn nhiệm vụ khó hơn!', { at: 'plaza' }),
  talk(1008, IRUKA, 'Bài học kết ấn', 'Trước khi lên đường, thầy Iruka muốn dạy bạn thêm một điều.', 'Sắp đi xa rồi hả? Khoan đã, lại đây với ta một lát.', 'Vâng, thưa thầy!'),
  stage(16, 149, 'Vũng nước giữa trời nắng', 'Hộ tống Tazuna trên đường hoang dã. Có gì đó không ổn với vũng nước kia...', { outro: [17] }),
  stage(18, 151, 'Kẻ bám theo', 'Qua cống ngầm rồi vào rừng. Kakashi cảm thấy có người theo dõi cả đội.'),
  stage(19, 152, 'Con quỷ Làng Sương Mù', 'Một thanh kiếm khổng lồ bay ngang đầu. Zabuza đã chờ sẵn ở khu rừng sau đồi.', { outro: [1007] }),
  stage(22, 153, 'Zabuza còn sống', 'Người đã mang xác Zabuza đi không phải thợ săn ninja. Bến tàu đã bị bọn cướp bao vây.'),
  stage(23, 154, 'Thiếu niên đeo mặt nạ', 'Cây cầu chìm trong sương mù. Haku và Zabuza đang chờ.'),
  stage(24, 155, 'Trong màn sương', 'Zabuza biết điểm yếu của Sharingan. Hãy giúp Kakashi!'),
  stage(25, 156, 'Gato trở mặt', 'Gato chưa bao giờ có ý định trả tiền cho Zabuza. Hãy cho hắn và lũ tay sai một bài học.'),
  talk(26, HOKAGE, 'Trở về làng', 'Cây cầu đã xong. Hãy về báo cáo với Hokage.', 'Các con về rồi! Vào đây kể cho ta nghe nào.', 'Bọn con đã về!', { at: 'plaza' }),
  talk(27, IRUKA, 'Khoe với thầy Iruka', 'Naruto nóng lòng muốn kể cho thầy Iruka nghe về Sóng Quốc.', 'Mấy đứa lớn hẳn ra rồi. Chuyến đi thế nào?', 'Thầy không tin nổi đâu!'),
  boss(302, 'Kabuto', 'Một ninja đeo kính bí ẩn muốn đo sức bạn trước kỳ thi Chunin.', { items: { [ITEMS.SCROLL_B]: 2 } }),

  // ---- Chương 3: Kỳ Thi Chunin ----
  talk(28, ICHIRAKU, 'Ba vị khách từ Làng Cát', 'Đi ăn ramen với Naruto ở quán chú Ichiraku.', 'Mời vào, mời vào! Naruto cũng vừa đến đấy.', 'Cho cháu một bát ramen!'),
  talk(29, KAKASHI, 'Kỳ thi Chunin là gì?', 'Hỏi Kakashi về kỳ thi mà ba người Làng Cát nhắc tới.', 'Con gặp ninja Làng Cát à? Vậy là họ đến rồi.', 'Họ nói về một kỳ thi...'),
  talk(30, IRUKA, 'Lời dặn trước kỳ thi', 'Báo cho thầy Iruka biết bạn sẽ dự thi.', 'Ta nghe Kakashi nói rồi. Con đã nghĩ kỹ chưa?', 'Con sẽ dự thi!'),
  talk(31, IBIKI, 'Ghi danh', 'Gặp giám thị Ibiki Morino để ghi danh dự thi.', 'Lại một đứa nữa. Biết mình đang bước vào đâu không?', 'Em đến dự thi!'),
  talk(32, HOKAGE, 'Kỳ thi nguy hiểm', 'Hokage muốn gặp bạn trước vòng thi thứ hai.', 'Con đã qua vòng của Ibiki à? Khá lắm.', 'Vòng sau ở đâu ạ?'),
  talk(33, KURENAI, 'Vòng thi thứ hai', 'Đến điểm tập trung của vòng hai và gặp giám thị Kurenai.', 'Đến đúng lúc lắm.', 'Bọn em sẵn sàng rồi!'),
  stage(34, 157, 'Đồng đội giả', 'Naruto quay lại, nhưng Sasuke bỗng lao vào tấn công cậu ấy. Ba ninja Làng Mưa đang giở trò!',
    { outro: [35] }),
  stage(36, 159, 'Ninja Làng Cỏ', 'Qua khỏi rừng cổ thụ là bãi cỏ. Ninja Làng Cỏ đã đợi sẵn ở đó.', { outro: [37] }),
  stage(38, 160, 'Ba bóng người sau cái cây', 'Naruto và Sasuke chưa tỉnh lại. Ba ninja Âm Thanh xuất hiện để lấy mạng Sasuke.', { outro: [39] }),
  stage(40, 161, 'Sakura cắt tóc', 'Sakura một mình chống lại Dosu và Kin. Hãy quay lại giúp cô ấy!', { outro: [41, 42], items: { [CARD.SAKURA]: 5 } }),
  stage(43, 168, 'Lạc trong ảo ảnh', 'Đi mãi không thấy tòa tháp đâu. Có kẻ đang dùng ảo thuật ở gần đây.'),
  talk(44, HOKAGE, 'Cảnh báo của Hokage', 'Báo cho Hokage biết Orochimaru đã xuất hiện trong rừng.', 'Vào đi. Ta đang đợi con.', 'Con đã gặp Orochimaru!'),
  stage(45, 162, 'Người không xương', 'Vòng đấu loại bắt đầu. Đối thủ đầu tiên là Misumi.'),
  stage(46, 163, 'Bàn tay hút chakra', 'Yoroi muốn trả thù cho đồng đội.'),
  stage(47, 164, 'Phục kích ở lối vào', 'Hai ninja lạ mặt chặn đường vào sân đấu giải.'),
  stage(48, 165, 'Gaara của sa mạc', 'Gaara đã mất kiểm soát ngay giữa trận đấu giải.', { outro: [50] }),
  stage(49, 166, 'Kẻ chặn đường', 'Baki ở lại để Gaara rút lui. Hãy đánh bại hắn thật nhanh.', { outro: [51], items: { [CARD.GAARA]: 3 } }),
  boss(303, 'Konohamaru', 'Konohamaru đã luyện tập rất nhiều và muốn đấu lại với bạn.', { items: { [ITEMS.SCROLL_A]: 2 } }),

  // ---- Chương 4: Hủy Diệt Làng Lá ----
  stage(52, 173, 'Gián điệp Kabuto', 'Ninja Cát và Âm Thanh đã leo lên tường thành. Kabuto cũng ở trong số đó.', { outro: [53] }),
  stage(54, 176, 'Satetsu cản đường', 'Phe địch đang chữa trị cho Gaara. Satetsu đứng chặn trên đỉnh tường thành.'),
  stage(55, 179, 'Sajin nổi giận', 'Đuổi tới cổng làng thì gặp Sajin.'),
  stage(56, 181, 'Một mình cản địch', 'Kẻ địch mỗi lúc một đông. Hãy để đồng đội đi trước.'),
  stage(57, 182, 'Otokaze', 'Tên chỉ huy của Làng Âm Thanh đang đợi ở cổng làng.'),
  boss(304, 'Sasuke', 'Sasuke muốn biết hai người giờ ai mạnh hơn.', { items: { [CARD.SASUKE]: 5 } }),

  // ---- Chương 5: Nhất Vĩ Shukaku ----
  stage(58, 184, 'Đuổi kịp Gaara', 'Ba chị em Làng Cát đang chạy qua Rừng Chết. Temari ở lại chặn bạn.', { outro: [59] }),
  stage(60, 186, 'Rối của Kankuro', 'Đến lượt Kankuro câu giờ cho Gaara.'),
  stage(61, 187, 'Nửa người nửa quái vật', 'Gaara bắt đầu biến hình!'),
  stage(62, 188, 'Nhất Vĩ thức tỉnh', 'Shukaku đã thoát ra hoàn toàn. Naruto gọi Boss Cóc tới giúp.', { outro: [67, 68], items: { [CARD.GAARA]: 5, [CARD.NARUTO]: 5 } }),
  stage(63, 191, 'Linh hồn Hokage Đệ Nhất', 'Orochimaru gọi hồn hai vị Hokage đời trước trên đỉnh tháp cổng.'),
  stage(64, 194, 'Linh hồn Hokage Đệ Nhị', 'Chỉ còn một linh hồn nữa chắn giữa bạn và Orochimaru.', { outro: [65] }),
  talk(69, KAKASHI, 'Sau trận chiến', 'Làng Lá đã trụ vững. Hãy hỏi Kakashi về Orochimaru.', 'Con vẫn đứng được à? Tốt.', 'Mọi người sao rồi thầy?'),
  talk(70, HOKAGE, 'Người kế nhiệm', 'Hokage Đệ Tam bị thương nặng và có một việc quan trọng muốn nhờ bạn.', 'Lại gần đây... Ta có chuyện muốn nói.', 'Ngài hãy nghỉ ngơi đi ạ.'),
  boss(305, 'Iruka', 'Thầy Iruka muốn chắc rằng bạn đủ sức cho chuyến đi dài.', { items: { [ITEMS.SCROLL_A]: 3 } }),

  // ---- Chương 6: Tìm Kiếm Tsunade ----
  stage(71, 197, 'Cướp đường', 'Vừa ra khỏi làng đã gặp bọn cướp tưởng bạn là trẻ con đi lạc.'),
  stage(72, 198, 'Anh em nhà cướp', 'Tên cướp vừa thua đã đi gọi anh trai.'),
  stage(73, 199, 'Boss thứ hai', 'Lần này chúng đến với đủ quân số. Hãy dẹp cho xong.', { outro: [74] }),
  stage(75, 202, 'Người trong bụi cây', 'Có ai đó đi theo cả nhóm từ nãy đến giờ.', { outro: [1016], items: { [CARD.HINATA]: 5 } }),
  stage(76, 203, 'Sòng bạc Tanzaku', 'Tsunade mê cờ bạc, nên hãy tìm bà ở sòng bạc. Có điều dân ở đây không thích khách lạ.'),
  stage(77, 205, 'Người chia bài', 'Người chia bài biết điều gì đó về Tsunade.', { outro: [78] }),
  stage(79, 206, 'Chủ sòng bạc nổi giận', 'Chuyện ẩu đả hôm qua đã đến tai chủ sòng bạc.'),
  stage(80, 208, 'Ông chủ ra tay', 'Muốn hỏi chuyện thì phải thắng đích thân ông chủ.', { outro: [81] }),
  stage(82, 209, 'Bà ấy chạy mất rồi!', 'Tsunade vừa thấy người của Làng Lá đã bỏ chạy.'),
  stage(83, 211, 'Shizune', 'Shizune không cho ai đến gần Tsunade.', { outro: [84] }),
  boss(306, 'Naruto', 'Naruto cũng muốn thử sức trước khi gặp Orochimaru.', { items: { [CARD.NARUTO]: 5 } }),

  // ---- Chương 7: Trà Quốc ----
  stage(85, 212, 'Cuộc trao đổi', 'Orochimaru hứa hồi sinh người thân của Tsunade. Hãy theo dõi điểm hẹn ở lâu đài.'),
  stage(86, 214, 'Kabuto cản đường', 'Kabuto lại xuất hiện để giữ chân bạn.', { outro: [87] }),
  stage(88, 217, 'Đối đầu Orochimaru', 'Tsunade đã từ chối và đang đánh nhau với Orochimaru. Hãy giúp bà!', { outro: [89], items: { [CARD.TSUNADE]: 2, [CARD.JIRAIYA]: 2 } }),
  talk(90, HOKAGE, 'Hokage Đệ Ngũ', 'Tsunade đã đồng ý trở về. Hãy đưa bà đến gặp Hokage Đệ Tam.', 'Con đã làm được! Bà ấy đâu rồi?', 'Bà ấy ở ngay đây ạ!', { at: 'plaza' }),
  talk(91, TSUNADE, 'Nhiệm vụ của Tsunade', 'Từ nay Tsunade là Hokage Đệ Ngũ. Hãy nhận nhiệm vụ đầu tiên từ bà.', 'Nhìn cái gì? Ta có việc cho các ngươi đây.', 'Bà Tsunade!'),
  stage(92, 218, 'Chàng chạy thi Idate', 'Bảo vệ Idate, tuyển thủ của cuộc đua ở Trà Quốc.', { outro: [93] }),
  stage(94, 220, 'Quản gia nhà Wagarashi', 'Đối thủ của Idate không muốn cuộc đua diễn ra công bằng.', { outro: [95] }),
  stage(96, 222, 'Phục kích ở cầu treo', 'Aoi, kẻ phản bội Làng Lá, chặn đường Idate cùng ba ninja thuê.'),
  stage(97, 223, 'Lôi Thần Kiếm', 'Aoi tự ra tay. Hãy chấm dứt mối hận của Idate.', { outro: [98] }),
  talk(99, TSUNADE, 'Tạm nghỉ', 'Báo cáo với Tsunade về cuộc đua.', 'Nghe nói cuộc đua náo nhiệt lắm.', 'Nhiệm vụ hoàn thành!'),
  boss(307, 'Haku', 'Một ký ức từ cây cầu ở Sóng Quốc trở lại.', { items: { [ITEMS.SCROLL_S]: 2 } }),

  // ---- Chương 8: Bốn Ninja Âm Thanh ----
  talk(100, KAKASHI, 'Khóa rèn luyện', 'Kakashi đã sắp xếp một buổi khảo nghiệm đặc biệt cho bạn.', 'Rảnh rỗi hả? Vậy thì đúng lúc lắm.', 'Có nhiệm vụ gì không thầy?'),
  stage(101, 225, 'Ninja bóng tối', 'Người khảo nghiệm đầu tiên là một ninja bóng tối của Làng Lá.', { outro: [102] }),
  stage(103, 227, 'Phiền phức thật', 'Người tiếp theo là Shikamaru.', { outro: [104], items: { [CARD.SHIKAMARU]: 5 } }),
  stage(105, 230, 'Dã Thú Xanh của Konoha', 'Rock Lee đã chờ trận này từ lâu.', { outro: [106], items: { [CARD.LEE]: 5 } }),
  stage(107, 233, 'Thầy Gai', 'Người cuối cùng là một Jonin. Đừng lo, thầy ấy nói sẽ không đánh hết sức.', { outro: [108], items: { [CARD.GAI]: 3 } }),
  talk(1081, KAKASHI, 'Vượt qua khảo nghiệm', 'Báo cho Kakashi biết bạn đã thắng.', 'Gai có đánh gãy cái xương nào của con không?', 'Bọn em thắng rồi!'),
  talk(1082, TSUNADE, 'Việc ở làng phía tây', 'Tsunade có nhiệm vụ mới cho bạn và Naruto.', 'Kakashi nói các ngươi tiến bộ lắm.', 'Có nhiệm vụ gì ạ?'),
  stage(109, 234, 'Sasuke bị bao vây', 'Bốn ninja Âm Thanh đang vây quanh Sasuke ở làng phía tây.'),
  stage(110, 236, 'Tỉnh lại đi, Sasuke!', 'Sasuke chọn đi theo sức mạnh. Hãy ngăn cậu ấy lại.', { outro: [111, 1092], items: { [CARD.SASUKE]: 5 } }),
  talk(1091, TSUNADE, 'Báo tin dữ', 'Báo ngay cho Tsunade biết Sasuke đã đi.', 'Có chuyện gì mà chạy vào không gõ cửa?', 'Sasuke đi rồi!'),
  stage(112, 239, 'Sakura mất bình tĩnh', 'Sakura muốn một mình đuổi theo Sasuke. Hãy ngăn cô ấy lại.', { outro: [113] }),
  boss(308, 'Shikamaru', 'Shikamaru dẫn đầu đội truy đuổi và cần biết bạn làm được gì.', { items: { [CARD.SHIKAMARU]: 5 } }),

  // ---- Chương 9: Sasuke Bỏ Đi ----
  stage(114, 241, 'Jirōbō ở lại', 'Đuổi kịp bốn ninja Âm Thanh trong Rừng Lạc Lối. Jirōbō ở lại chặn đường.'),
  stage(115, 243, 'Kidomaru sáu tay', 'Mạng nhện giăng khắp rừng. Kidomaru đang nấp đâu đó.'),
  stage(116, 245, 'Hai anh em Sakon', 'Sakon và Ukon dùng chung một cơ thể.'),
  stage(117, 247, 'Tiếng sáo của Tayuya', 'Người cuối cùng trong bốn ninja Âm Thanh.'),
  stage(118, 250, 'Thung Lũng Tận Cùng', 'Sasuke đang chờ dưới chân hai pho tượng.', { outro: [119], items: { [CARD.SASUKE]: 5, [CARD.NARUTO]: 5 } }),
  talk(120, TSUNADE, 'Trở về tay không', 'Báo cho Tsunade biết các bạn không đưa được Sasuke về.', '...Vào đi. Ta biết rồi.', 'Bọn con xin lỗi...'),
  boss(309, 'Zabuza', 'Con quỷ Làng Sương Mù trở lại trong một giấc mơ xấu.', { items: { [ITEMS.SCROLL_S]: 2 } }),

  // ---- Chương 10: Ảo Cảnh Đồng Thuật ----
  talk(121, KAKASHI, 'Điều đáng ngờ', 'Kakashi trông rất lo lắng. Hãy hỏi thầy ấy.', 'Con đến đúng lúc lắm. Có thứ này không ổn.', 'Có chuyện gì vậy thầy?'),
  stage(122, 251, 'Mizuki quay lại', 'Một kẻ đáng lẽ phải ở trong ngục lại đứng chặn đường.', { outro: [123] }),
  stage(124, 252, 'Konohamaru ở đây làm gì?', 'Sao cậu bé lại ở giữa rừng, và sao cậu bé lại tấn công bạn?', { outro: [125] }),
  stage(126, 253, 'Cơn giận của Tsunade', 'Tsunade tin rằng bạn đã bắt nạt Konohamaru.', { outro: [127] }),
  stage(128, 256, 'Anh em Quỷ', 'Meizu và Gozu bước ra từ vũng nước cũ.', { outro: [129] }),
  stage(130, 258, 'Haku và Zabuza', 'Hai người đã chết đang đứng trước mặt bạn.', { outro: [131] }),
  stage(132, 261, 'Gato đòi nợ', 'Gato muốn bạn trả giá cho chuyện ở Sóng Quốc.'),
  stage(133, 262, 'Ba ninja Làng Mưa', 'Shigure, Baiu và Midare vẫn chưa quên kỳ thi Chunin.'),
  boss(310, 'Rock Lee', 'Lee này là thật hay là ảo ảnh?', { items: { [CARD.LEE]: 5 } }),

  // ---- Chương 11: Rừng Trúc Ảo Ảnh ----
  stage(134, 265, 'Lại là bộ ba Âm Thanh', 'Zaku, Dosu và Kin chờ ở phần sâu nhất của Rừng Chết.'),
  stage(135, 268, 'Tham vọng của Baki', 'Baki không muốn Làng Cát cúi đầu thêm nữa.'),
  stage(136, 269, 'Ba chị em Làng Cát', 'Temari, Kankuro và Gaara lần lượt chặn đường vào rừng trúc.'),
  stage(137, 272, 'Kabuto trong rừng trúc', 'Kabuto cũng có mặt trong ảo cảnh này.'),
  stage(138, 273, 'Sasuke trở về?', 'Sasuke đứng đó như chưa từng rời đi.'),
  stage(139, 274, 'Sakura giả', 'Sakura không tin bạn là thật.', { outro: [140] }),
  stage(141, 275, 'Hai Naruto', 'Naruto cũng nghĩ bạn là kẻ giả mạo.', { outro: [142] }),
  stage(143, 276, 'Phá giải ảo thuật', 'Kakashi này không phải Kakashi thật. Đánh bại hắn thì ảo cảnh sẽ tan.', { outro: [144], items: { [CARD.KAKASHI]: 5 } }),
  boss(311, 'Temari', 'Temari thật tìm đến để đấu một trận đàng hoàng.', { items: { [ITEMS.SCROLL_S]: 3 } }),

  // ---- Chương 12: Tung Tích Orochimaru ----
  talk(145, TSUNADE, 'Tiên Nhân Cóc', 'Jiraiya đã trở về và muốn đưa bạn cùng Naruto đi tìm Orochimaru.', 'Có người muốn gặp các ngươi. Đừng để ông ta dạy hư.', 'Ai vậy ạ?'),
  stage(146, 279, 'Rắc rối ở quán trọ', 'Jiraiya đi "thu thập thông tin" quá lâu, và đội cận vệ đã nổi giận.', { outro: [147] }),
  stage(148, 282, 'Băng cướp Hanzaki', 'Một băng cướp tưởng Jiraiya chỉ là ông già vô hại.', { outro: [149], items: { [CARD.JIRAIYA]: 3 } }),
  stage(150, 285, 'Gia tộc Fuma', 'Ba ninja gia tộc Fuma biết bạn đang hỏi về Orochimaru.'),
  boss(312, 'Hinata', 'Hinata muốn cho Naruto thấy mình đã mạnh lên.', { items: { [CARD.HINATA]: 5 } }),

  // ---- Chương 13: Hang Ổ Làng Âm Thanh ----
  stage(152, 291, 'Kagero biến hình', 'Kagero ở lại cầm chân để đồng đội chạy thoát.', { outro: [154] }),
  stage(155, 293, 'Kẻ được hồi sinh', 'Orochimaru đã hồi sinh ba ninja Fuma dưới hình dạng ghê rợn.'),
  stage(156, 298, 'Y tá của Orochimaru', 'Sâu trong hang ổ, một người hầu ra đón bạn. Nụ cười của cô ta không ổn chút nào.'),
  plain(300, 'Arashi', 'Thủ lĩnh gia tộc Fuma canh giữ căn phòng cuối cùng.', { items: { [ITEMS.SCROLL_S]: 3 } }),
  boss(313, 'Kankuro', 'Kankuro mang theo những con rối mới.', { items: { [ITEMS.SCROLL_SS]: 2 } }),

  // ---- Chương 14: Hải Quốc ----
  talk(157, TSUNADE, 'Lời đồn về quỷ biển', 'Orochimaru lại trốn thoát. Tsunade có một nhiệm vụ khác cho bạn.', 'Đừng ủ rũ nữa. Ngoài biển đang có chuyện lạ.', 'Chuyện gì vậy ạ?'),
  stage(158, 314, 'Bến cảng bị chiếm', 'Ninja Âm Thanh đang canh gác bến cảng.'),
  stage(159, 318, 'Yoroi trên thuyền', 'Con thuyền ra đảo có người quen cũ.'),
  stage(160, 322, 'Isaribi', 'Quỷ biển hóa ra là một cô gái.', { outro: [161] }),
  stage(162, 325, 'Thí nghiệm của Amachi', 'Kẻ đã biến Isaribi thành quái vật đang ở trong căn cứ.'),
  talk(163, TSUNADE, 'Isaribi về làng', 'Đưa Isaribi về và báo cáo với Tsunade.', 'Ta đã nghe chuyện của cô bé.', 'Bà chữa được cho bạn ấy chứ?'),
  boss(338, 'Kisame', 'Kisame của Akatsuki đang lảng vảng ngoài khơi.', { items: { [ITEMS.SCROLL_SS]: 2 } }),

  // ---- Chương 15: Làng Sao ----
  stage(164, 326, 'Kẻ tìm kho báu', 'Tin đồn về một ngôi sao rơi khiến bọn cướp kéo đến khu rừng ngoại ô.'),
  stage(165, 332, 'Natsuhi', 'Một nữ ninja Làng Sao đang bảo vệ viên thiên thạch, nhưng không phải để dùng nó.', { outro: [166] }),
  stage(167, 337, 'Tham vọng của Akaboshi', 'Akaboshi sẵn sàng hy sinh cả làng để có sức mạnh của ngôi sao.', { items: { [ITEMS.SCROLL_SS]: 2 } }),
  boss(339, 'Itachi', 'Itachi đã giữ lời: hai người gặp lại nhau.', { items: { [ITEMS.GOLD_CHEST]: 2 } }),

  // ---- Chương 16: Giải Cứu Gaara ----
  talk(16_001, TSUNADE, 'Tin khẩn từ Làng Cát', 'Một con chim đưa thư từ Làng Cát vừa tới chỗ Tsunade.',
    'Akatsuki đã bắt Gaara, giờ là Kazekage của Làng Cát. Chúng muốn con quái vật một đuôi trong người cậu ta. Các ngươi lên đường ngay.', 'Con đi ngay!', { drama: null }),
  plain(343, 'Deidara trên trời Làng Cát', 'Deidara đang thả đất sét nổ xuống Làng Cát.'),
  plain(346, 'Phân thân của Itachi', 'Ở biên giới Hà Quốc, Akatsuki cử người ra câu giờ.'),
  plain(350, 'Bẫy gương', 'Kết giới trước căn cứ tạo ra bản sao của chính đồng đội bạn.', { items: { [CARD.GAI]: 5 } }),
  plain(352, 'Vào căn cứ Akatsuki', 'Tảng đá chắn cửa hang đã vỡ. Deidara vẫn còn ở bên trong.', { items: { [ITEMS.SCROLL_SS]: 2 } }),
  boss(353, 'Sasori', 'Sasori của Cát Đỏ và đội quân rối của hắn là chướng ngại cuối cùng trước Gaara.', { items: { [CARD.GAARA]: 5, [ITEMS.GOLD_CHEST]: 1 } }),

  // ---- Chương 17: Cầu Thiên Địa ----
  talk(17_001, TSUNADE, 'Cuộc hẹn trên cầu', 'Gaara đã được cứu. Sasori để lại một manh mối về Orochimaru.',
    'Trước khi chết, Sasori nhắc tới một cuộc hẹn với gián điệp của hắn trên cầu Thiên Địa. Người đó làm việc cho Orochimaru, nghĩa là có thể lần ra Sasuke.', 'Lần này con sẽ đưa Sasuke về!', { drama: null }),
  plain(357, 'Cửu Vĩ mất kiểm soát', 'Cơn giận của Naruto đã đánh thức Cửu Vĩ ngay trên cầu.', { items: { [CARD.NARUTO]: 10 } }),
  plain(360, 'Gặp lại Sasuke', 'Sâu trong căn cứ Làng Âm Thanh, Sasuke nhìn bạn như nhìn người lạ.', { items: { [CARD.SASUKE]: 10 } }),
  plain(364, 'Người đeo mặt nạ xoáy', 'Akatsuki tấn công Chùa Lửa. Tên đeo mặt nạ này không ngốc như hắn giả vờ.'),
  plain(365, 'Năm trái tim của Kakuzu', 'Kakuzu xuất hiện ở Rừng Hươu của gia tộc Nara.', { items: { [CARD.SHIKAMARU]: 10 } }),
  boss(366, 'Hidan', 'Hidan không thể chết. Hãy cùng Shikamaru tìm cách khác.', { items: { [ITEMS.GOLD_CHEST]: 2 } }),

  // ---- Chương 18: Vũ Quốc ----
  talk(18_001, TSUNADE, 'Đất nước không ngớt mưa', 'Jiraiya đã tìm ra nơi ẩn náu của thủ lĩnh Akatsuki.',
    'Jiraiya đã một mình tới Vũ Quốc để tìm thủ lĩnh Akatsuki. Ta có linh cảm không lành. Hãy theo ông ấy.', 'Bọn con sẽ đưa thầy Jiraiya về!', { drama: null }),
  plain(369, 'Kabuto trong rừng rậm', 'Kabuto cũng đang tìm đường vào Vũ Quốc.'),
  plain(370, 'Bài học của Jiraiya', 'Jiraiya chỉ cho đi cùng nếu bạn thắng được ông.', { items: { [CARD.JIRAIYA]: 10 } }),
  plain(371, 'Thiên thần giấy', 'Konan gieo mình xuống giữa cơn mưa giấy.'),
  boss(372, 'Pain', 'Thủ lĩnh Akatsuki, người mang Rinnegan. Hãy kết thúc chuyện này.', { gift: 200, items: { [ITEMS.GOLD_CHEST]: 3, [ITEMS.SCROLL_SS]: 5 } }),
  talk(18_999, TSUNADE, 'Bình yên trở lại', 'Trận chiến đã kết thúc. Hãy trở về báo tin cho Tsunade.',
    'Ta đã thấy ngọn lửa ý chí trong mắt con từ lần đầu gặp mặt. Làng Lá nợ con một lời cảm ơn. Giờ thì đi nghỉ đi, đó là lệnh!', 'Con đã về!', { drama: null, gift: 300 }),
];

const SIDE = [
  {
    id: 9101,
    after: 5,
    name: 'Nâng cấp kỹ năng',
    desc: 'Mở bảng Kỹ năng rồi bấm vào một ô tròn để cộng điểm. Mở đủ 7 điểm thì kỹ năng lên cấp, và mọi đồng đội đều được hưởng.',
    objective: { type: 'do', event: 'skill', panel: UI.SKILL, panelName: 'bảng Kỹ năng' },
    reward: { exp: 200, silver: 3000, arcana: 60 },
  },
  {
    id: 9102,
    after: 7,
    name: 'Đồng đội đầu tiên',
    desc: 'Ebisu, thầy của Konohamaru, muốn đi cùng bạn. Dùng thẻ chiêu mộ của thầy ấy trong bảng Chiêu mộ.',
    objective: { type: 'do', event: 'recruit', panel: UI.RECRUIT, panelName: 'bảng Chiêu mộ' },
    reward: { exp: 400, silver: 5000, arcana: 60 },
  },
  {
    id: 9103,
    after: 4000,
    name: 'Vũ khí đầu tiên',
    desc: 'Mở Túi rồi bấm đúp vào Shuriken để mặc. Mở bảng Nhân vật để xem trang bị và chỉ số của từng người.',
    objective: { type: 'do', event: 'equip', panel: UI.PACKET, panelName: 'Túi' },
    reward: { exp: 100, silver: 3000 },
  },
  {
    id: 9104,
    after: 9103,
    name: 'Cường hóa trang bị',
    desc: 'Mở bảng Cường hóa, chọn một món rồi bấm nút cường hóa. Trang bị cường hóa được tối đa bằng cấp của bạn.',
    objective: { type: 'do', event: 'strengthen', panel: UI.STRENGTHEN, panelName: 'bảng Cường hóa' },
    reward: { exp: 150, silver: 4000 },
  },
  {
    id: 9105,
    after: 9104,
    name: 'Đi chợ',
    desc: 'Mở Cửa hàng và mua một món bất kỳ. Trang bị thường giá rẻ, hàng hiếm thì đổi bằng uy danh.',
    objective: { type: 'do', event: 'buy', panel: UI.SHOP, panelName: 'Cửa hàng' },
    reward: { exp: 200, gift: 30, silver: 3000 },
  },
  {
    id: 9106,
    after: 5302,
    name: 'Phó bản tinh anh',
    desc: 'Đối thủ mỗi cửa do vòng quay chọn ra. Hãy qua một cửa của phó bản tinh anh đầu tiên. Qua trọn phó bản thì Kabuto sẽ chịu gia nhập.',
    objective: { type: 'do', event: 'elite', panel: UI.ELITE, panelName: 'Phó bản tinh anh' },
    reward: { exp: 60_000, silver: 30_000, arcana: 100 },
  },
  {
    id: 9100,
    after: 4,
    repeat: true,
    name: 'Luyện tập không ngừng',
    desc: 'Thắng 3 trận bất kỳ ở bãi luyện tập. Nhiệm vụ này làm lại được nhiều lần.',
    objective: { type: 'kill', place: 'training', count: 3 },
    reward: { exp: 500, silver: 5000, arcana: 30 },
  },
];

export const QUESTS = [
  ...MAIN.map((quest, i) => ({ ...quest, main: true, after: MAIN[i - 1]?.id })),
  ...SIDE.map((quest) => ({ ...quest, side: true })),
];
