# Ghi chú kỹ thuật

Dành cho người muốn sửa hoặc viết tiếp server.

## Cấu trúc

```
src/
  config/       đọc .env, mở database và cập nhật cấu trúc bảng (db.js)
  models/       câu lệnh SQL
  services/     nghiệp vụ tài khoản, phiên đăng nhập, nhân vật
  controllers/  nhận yêu cầu, gọi service, trả kết quả
  routes/       địa chỉ → middleware → controller
  middlewares/  đăng nhập, bảo mật, giới hạn tốc độ, hình thay thế, ghi yêu cầu lạ, xử lý lỗi
  views/        trang EJS: đăng nhập, đăng ký, chơi, nạp, quản lý, lỗi
  public/       CSS và JavaScript phía trình duyệt; admin/ là trang quản lý: tabs/ cho tài khoản, power/ cho mục Sức mạnh, events/ cho sự kiện, buffs/ cho buff tự tạo
  utils/        mật khẩu, kiểm tra dữ liệu, lớp lỗi
  game/         server game qua socket TCP
scripts/        phần sau các file .bat: play.js, admin.js, pack.js (đóng gói), shell.js (dựng phần vỏ của client), embedded.js (server chạy kèm bản đóng gói), hosts.js (trả launcher gốc về như ban đầu)
client/         client riêng trên Electron 11, viết kiểu CommonJS vì Electron này dùng Node 12
```

Trong `src/game`, mỗi hệ thống một file cùng tên, gói tin của nó ở `<tên>-messages.js`, bảng số ở `data/<tên>.js`:

| Nhóm | File |
| --- | --- |
| Nền | `game-server.js` nhận kết nối; `tickets.js` vé vào game dùng một lần; `player-session.js` xử lý từng gói của người chơi, bản đồ, trận đấu; `codec.js`, `commands.js`, `messages.js` là gói tin; `features.js` là nơi các hệ thống nhỏ cất trạng thái và đếm lượt trong ngày |
| Dùng chung | `calendar.js` ngày và tuần; `metrics.js` đếm việc theo ngày, tuần, kỳ khai mở; `rewards.js` tra vật phẩm trong bảng quà; `text.js`; `mailbox.js` hộp thư thưởng; `currency.js` |
| Cốt truyện | `story.js` hội thoại, nhiệm vụ, phân cảnh; `quest-log.js`; `campaign.js` các chương và sao; `guide.js` hướng dẫn tân thủ; `pace.js` mức thưởng; `battle-test.js` thử trận |
| Đội | `team.js`, `skill-book.js`, `talents.js`, `kekkei.js`, `bonds.js`, `foster.js`, `gates.js`, `transform.js`, `pets.js`, `boosts.js`; `recruitable.js` ai chiêu mộ được |
| Đồ đạc | `inventory.js`, `equipment.js`, `workshop.js` cường hóa, ngọc và rèn, `fusion.js` hợp thành trang bị, `shop.js`, `loot.js` đồ rơi, `usables.js` vật phẩm có tác dụng riêng, `gift-text.js` đọc nội dung hộp quà từ câu mô tả |
| Đánh | `elite.js`, `expedition.js` chiến dịch, `boss.js` và `world-boss.js`, `arena.js` và `arena-bots.js`, `raid.js` phó bản ẩn, `tower.js`, `escort.js`, `ninja-war.js` và `war-map.js`, `leaf-war.js`, `tournament/` |
| Trận đấu | `battle/`: `battle.js` luật trận, `combatant.js` một người, `buffs.js`, `traits.js` thiên phú và đồ đỏ, `badges.js` icon nội tại, `encode.js`; `loadout.js` thanh kỹ năng; `formulas.js` chỉ số, sát thương, kinh nghiệm |
| Sự kiện | `events/` mỗi sự kiện nhỏ một file; `incomes.js` nạp, tiêu, khai mở; `peaks.js` bảng đỉnh cao; `festival.js` sự kiện tuần; `holiday.js`, `lunar.js`, `funds.js`; `settings/` bảng giá và quà sửa được ở trang quản lý |
| Hằng ngày | `activity.js`, `hokage-road.js`, `login-gifts.js`, `farm.js`, `gestures.js`, `club.js`, `achievements.js`, `wallet.js` và `vip.js` |
| Nhiều người | `friends.js` bạn bè và chat, `guild/`, `elite-ranking.js` và `roster.js` bảng xếp hạng |
| Trang quản lý | `game-master.js` sửa nhân vật, `power-desk.js` sửa các hệ thống sức mạnh, `power-catalog.js` tên và mức cao nhất của chúng, `best-gear.js` chọn bộ đồ mạnh nhất, `offline-session.js` phiên tạm của người không ở trong game, `catalog.js` danh mục và hình |
| File của client | `data/tables.js` đọc bảng dữ liệu, `data/maps.js`, `data/art.js`; `dictionary.js` bảng riêng cho từng người chơi; `art/` dựng lại hình còn thiếu |

## Số nào lấy từ game, số nào tự đặt

Kỹ năng, buff, trang bị, ngọc, điều kiện chiêu mộ đọc thẳng từ bảng dữ liệu của game. Bảng đó không có công thức sát thương, giá nâng kỹ năng, giá cường hóa và tỉ lệ rơi đồ, nên các số này do bản offline tự đặt: sửa trong `formulas.js`, `pace.js` (thưởng cốt truyện), `skill-book.js`, `equipment.js`, `shop.js` và `loot.js`.

Giá, tỉ lệ và quà của các sự kiện trên màn hình chính sửa ở trang quản lý, không cần đụng tới mã.

## API

Gốc là `/api/v1`. Gửi token qua header `Authorization: Bearer <token>`, hoặc dùng cookie của trang đăng nhập.

| Phương thức | Địa chỉ | Quyền |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | khách |
| GET | `/auth/me` | đăng nhập |
| POST | `/auth/logout`, `/auth/logout-all`, `/auth/change-password` | đăng nhập |
| GET | `/auth/sessions` | đăng nhập |
| DELETE | `/auth/sessions/:id` | đăng nhập, phiên của mình |
| GET | `/characters` | đăng nhập |
| DELETE | `/characters/:id` | đăng nhập, nhân vật của mình (xóa để tạo lại) |
| GET | `/admin/catalog` | admin, mọi vật phẩm và nhẫn giả |
| PUT, DELETE | `/admin/items/:mã món/picture` với `{"icon": 500}`, `{"drawing": "heart"}` hoặc `{"png": "<base64>"}` | admin, đổi icon của món đó cho cả server; DELETE trả hình gốc |
| GET, POST | `/admin/users?search=&page=&limit=` | admin |
| GET, PATCH, DELETE | `/admin/users/:id` với `{"disabled": true}` hoặc `{"role": "admin"}` | admin |
| PUT, POST | `/admin/users/:id/password`, `/kick` | admin |
| POST, PATCH, DELETE | `/admin/users/:id/character` | admin |
| PUT | `/admin/users/:id/identity`, `/skills`, `/formation`, `/quest`, `/elites` | admin |
| POST | `/admin/users/:id/items`, `/admin/users/:id/ninjas`, `/admin/users/:id/ninjas/max` | admin |
| PATCH, DELETE | `/admin/users/:id/items/:entry`, `/admin/users/:id/ninjas/:entry` | admin |
| GET | `/admin/users/:id?power` | admin, kèm mọi hệ thống sức mạnh; thêm `?power` vào lệnh sửa nào cũng được |
| PUT | `/admin/users/:id/power` | admin, phần dùng chung: năng lượng bát môn, mảnh lõi, biến hình, điểm đấu trường |
| PUT | `/admin/users/:id/power/:nhẫn giả` | admin, `kekkei`, `gates`, `foster`, `pet`, `bonds` của một người |
| POST | `/admin/users/:id/power` với `{"goal": "max", "systems": ["gates"], "who": 1}` | admin, nâng hết mức (`max`), về 0 (`none`), hoặc mặc bộ mạnh nhất (`best`) |
| POST | `/admin/users/:id/power/:nhẫn giả/talents` | admin, bật hết thiên phú |
| POST, PATCH, DELETE | `/admin/users/:id/pets`, `/boosts` | admin |
| GET, POST | `/admin/buffs` | admin, buff tự tạo |
| PUT, DELETE | `/admin/buffs/:id` | admin |
| POST | `/admin/buffs/:id/give` với `{"asItem": false, "to": ["<mã tài khoản>"]}` | admin, bỏ `to` là trao cho mọi nhân vật |
| GET | `/admin/events`, `/admin/events?group=war` | admin, mọi sự kiện kèm giá, quà và cách sửa; `group=war` là chín làng của Đại chiến Nhẫn giả (`war1` tới `war9`), `group=dummy` là bao cát thử trận (`dummy`) |
| POST | `/admin/events/:key/preview` | admin, chỉ số thật của boss hoặc quái tính từ các ô đang sửa, chưa lưu gì |
| PUT, DELETE | `/admin/events/:key` | admin, lưu hoặc về mặc định |

`GET /healthz` cho biết server và database có hoạt động không.

## Gói tin chưa hỗ trợ

Khi bạn bấm vào tính năng chưa có, server ghi mã gói tin (hoặc yêu cầu web) vào `captures/<ngày>.jsonl`. Đó là danh sách việc cần viết tiếp.
Mật khẩu và token được ẩn, nhưng dữ liệu nhị phân và chữ thường trong yêu cầu web thì **không ẩn được**: xem lại trước khi gửi cho người khác.

## Lưu ý khi viết tiếp

- `play.bat` mở client bằng các tham số `--naruto-...` (`parseLaunch` trong `client/settings.js`) để dùng server và database của dự án. Bản đóng gói không có tham số nào nên tự mở server nằm cùng thư mục.
- Launcher gốc không còn được dùng để chơi, nhưng server vẫn trả lời được nó. Launcher đọc chữ trên mọi trang nó tải: thấy `OK200` thì mở trang đăng nhập, thấy `FAIL` thì mở `/startpage.php`. Không trang HTML nào được chứa hai chuỗi này.
- Client riêng dùng Chromium 87, launcher gốc dùng Chromium 79. Các trang hiện viết theo bản 79 (ví dụ không dùng `?.`).
- Trận đấu do server tính, client chỉ phát lại. Công thức gốc không có trong client, nên `formulas.js` là ước lượng.
- Vị trí quái và NPC cũng không có trong client. Trong ải, quái đứng đúng chỗ nhân vật đó xuất hiện trong phân cảnh; ải không có phân cảnh thì `game-server.js` tự chọn ô đi được.
- Bảng dữ liệu (nhân vật, quái, kỹ năng, vật phẩm...) nằm trong `Resource/ui/newshare/CompressXML.swf`, thực chất là XML nén zlib.
- Phân cảnh cốt truyện có sẵn trong `drama.xml` của client. Server chỉ gọi số phân cảnh và nhận báo khi diễn xong.
- Client chỉ nhận gói bản đồ thế giới một lần mỗi phiên: gửi lại thì các chương biến mất. Mở thêm chương hay ải thì dùng gói `CHAPTER_OPENED`, `STAGE_OPENED`.
- Rời bản đồ loại 2 (ải) thì client mở lại bảng chương, và treo nếu bảng đó chưa từng được tải. Vì vậy ải chỉ vào được từ bản đồ thế giới, còn khu vực khác dùng loại 3.
- Nhiệm vụ có thưởng uy danh làm client không đọc được cả danh sách nhiệm vụ (lỗi trong `Task.GetTaskOtherPrize`), nên uy danh chỉ nằm trong rương ải.
- Phân cảnh có `AttackMonster` tự gọi trận đấu với quái mang mã đội đó (`DRAMA_TEAMS` trong `story.js`). Server mà từ chối trận này thì client kẹt trong phân cảnh.
- Trận đấu treo ở màn hình đen nếu thiếu hình nền. Bản đồ không có hình nền riêng thì `data/maps.js` chọn cảnh giống nhất.
- Đừng gửi `CLOSE_NPC_DIALOG` rồi mới gửi câu nói tiếp: đóng hộp thoại là client quên NPC đang nói và bỏ qua câu sau. Khung hội thoại chỉ hiện ba dòng lời nói và ba dòng lựa chọn.
- Hai người thật đánh nhau thì chung một `Battle` và nhận đúng những gói như nhau (`duel.js`): client tự nhận ra bên của mình theo guid. Phải đặt cờ PVP trong gói mở trận, báo `BATTLE_PRELOADED` của đối thủ, và chỉ tính lượt kế khi cả hai đã xin.
- Xem lại trận: `battle/recording.js` ghi đúng những gói tin mà client nhận, nén rồi cất vào bảng `replays`; mã nhân vật hai bên được thay lúc phát. `replay.js` đứng vào chỗ của một trận đấu tập (`session.duel`) và đưa lần lượt từng gói khi client xin lượt kế. Các nút Xem lại của client mở địa chỉ `playerurl` + mã trận ở cửa sổ mới, tức trang `/xem-tran`: trang đó chỉ báo cho server phát trong game rồi tự đóng.
- Giải liên server: `tournament/cup-run.js` đánh thật cả kỳ (hơn 200 trận) dưới dạng generator, `tournament.js` tính dần từng chút khi hết giờ ghi danh để người đang chơi không bị khựng, ai hỏi sớm thì tính nốt ngay. Bot của giải (`cup-bots.js`) có mã `bot-<hạng>` với hạng từ một triệu, gồm số thứ tự và mức nâng, nên chỉ từ mã là dựng lại được. Chưa có kỳ nào thì tính sẵn kỳ tuần trước để có tượng.
- Tượng nhà vô địch (`tournament/statue.js`) là một NPC dùng hình 29998 (nam) và 29999 (nữ) của bộ file game. Bảng thông tin nhân vật của client chỉ điền đủ khi chính nó hỏi, nên NPC không mở bảng đó được.
- `crowd.js` lo việc nhìn thấy nhau. Người khác mang mã riêng từ 100.000 trở lên, còn chính mình luôn là 1.
- Gói `OBJECT_MOVE` mang giờ tới nơi mà client không dùng để tính tốc độ, nhưng bằng 0 thì nó cho là không phải đi: nhân vật bật dáng chạy rồi đứng yên. Client đang đi gửi xen kẽ `MOVE` (ô sắp tới) và `MOVE_END` (chỗ đang đứng); chỉ chuyển ngay cái đầu, còn cái sau đợi tới khi dừng hẳn, kẻo người khác thấy mình giật lùi.
- Gói `OBJECT_APPEAR` và `OBJECT_CHANGE` mang đủ mọi bùa kèm chỉ số, vì bảng thông tin của người khác chỉ đọc từ đó. Buff tạo sau khi client của người xem tải bảng thì chưa có tên, nên gửi với hàng số 2 để không hiện icon.
- Câu cảnh báo, thư và loa có sẵn trong bảng `notice` của game: gửi mã câu bằng `warning`, `letter` trong `messages.js` và `herald.js`, đừng viết lại câu mới.
- Bảng Đại hải trình giữ chung giờ đến cho mọi thuyền trên cùng tuyến, nên mỗi tuyến chỉ có một thuyền, và phải gửi lại tuyến trước mỗi lần gửi thuyền.
- Vài bảng (xếp hạng đấu trường, hai quỹ) chỉ nghe trả lời sau khi tải xong giao diện, nên lần mở đầu server gửi nhắc lại vài lần.
- Client chỉ có một hộp thông báo, cái sau đè cái trước: lúc vào game mọi `notify` được gom thành một.
- Mã nhiệm vụ và mã ải được lưu trong database, đừng đổi mã đã phát hành.
- Khi đổi bản đồ phải báo từng NPC và quái biến mất, client không tự dọn.
- Trận nào cũng phải gửi gói phần thưởng trước kết quả, kể cả khi thua, nếu không client kẹt ở màn hình K.O.
- Gói `OPENED_UIS` kèm danh sách hướng dẫn đã xem. Bỏ trống thì màn hướng dẫn của client khóa bảng vừa mở.
- Bảng phó bản tinh anh chỉ có bốn ô cho mỗi phần thưởng, tính cả tiền lẫn vật phẩm; nhiều hơn thì client lỗi, còn số món thay đổi giữa các phó bản thì ô thừa vẫn hiện hình cũ. Nút *Làm Mới* chỉ hiện khi gói quyền lợi VIP cho phép, nên server gửi gói đó dù không có VIP.
- Thêm một hệ thống nhỏ: viết một lớp nhận `session`, cất trạng thái bằng `session.features`, tạo nó trong `#startPlaying` của `player-session.js`, thêm mã bảng vào `OPENED_UIS`. Nếu nó cộng chỉ số thì thêm hàm `bonusOf(id)` vào `#sourcesOf` trong `team.js` và tạo cả trong `offline-session.js`, để trang quản lý tính đúng. Muốn sửa được từ trang quản lý thì thêm hàm `put` cho nó, gọi trong `power-desk.js`, rồi thêm một thẻ ở `public/admin/power/cards.js`.
- Bảng nào không có mã trong `OPENED_UIS` thì client không mở, và không báo gì.
- Phần thưởng gửi bạc là chuỗi: gửi `"0"` thì client vẽ thêm một ô bạc trống.
- Client tự dời vật phẩm vào ô trống đầu tiên rồi gửi lại vị trí cả túi, nên `inventory.js` chọn ô theo đúng cách đó.
- Bản client này thiếu một dòng khai báo ở hai chỗ trong cửa hàng (hộp xác nhận mua, trang chuộc lại). Cách tránh nằm ở hàm `shop` trong `item-messages.js`.
- Hơn 70 loại quái không có `01.swf`: client lấy dáng đứng trong trận (`d04.swf`), mà file đó chỉ có hướng nhìn ngang. Cho đứng hướng khác thì client vẽ quả trứng, nên hướng phải lấy từ `ArtLibrary.facing`.
- Giá huyết kế lấy đúng bảng của game. Riêng bí kỹ đổi đơn vị vì bảng tính cho mức thu nhập ở server gốc: trong bảng Huyết kế, số bí kỹ đang có hiện gấp 100 lần so với thanh tiền (`ARCANA_UNIT` trong `kekkei.js`).
- Bot đấu trường và quái luôn bật mọi thiên phú, bot cũng gắn ràng buộc mà không cần đủ người.
- Đội hình bot (`#mates` trong `arena-bots.js`): đồng đội chọn đều trong mọi nhẫn giả, rồi mỗi người được nâng tới bậc có sức ngang mức của hạng đó, nên đội khác nhau mà sức vẫn đều. Mười đội đầu ghi ở `META_TEAMS` trong `data/arena.js`, đã chọn bằng cách cho đấu thử với nhau.
- Hoạt ảnh trên người trong trận (`art/battle-effects.js`): client chỉ nạp những mã ghi trong gói mở trận, nên mã nào thiếu ở đó thì không bao giờ hiện. Mã dương (`effects/buff`) bám theo buff và lặp mãi, chỉ gửi kèm buff; mã âm (`effects/hit`) diễn một lần, dùng cho trúng đòn, hồi máu, chakra. Cột `特效编号` của một dòng buff là hiệu ứng lúc nó phát huy tác dụng (Izanagi -20001, Hồi sinh -20002), còn hiệu ứng lúc dính buff ghi ở kỹ năng.
- Trại chiêu mộ (`events/camp.js`, số liệu ở `data/camp.js`): client ghi trên thẻ giá khi thiếu đồng đội cần có (`price`), và gửi `type` 0 hay 1 theo giá đủ hay thiếu đồng đội. Client tự giấu những người đã có trong Sách nhẫn giả. Người không có ảnh thẻ (`ui/dialog/huobanzhaomu/card/<mã>.png`) thì `art/recruit-cards.js` dựng từ ảnh nửa người.
- Boss bang (`guild/zone-lords.js`): `lordOf` lấy trùm từ cài đặt `guild.lords`, thiếu hình chiến đấu thì chỉ còn boss của bảng. Chiêu phản sát thương bị bỏ ở trận này, vì boss dày máu mà phản 90% thì ai đánh cũng tự chết. Quà trong hộp thư trao qua `Mailbox.open`, hàm này kể ra trong thư có gì.
- Rút phần trăm máu (`battle/drains.js`): `Battle` nhận `drains: { red, blue }`, bên nào `false` thì chảy máu, bỏng, độc và chiêu trừ phần trăm máu của bên đó không có tác dụng. `PlayerSession.fight` lấy theo `pvp`; mỏ của Đại chiến Nhẫn giả tắt cả hai bên, quái và boss thì luôn bật. Độc của bộ Manda (`everywhere` trong `traits.js`) không theo luật này, và lên boss thế giới thì tính trên máu thật nhưng mỗi lần trừ tối đa `BOSS_POISON_MAX`. Câu ghi chú trong mô tả do `markDrains` và `dictionary.js` thêm vào.
- Cấm thuật của máy: `Battle` nhận `foeArts`, `#pickArt` chọn cái đang cần nhất. Đội do máy cầm dựng bằng `sideOf` trong `rivals.js`. Client chỉ hiện icon cấm thuật trên đầu đối thủ khi gói mở trận có thông tin chủ đội (`rival`), không có mà vẫn gửi thì nó dừng vì lỗi.
- Thiên phú (`battle/traits.js`): câu mô tả đơn giản thì đọc thẳng từ chữ, câu có luật riêng thì khai trong `SPECIAL`, phần chỉ có trong PvP nằm ở `pvp`. Bản dịch hay lẫn tên chỉ số, nên khi mô tả khác mã chức năng của dòng buff thì theo mã; `TALENT_TEXTS` trong `dictionary.js` sửa chữ hiện trong game cho khớp. `attackPerRound` (công tăng theo hiệp) đếm bằng `stood` của từng người trên sân, không dùng chung với `stacks` vì ở đó số trên 1 được hiểu là cộng thẳng. Mỗi luật có một bài thử trong `test/talent-rules.test.js`.
- Chỗ bảng không ghi rõ nên phải tự hiểu: mức của các hiệu ứng xấu do da độc của Utakata (`CURSES` trong `battle.js`), và hai câu dịch tối nghĩa của Kakuzu (2005) và Hanzo (2029).
- Trang Ràng buộc trong bảng Thuộc tính chỉ vẽ lại khi nhận gói đổi một người (`sendMember`), gói cả đội thì nó bỏ qua.
- Client không tự dọn icon buff khi đổi người, nên người gục phải được gỡ hết icon trước gói đổi người. Icon nội tại (`battle/badges.js`) gửi trong phần phản hồi đầu lượt.
- Client đọc tên, chỉ số và giá từng bậc nhẫn giả trong `CompressXML.swf`, và dò bảng này rất chậm khi nó dài ra, nên không thể thêm cả chín nghìn bậc. `dictionary.js` dựng cho mỗi tài khoản một bản riêng khi mở trang vào game, gửi qua địa chỉ `/cdn_rus/u-<mã tài khoản>/Resource/...`; mọi file khác ở địa chỉ đó vẫn lấy từ thư mục game chung. File gốc trên đĩa không bị sửa.
- Hợp thành trang bị (`fusion.js`): món trên lò có nơi chứa `bench` trong bộ nhớ nhưng lưu vào database là ở trong túi, và vẫn giữ một ô túi, nên thoát game lúc nào cũng không mất. Client không nhận ra ô mà người chơi thả vào, nên server chọn ô: món đầu tiên vào ô giữa. Gói dời món trên lò trùng mã 5125 với bảng xếp hạng đỉnh cao, phân biệt bằng `p`.
- Gói `SYSTEM_MESSAGE` (câu báo ngắn, thư ở mép dưới) phải gửi dạng nhị phân; client còn lớp đọc JSON đời cũ nhưng không dùng tới.
- Quái ở Hoang mạc Lục Đạo là nhóm 8000-8012 trong bảng quái gốc (`DESERT_MOBS` trong `data/boss.js`). Trên bản đồ kiểu 5, client chỉ tự vào trận khi chạm hình 50000 và 50001; quái khác phải được bấm chọn. Số con, chỗ đứng và phần thưởng là tự đặt.
- Đồ của bot: `gear-mix.js` phối mỗi bộ đồ đỏ một mảnh để lấy hiệu ứng ngay từ món đầu tiên, vì lực chiến không tính các hiệu ứng đó. Cách phối trong `data/gear-mixes.js` đo bằng trận đánh giữa các đội bot: thêm nhẫn giả hay đổi luật trận thì nên đo lại. Bot chưa nâng hết mức dùng `YOUNG_MIX`, và có đồ đỏ dần theo mức nâng. Buff của bot ở nhóm cài đặt `bots` (`settings/bots.js`), đổi là `GameServer.forgetBots()` để dựng lại.
- Gói dữ liệu cho máy mới (`scripts/bundle.js`): AES-256-GCM, từng phần 45 MB ở nhánh `du-lieu`, danh sách và mã kiểm ở `scripts/bundle.json`. `play.js` mở gói khi thiếu file game, ưu tiên bản đã có trong git của máy rồi mới tải từ GitHub; dở dang thì lần sau làm tiếp. Khóa ở `khoa-du-lieu.txt`, không commit.
- Icon trang bị năm phẩm chỉ khác nhau ở tấm nền. `art/gear-icons.js` tách hình khỏi nền từ hai phẩm có file, rồi đặt lên nền của phẩm bị thiếu. Tính lúc chạy từ file game của máy, không có hình nào nằm trong repo.
- Cache của launcher thiếu hơn 500 icon vật phẩm. Lớp `Icons` trong `catalog.js` tìm hình thay thế, dùng chung cho client và trang quản lý: hình thật của món cùng loại, chân dung thật của nhẫn giả hay linh thú, rồi tới hình vẽ sẵn trong `src/public/icons` (phông Noto Color Emoji, giấy phép OFL; riêng `9004.png` là Kabutowari tự vẽ). Tên nào dùng hình nào thì sửa ở `data/icon-kinds.js`. Icon đổi ở trang quản lý thì `item-pictures.js` giữ: nó sửa thẳng bảng vật phẩm, còn `dictionary.js` ghi mã icon mới vào `CompressXML.swf`; mỗi ảnh tải lên có một mã riêng từ 890001 vì client nhớ hình theo mã.
- NPC chỉ có hình trên bản đồ (Thợ rèn, Ibiki...) thì thiếu `99003.swf`, ảnh nửa người trong hội thoại. `art/portraits.js` dựng file này từ dáng đứng `01.swf`. Có file gốc thì server tự dùng file gốc.
- Thợ rèn (`smith.js`): client có hình (mã 20020) nhưng không có luật, vì hội thoại nằm ở server gốc. Tỉ lệ gộp 5 lấy từ mô tả của cuộn; tỉ lệ tách và giá là tự đặt, sửa ở đầu file.
- Mười bốn nhân vật (Konan, Killer Bee, Tobirama...) thiếu `fight.swf` và `d04.swf` trong cache của launcher. `art/battle-art.js` dựng hai file này từ dáng đứng và dáng chạy trên bản đồ của chính người đó. Có file gốc thì server tự dùng file gốc.
- Buff tự tạo (`custom-buffs.js`) lưu trong bảng `world_state`. Mỗi buff là một bùa kèm một món đồ cùng mã, bắt đầu từ 880001. Client lấy tên và mô tả trong `CompressXML.swf` nên `dictionary.js` ghép thêm hai dòng cho mỗi buff; client nào tải bảng trước khi buff ra đời thì `game-master.js` cho game tải lại trước khi trao. Client tách file đó thành từng bảng bằng dấu `@`, nên chữ nào ghép vào cũng phải qua hàm `escape`. Hàng bán thêm ở Cửa hàng nằm trong cài đặt `shop` của `settings/events.js`, trang tạo buff cũng ghi vào đó. Buff đã xóa chỉ bị ẩn, để chỗ nào còn nhắc tới nó vẫn đọc được.
- Danh hiệu và huy chương (`insignia.js`): cột `特效编号` của bùa là mã hình trong `effects/buff`, 30001-40000 là huy chương, còn lại là danh hiệu. Gói `BUFF_LIST` mang mã đó ở `m`, đang hiện ở `isshow`; buff tự tạo có `look` thì tự hiện khi người chơi chưa chọn gì. Phải gửi lại sau `SELF_OBJECT` vì client chỉ gắn hình khi nhân vật đã đứng trên bản đồ. Huy chương thiếu hình thì `art/insignia-art.js` dựng đồng xu từ icon của bùa. `art/effect-gallery.js` liệt kê hiệu ứng cho trang quản lý và ghép ảnh trong file thành SVG động; hiệu ứng vẽ bằng nét thì không có ảnh xem trước.
- Bùa ghi giá trị từ 1 trở xuống là phần trăm, trên 1 là cộng thẳng; client cũng hiện theo đúng cách đó.
- Chakra trong trận không có mức tối đa. Thanh chakra của client đầy ở 100, từ đó trở lên chỉ con số trong bình đổi.
- Linh thú thiếu hình thì mượn của con cùng số đuôi (`TWINS` trong `data/art.js`), hoặc dựng `01.swf`, `02.swf` từ dáng đứng `d04.swf` (`buildMapArt`). Manda và Nhị Vĩ không có hình thân nào nên không hiện trong trận, bot cũng không dùng; người chơi mang thì vẫn được cộng chỉ số.
- Sức linh thú của bot tính ở `#pets` trong `arena-bots.js`: xếp mọi loài, sao, cấp theo lực chiến, rồi lấy mức tương ứng với cấp của bot.
- Điều kiện chiêu mộ nằm trong bảng mà client tự kiểm tra, nên không giảm được từ server. Muốn nhanh hay chậm hơn thì chỉnh phần thưởng: `monsterReward` trong `formulas.js`, `SUPPLIES` trong `loot.js`.
- File game có lỗi vốn sẵn thì `middlewares/fixed-files.js` gửi bản đã sửa, file trong `game-files/` giữ nguyên. Hiện có một: ô cấp độ của người khác trong `mainui.swf` dùng phông nhúng chỉ có số 1 và 9.
- Client chỉ có những hình mà launcher từng tải. `data/art.js` lo hoạt ảnh trận, `middlewares/missing-art.js` lo icon kỹ năng, icon vật phẩm và chân dung.
- Client chỉ đọc được gói tối đa 32.767 byte.
- Muốn đổi cấu trúc bảng thì thêm một phần tử vào cuối `MIGRATIONS` trong `config/db.js`, không sửa phần tử cũ.
- Client riêng phải ở Electron 11: từ bản 12 không còn Flash. Đừng mở trang nào ngoài server của mình trong đó, trình duyệt bên trong đã cũ. Trang quản lý cần trình duyệt mới nên menu mở nó bằng trình duyệt của máy.
- Client và server kèm theo nói chuyện qua stdin, stdout, xem `scripts/embedded.js`. Đóng stdin là server lưu rồi tự tắt, nên client có bị tắt ngang thì server cũng không chạy mồ côi.
- Thêm một sự kiện sửa được ở trang quản lý: đặt số mặc định trong `data/`, khai báo các ô ở `settings/events.js`, rồi trong sự kiện đọc bằng `game.settings.get(khóa)`. Trang quản lý tự vẽ theo khai báo đó.

## Kiểm thử

Bộ test dùng database tạm và tự xóa khi xong, không đụng tới `data/`.

```bash
npm test
```
