# naruto-offline-server

Server chơi một mình, chạy trên máy cá nhân, cho launcher Naruto Infinity: Node.js, Express 5, SQLite, kiến trúc MVC.

**Chơi được:** đăng ký, chọn giới tính và hệ phái, vào Làng Lá, đi hết cốt truyện 18 chương với 223 ải và phân cảnh gốc, 11 phó bản tinh anh, chiêu mộ và thăng cấp đồng đội, xếp đội hình 3 người, nâng kỹ năng và cấm thuật, mặc và cường hóa trang bị, khảm ngọc, mua bán ở cửa hàng, nguyên bảo và VIP, tinh lực, 7 chiến dịch, boss Hoang mạc và Akatsuki, phó bản ẩn 8 chương, Đại hải trình (hộ tống tìm kho báu), 96 thành tựu, đấu trường 500 bot, sự kiện hằng tuần, ngày lễ và hai quỹ, tháp 100 tầng, thiên phú theo đồng hành, huyết kế giới hạn, bát môn, biến hình, linh thú, nông trại, ràng buộc, kết ấn, bồi dưỡng, rút thẻ, việc và quà hằng ngày, đánh bằng đòn thường, kỹ năng hoặc auto, lên cấp, thoát ra vào lại vẫn còn.
**Chưa có, vì launcher chưa từng tải file giao diện của chúng:** bang chiến trên bản đồ (nút của nó chỉ mở bảng lực chiến các bang), đấu bang liên server, bùa nhẫn giả, truyền thừa, càn quét đấu trường, xác minh điện thoại, nhật ký trong Bảng hoa, World Cup. Nút *Nhật Ký* trong Bảng hoa làm client hiện thanh tải đứng ở 0% cho tới khi tải lại game, nên đừng bấm.

## Chơi trên Windows

1. Cài [Node.js](https://nodejs.org) bản 22.13 trở lên. Không cần cài database: SQLite có sẵn trong Node.
2. Bấm đúp **`play.bat`**.

Lần đầu, cửa sổ lệnh sẽ hướng dẫn từng bước:

- **Launcher:** kéo file `NarutoInfinityClient.exe` thả vào cửa sổ (tự tìm nếu launcher nằm cạnh thư mục này). Đường dẫn được nhớ trong `launcher-path.txt`, xóa file đó để chọn lại.
- **File game:** cần **cả hai nguồn**. Phần lấy từ cache của launcher là tự động. Phần còn lại, gồm bản đồ làng và màn hình tạo nhân vật, thì bạn kéo thư mục `cdn_rus` (trong `swf_cache`) thả vào.
- **File hosts:** nếu Windows chưa trỏ `www.narutoinfinity.online` về máy này, nó sẽ xin quyền quản trị để thêm.

Từ lần sau chỉ cần bấm đúp. Giữ cửa sổ lệnh mở khi chơi, nó tự đóng khi bạn thoát launcher.

Mật khẩu ở đây nên khác mật khẩu ở server thật. Muốn chơi lại server thật thì mở `C:\Windows\System32\drivers\etc\hosts` bằng Notepad quyền quản trị, xóa dòng `127.0.0.1 www.narutoinfinity.online`, rồi mở launcher như bình thường.

Cache chỉ có những gì bạn từng mở trong game. Nhân vật, bản đồ hay kỹ năng chưa từng xem sẽ thiếu hình. Quái không có hình ở đâu cả thì hiện thành quả trứng, chạm vào vẫn đánh được.
Không đưa file game lên GitHub: chúng có bản quyền, và cache có thể chứa thông tin đăng nhập.

### Chạy từng bước bằng tay

```bash
npm install
copy .env.example .env
npm run import-cache -- "C:\đường\dẫn\launcher\cache\global_cache\Cache"
npm start
```

Trước đó, chép thư mục `cdn_rus` (bên trong có `Game`, `Resource`, `version`) vào `game-files/`. Khi đủ file, cửa sổ lệnh hiện `Game chạy ở cổng 9010`.

## Trang quản lý

Bấm đúp **`admin.bat`**: trình duyệt mở trang quản lý, đã đăng nhập sẵn bằng tài khoản `admin`. Server chưa chạy thì file này mở luôn; đang chơi thì cứ để nguyên. Lần đầu, nó cấp quyền quản lý cho tài khoản `admin`, hoặc tạo tài khoản đó rồi hiện mật khẩu nếu chưa có. Cách khác: mở `http://localhost/admin` rồi đăng nhập.

- **Nhân vật:** sửa cấp, bạc, nguyên bảo, phiếu, bí kỹ, uy danh, số thẻ, tinh lực, kinh nghiệm VIP, tên, giới tính và hệ phái. Tài khoản chưa có nhân vật thì tạo luôn ở đây.
- **Vật phẩm:** tìm theo tên hoặc mã, không cần gõ dấu; lọc theo loại, vị trí, màu. Bấm vào món để chọn số lượng, cường hóa và phẩm chất rồi thêm vào túi. Bấm món đang có để sửa hoặc xóa.
- **Nhẫn giả:** bấm vào chân dung để thêm, không cần thẻ hay cấp; chọn hạng rồi chọn bậc, từ thấp nhất tới SSS+50; xếp đội hình. Muốn thử hết thiên phú thì thêm đủ nhẫn giả, rồi bấm *Bậc tối đa cho tất cả* và *Huyết kế tối đa cho tất cả*.
- **Kỹ năng, Cốt truyện:** đặt cấp kỹ năng và cấm thuật, chuyển tới một nhiệm vụ bất kỳ, đánh dấu phó bản tinh anh đã qua.
- **Tài khoản:** tạo, khóa, đổi mật khẩu, đổi quyền, cho thoát game, xóa.
- **Sự kiện** (nút ở góc trên bên trái): mười tám sự kiện, mỗi sự kiện một thẻ. Sửa được quà từng mốc, từng hạng, từng ô quay; giá, tỉ lệ, số lượt, cấp mở; thêm bớt mốc và hàng trong hai cửa hàng đổi điểm, đổi cống hiến; chọn ba nhẫn giả của Trại chiêu mộ. Quà gồm cả vật phẩm lẫn tiền và kinh nghiệm. Lưu xong là có hiệu lực ngay, *Về mặc định* đưa một sự kiện về số ban đầu.

Số ô quà tối đa ở mỗi chỗ là số ô mà bảng trong game vẽ được. Vài con số nằm trong hình hoặc trong mã của client nên game vẫn ghi số cũ, trang quản lý có ghi chú ngay ở ô đó. Số ban đầu nằm trong `src/game/data`, phần đã chỉnh lưu trong database, các ô và giới hạn khai báo ở `src/game/settings/events.js`.

Người đang chơi thấy thay đổi ngay trong game. Riêng tên, hình dạng, cốt truyện và phó bản thì game báo ngắt kết nối, bấm nút trong thông báo để vào lại.

Danh mục mặc định chỉ hiện những món có tác dụng trong bản offline. Món thuộc phần chưa làm (vật phẩm đổi quà lễ hội, biểu tượng chỉ để hiện...) vẫn thêm được nếu đánh dấu *Hiện cả món chưa có tác dụng*. Món nào launcher chưa từng tải hình thì trang này hiện hình của món cùng họ, hoặc chân dung người ghi trên thẻ.

## Cốt truyện và các chương

- **Nhiệm vụ:** NPC có mũi tên xanh trên đầu là đang có nhiệm vụ cho bạn. Bấm dòng chữ vàng trong bảng *Mission trace* để tự đi tới nơi.
- **Vào ải:** nhiệm vụ đánh ải mở bản đồ thế giới, tự chạy tới chương và chỉ vào ải cần đánh. Bấm vào ải rồi bấm *Thử thách phụ bản*. Quả địa cầu ở góc trên bên phải cũng mở bản đồ này.
- **Trong ải:** xem phân cảnh (có nút *Skip plot*), hạ hết quái, rồi bấm vào **rương** để xem thưởng và quay về bảng chương. Rời ải giữa chừng hoặc thua trong phân cảnh thì phải đánh lại từ đầu.
- **Ải mở lần lượt.** Ải cuối mỗi chương là Thủ Lĩnh, khó hơn hẳn: hãy cường hóa trang bị và nâng kỹ năng trước.
- **Sao:** ít hiệp và mất ít máu thì được nhiều sao, tối đa 5. Gom sao để nhận thưởng ở bảng xếp hạng, góc trên bên trái bản đồ thế giới. Qua trọn chương thì nhận thêm một phần thưởng ở đó.
- **Càn quét:** từ cấp 19, ải đã qua có nút càn quét để lấy thưởng mà không cần đánh lại.
- **Đồ rơi:** bảng chương liệt kê những món rơi ở đó. Lần đầu qua ải chắc chắn có món riêng của ải.
- **Thử trận** (nói chuyện với Gai ở Làng Lá): đánh một bao cát hình Shukaku có 250 triệu máu. Nó chỉ đánh thường và rất nhẹ, để bạn thoải mái xem chiêu, buff và đồ đỏ. Không tốn thể lực, không có thưởng, bỏ qua cũng miễn phí. Xong trận thì báo tổng sát thương và trung bình mỗi hiệp. Máu và độ nặng tay chỉnh ở đầu `src/game/battle-test.js`.
- **Bãi luyện tập** (nói chuyện với Kakashi) là chỗ kiếm thêm thẻ, cuộn thăng cấp và nguyên liệu.
- Nhiệm vụ phụ, và nhiệm vụ đã xong từ lần chơi trước, nhận thưởng bằng cách bấm dòng chữ xanh.

**Giống bản gốc tới đâu:** thứ tự cốt truyện, 185 phân cảnh kèm lời thoại (bỏ 7 cảnh trùng nội dung hoặc nói về biến hình), tên và thứ tự ải, quái và cấp của từng ải, món rơi ở mỗi ải đều lấy từ file game của bạn. Những thứ chỉ có trên server gốc thì bản offline viết lại: tên và mô tả nhiệm vụ, lời NPC trước phân cảnh, mức thưởng, sức mạnh của quái, và lời dẫn của ba chương cuối (file game không có phân cảnh nào cho ba chương này).

Nhiệm vụ nằm trong `src/game/data/quests.js`, chương và ải trong `chapters.js`, NPC và các khu vực khác trong `world.js`.

## Phó bản tinh anh

11 phó bản, 84 cửa, từ Kabuto (cấp 25) tới Hủy Diệt Làng Lá IV (cấp 100). Bấm biểu tượng phó bản ở góc trên bên phải; từ cấp 45 nó nằm trong bảng *Hoạt động*.

- **Đánh:** bấm *Khiêu Chiến*, vòng quay chọn đối thủ cho cửa đó, một tới ba người đánh lần lượt. Cửa cuối là Thủ Lĩnh cùng hai người nữa. Thua thì đánh lại cửa đó, không mất gì.
- **Nhận thưởng:** qua cửa nào phải bấm *Nhận* rồi mới đánh tiếp được. Qua hết thì nhận thêm phần thưởng vượt ải. Phải xong phó bản trước trong ngày mới vào được phó bản sau.
- **Thưởng gấp ba:** qua trọn lần đầu khi chưa quá cấp quy định thì phần thưởng vượt ải nhân ba, trong bảng có biểu tượng *X3*. Hạn cấp giống bản gốc: 40, 40, 50, 60, 70, 80, 82, 87, 92, 97, 102.
- **Đồng đội mới:** qua trọn bảy phó bản đầu thì lần lượt chiêu mộ được Kabuto, Konohamaru, Iruka, Haku, Zabuza, Temari, Kankuro. Bốn phó bản cuối rơi thẻ Orochimaru, đủ 50 thẻ thì chiêu mộ được.
- **Càn quét:** phó bản từng qua trọn thì lấy hết thưởng trong ngày bằng một lần bấm.
- **Mỗi ngày** các phó bản mở lại lúc 0 giờ theo đồng hồ máy. Muốn đi thêm thì bấm *Làm Mới*, số lần mỗi ngày tùy cấp VIP (dưới VIP 3 thì không có), giá 100, 200, 300 rồi 400 nguyên bảo.

Lấy từ file game của bạn: tên, số cửa, danh sách đối thủ, cấp mở, hạn thưởng gấp ba, người mở khóa chiêu mộ, tốc độ và các tỉ lệ (né, đỡ, chí mạng...) của từng cửa. Bản offline tự đặt: số đối thủ mỗi cửa, máu và công, mức thưởng, giới hạn 10 lần làm mới. Độ khó chỉnh ở `power` trong `src/game/data/elites.js`.

## Nhân vật và kỹ năng

- **Kỹ năng:** mỗi cấp có 7 điểm thuộc tính, mở đủ rồi bấm vòng tròn giữa để lên cấp. Trả bằng *bí kỹ*. Nâng kỹ năng số N là nâng cho mọi đồng đội. Kỹ năng 3 mở ở cấp 5, kỹ năng 4 ở cấp 10.
- **Cấm thuật:** trang thứ hai của bảng Kỹ năng, mở từ cấp 15. Kích hoạt xong thì kéo vào ô ở trên để mang vào trận.
- **Chiêu mộ:** Đội hình → *Recruit partner*, 67 nhân vật: 59 người bảng gốc cho chiêu mộ thẳng, từ Ebisu tới Madara Lục Đạo, và 8 người mở khóa nhờ phó bản tinh anh. Điều kiện giữ nguyên: cấp, tiền, thẻ, và người cấp cao thì phải có sẵn đồng đội khác ở một bậc nào đó. Thẻ mua ở *Shop* hoặc nhận khi thắng chính người đó ở bãi luyện tập.
- **Thăng cấp nhẫn giả:** cũng trong bảng Chiêu mộ, cần *uy danh*, *số thẻ* và cuộn thăng cấp, đều có ở bãi luyện tập.
  - Khác bản gốc, **ai cũng nâng được tới SSS+50**: C → B → A → S → SS → SSS, mỗi hạng 50 bậc, bắt đầu từ hạng sẵn có của người đó (Ebisu từ C là 305 bậc, Itachi từ SS là 101 bậc). Lên SS cần thêm Tinh túy lục đạo, lên SSS cần Tinh túy vĩ thú.
  - Các bậc có sẵn trong game giữ nguyên giá và điều kiện. Sasuke, Naruto và Gaara vẫn đổi hình khi lên hạng S. Người khác giữ hình, kỹ năng và thiên phú cũ, chỉ mạnh lên.
  - Cấp nhân vật cần có ở bậc +50: C 30, B 50, A 65, S 85, SS 105, SSS 120. Chỉnh sức, giá và cấp ở đầu file `data/ladder.js`.
  - Mỗi lần vào game chỉ nạp sẵn những bậc sắp tới (vài chục tới vài trăm bậc mỗi người, càng đông đồng đội càng ít). Đi hết số đó thì game hiện thông báo và tải lại, bấm nút là chơi tiếp.
- **Thiên phú theo đồng hành:** mỗi nhẫn giả có ba hoặc bốn thiên phú, và gần như cái nào cũng đòi bạn phải *sở hữu* những đồng hành nhất định, ở bậc nhất định (bậc cao hơn vẫn tính, không cần cho họ ra trận). Nhiều cái còn đòi huyết kế của chính người đó đủ cấp. Rê chuột lên biểu tượng ở mục *Talent* trong bảng Chiêu mộ để xem còn thiếu ai: tên màu xanh là đã có. Vừa đủ điều kiện thì game báo ngay.
- **Huyết kế giới hạn** (*Bloodline*, cấp 70): trả kinh nghiệm và bí kỹ để lên cấp cho từng người, tối đa cấp 179. Mỗi cấp được một điểm: Sharingan ở giữa cộng máu, tám kỹ năng xung quanh hồi chakra, rút ngắn hồi chiêu, tăng khống chế... Bốn kỹ năng ghi "chỉ trong PvP" có tác dụng ở Đấu trường và khi cướp thuyền. Đặt lại điểm tốn 50 nguyên bảo.
- **Đội hình:** ba người ra trận lần lượt theo số vị trí, người trước gục thì người sau vào.

## Mở các bảng ở đâu

| Muốn mở | Bấm vào |
| --- | --- |
| Phó bản tinh anh, chiến dịch (dòng *Đồng hành*), phó bản ẩn (dòng *Phó bản*), tháp, Đại hải trình, Con đường Hokage (dòng *Hành trình nhẫn giả*), điểm danh | *Daily system*, biểu tượng đầu tiên ở hàng dưới, góc trên bên phải |
| Đấu trường, mèo chiêu tài, chiêu mộ, giờ boss | bốn biểu tượng tiếp theo cùng hàng: phi tiêu, mèo, Kakashi, đồng hồ |
| Hệ số nhân ngày lễ, quỹ trưởng thành, quỹ ngày lễ, gói VIP, quà online, quà bảy ngày | hàng trên, từ trái sang phải |
| Câu lạc bộ Nhẫn giả | ba nút *Recruit Ninja* ở cuối bảng Chiêu mộ |
| Kết ấn | *Skill* > *Get Secret Art* |
| Huyết kế giới hạn | biểu tượng mắt tím cuối hàng dưới cùng |
| Nông trại | *Social* > *Farm* |
| Ngọc, cường hóa, kỹ năng, linh thú, bát môn, ràng buộc | hàng dưới cùng; từ cấp 80 gom vào nút *Ability* |

**Icon trong trận:** hàng trên cùng là bùa đang dùng. Các hàng dưới là thiên phú đang bật, đồ đỏ, huyết kế, và buff hay debuff do kỹ năng gây ra. Rê chuột để xem tên, tác dụng và số hiệp; con số trên icon là số lần cộng dồn. Thiên phú chỉ cộng chỉ số và vài thanh kiếm (Kubikiribocho, Kabutowari, Kiba, Hiramekarei) không có icon vì bảng của game không có dòng nào cho chúng.

## Tiền, VIP và tinh lực

- **Nguyên bảo** chỉ có khi nạp: bấm *Top up* cạnh ảnh nhân vật, hoặc mở `http://localhost/nap`. Bản offline không thu tiền, chọn bao nhiêu được bấy nhiêu.
- **Phiếu** (*Lễ kim*) kiếm từ nhiệm vụ, sao và quà. Phiếu tiêu được mọi chỗ cần nguyên bảo và luôn bị trừ trước.
- **VIP:** nạp 1 nguyên bảo được 1 kinh nghiệm VIP, mỗi ngày đăng nhập được 5. Quyền lợi 12 cấp đọc từ bảng của game: thêm lượt, càn quét, tự động leo tháp... Mỗi cấp có một gói quà.
- **Tinh lực:** tối đa 200, cứ 30 phút hồi 5. Mỗi lượt đánh ải hoặc phó bản tinh anh tốn 5, càn quét cũng vậy. Hết thì mua thêm hoặc ăn mì ramen.
- **Mèo chiêu tài:** đổi nguyên bảo lấy bạc, mỗi ngày vài lượt theo VIP.
- **Xem nhanh kết quả trận** tốn 2 nguyên bảo, từ VIP 6 thì miễn phí.

## Chiến dịch, boss, đấu trường và tháp

- **Chiến dịch** (cấp 40 trở lên): 7 chiến dịch, mỗi cái ba độ khó. Cả đội dùng chung một ống máu trong ngày; nói chuyện với Kakashi để sang bản đồ kế tiếp. Qua xong được chấm điểm và lật thẻ: hàng đầu miễn phí, hàng hai cho VIP, hàng ba tốn nguyên bảo. VIP 4 được càn quét.
- **Boss** (cấp 30): bấm **biểu tượng đồng hồ** ở góc trên bên phải để xem giờ và vào. *Hoang mạc Lục Đạo* mở lúc 6, 9, 12 và 18 giờ, boss là Shukaku. *Akatsuki* mở lúc 2, 4, 7, 14, 17 và 19 giờ, mỗi lần một cặp khác nhau. Mỗi lần 30 phút, theo giờ máy. Ngoài giờ thì nhờ Ibiki ở Làng Lá triệu hồi, mỗi người mỗi loại một lần mỗi ngày, boss ra cho cả server. Đây là **boss thế giới**: mọi người đánh chung một con, chung lượng máu, có bảng xếp hạng sát thương. Sức boss tính theo nhân vật có lực chiến đội cao nhất server lúc mở lượt, kể cả người không ở trong game (không tính tài khoản bị khóa và bot đấu trường), và không có trần. Máu boss và máu đội giữ nguyên giữa các trận. Từng trận không có thưởng; **hạ được boss** thì ai góp sát thương cũng có thư thưởng (biểu tượng đỏ ở góc trên), vắng mặt thì thư nằm chờ, hết giờ mà boss còn sống thì không có. Mỗi boss Akatsuki cho 10 triệu kinh nghiệm; Hoang mạc cho sức mạnh biến hình theo hạng sát thương, từ 20.000 cho hạng nhất giảm dần tới 2.000 (`transformRanks` trong `data/boss.js`). Đánh quá 30 lượt thì boss nổi giận, đòn mạnh dần và khó né dần. Chỉnh sức boss ở `BOSS_GROWTH` và `BOSS_RAGE` trong `formulas.js`. Shukaku rơi tinh linh Vĩ thú; Akatsuki rơi thẻ biến hình của chính họ, Tsu và *Mặt nạ biến thân* (đổi thẻ biến hình).
- **Đại chiến Nhẫn giả** (cấp 60): bấm biểu tượng đồng hồ, chọn *Đại chiến Nhẫn giả* rồi *Go*. Chín làng, 56 mỏ. Lần đầu phải hạ nhẫn giả trấn giữ từng mỏ (máu của họ giữ nguyên giữa các trận), hạ hết một làng thì mở làng sau. Mỏ đã qua thì chiếm được: mỗi lần đánh tốn một lệnh tấn công, lệnh hồi đầy 20 lúc 11, 16 và 20 giờ. Mỗi mỏ giữ tối đa 4 giờ, mỗi giờ ra tài nguyên một lần: bạc, bí kỹ hoặc kinh nghiệm, luôn kèm tiền của sự kiện đang mở; mỏ cấp càng cao càng nhiều. Mỏ Thủ Lĩnh ra nhiều gấp đôi, có thêm cuộn nâng cấp và Ngọc bội, và nhân 5 lúc 11-13, 16-18 giờ, nhân 8 lúc 20-22 giờ. Ai giữ mỏ nào là chung cho cả server: bot thay nhau chiếm, và có thể tới cướp mỏ của bạn, nên nhớ cử thủ quân. Tài nguyên trong ngày được gửi vào thư thưởng lúc 0 giờ. Danh sách mỏ ở `data/ninja-war.js`, lượng tài nguyên ở `yieldOf` trong `war-map.js`.
- **Bảng xếp hạng** (nút *Ranking* cạnh bản đồ nhỏ): cấp, lực chiến, điểm Đấu trường, gồm mọi nhân vật trên server và 500 bot; trang bang hội gồm cả bang của người chơi lẫn bang của bot. Bấm vào tên để xem thông tin.
- **Hướng dẫn tân thủ:** nhân vật mới chỉ thấy vài nút cơ bản, các hệ thống mở dần đúng theo cấp ghi trong *Sổ tay Mộc Diệp* của game (6 Đội hình, 9 Cường hóa, 13 Nông trại, 20 Kỹ năng, 22 Đấu trường, 25 Tinh anh, 26 Biến hình...). Mỗi lần mở, client hiện màn giới thiệu, chỉ mũi tên vào nút và dẫn từng bước. Đã xem bước nào thì nhớ bước đó. Nhân vật có từ trước không phải xem lại. Lịch mở ở `guide.js`.
- **Các biểu tượng sự kiện trên màn hình chính** (tên, luật và cách tính là của client; mức quà và đối thủ là phần tự đặt, vì bảng gốc chỉ có trên server của nhà phát hành):
  - *Khai mở server*: mười hai cuộc đua trong bảy ngày đầu của mỗi nhân vật (nhân vật cũ tính từ lần đầu vào bản này), có mốc quà, có xếp hạng, thêm ba ngày để nhận.
  - *Nạp lần đầu, nạp mỗi ngày, nạp tích lũy tuần, quà tiêu phí*: tính theo nguyên bảo nạp ở trang /nap hoặc trang quản lý. Quà tiêu phí chỉ tính nguyên bảo, không tính phiếu.
  - *Bảng hoạt động đỉnh cao*: bảy bảng đua hằng tuần, chốt tối Chủ nhật, nhận quà thứ Hai trước 20 giờ.
  - *Tìm mỹ vị* (máy quay): bấm đúp vào *Lệnh Mỹ thực* trong túi để mở. Trúng thì được điểm, đoán đúng lớn nhỏ thì gấp đôi, điểm đổi quà ở nút Cửa hàng ngay trong bảng.
  - *Tsunade cá cược* (cấp 20): nhìn xúc xắc của mình rồi đoán hơn hay kém Tsunade. *Lục Đạo Bí Cảnh* (cấp 30): quay bằng *Ngọc trai đen* hoặc nguyên bảo. *Tri ân VIP*: mỗi tháng mỗi cấp VIP một gói, quà trao trong năm ngày.
  - *Mua chung* (cấp 30): đăng ký thứ Hai tới thứ Năm, mua từ thứ Sáu. *Trại chiêu mộ* (cấp 40): ba nhẫn giả của tuần đổi bằng *Cuộn S-Shinobi*. *Bảng hoa* (cấp 40): tặng hoa cho bạn bè, bot cũng tặng lại.
  - *Quà đăng nhập bảy ngày của dịp lễ* và *quà lưu trang game*.
- **Giải đấu liên server** (xem từ cấp 40, ghi danh từ cấp 50): ghi danh tới 20 giờ thứ Bảy, vòng loại năm phút một trận và thua ba trận thì bị loại, 32 người vào vòng chung kết từ 21 giờ. Trận của bạn được đánh tự động bằng đúng đội hình lúc hết giờ ghi danh. Đặt cược đúng được gấp đôi bằng phiếu.
- **Đại chiến Làng Lá** (cấp 30): 10:00, 13:00 và 21:00, mỗi lượt 30 phút. Gặp *Ibiki Morino* trong làng để vào, vì client không tự hiện nút của sự kiện này.
- **Bạn bè và chat:** nút *Social > Friend*. Kết bạn được với cả bot (gõ đúng tên trong bảng xếp hạng). Chat thế giới, chat bang, loa và tin riêng; người vắng mặt đọc tin sau.
- **Bang hội** (cấp 28): nút *Social > Faction*. Xin vào một trong hai mươi bang của bot, hoặc tự lập bang (1 triệu bạc) rồi duyệt đơn. Trong tổng đàn có điểm danh lúc 10, 15 và 20 giờ, yến tiệc, dấu ấn hiến tế, cửa hàng cống hiến, bảng danh dự, và *khu cấm địa* 27 bậc với đúng quái trong bảng của game.
- **Kinh nghiệm:** càng lên cao càng khó. Cấp 30 cần 2,3 triệu, cấp 60 cần 53 triệu (chừng 160 trận), cấp 100 cần 1,2 tỷ, cấp 119 cần 4,2 tỷ. Mức này đặt theo các món ăn kinh nghiệm của game (Đu đủ, Bánh gạo, Bánh quy, Thẻ, Ấn, Cuộn kinh nghiệm: 2 triệu tới 200 triệu mỗi món, có giới hạn mỗi ngày). Cốt truyện đưa bạn tới chừng cấp 90, phần còn lại phải kiếm từ boss, mỏ, chiến dịch, đấu trường... Chỉnh ở `expToNext` và `expUnit` trong `formulas.js`, phần của cốt truyện ở `pace.js`.
- **Đấu trường** (cấp 20): bảng 500 tài khoản bot, bấm biểu tượng đấu trường hoặc mục *Điểm Đấu trường* trong bảng đồng hồ. Bot mặc đồ, có bát môn, linh thú, biến hình như người chơi. Càng lên cao cấp và sức càng lớn; mười người đầu cấp 120, đã nâng tối đa mọi thứ và còn mạnh hơn mức đó. Thắng được điểm, thua mất điểm; máu đội giữ lại giữa các trận, mỗi phút hồi 1%. Danh hiệu cộng chỉ số cho cả đội, thưởng hạng chốt lúc 0 giờ. Vắng mặt lâu thì có bot tới thách đấu, xem trong chiến báo.
- **Phó bản ẩn** (cấp 31): biểu tượng *Daily system* > *Phó bản*. 8 chương truyện bên lề, tối đa 4 độ khó, tổng cộng 414 màn, quái dùng đúng chỉ số trong bảng của game. Màn mở lần lượt; từ chương 3 còn đòi cấp 50, 60... tới 100. Mỗi trận 5 thể lực, chấm tối đa 5 sao; đủ 5 sao thì càn quét được, đủ sao cả độ khó thì mở rương. Độ khó cao rơi lệnh thuyền xịn hơn, thêm thẻ ấn chú, Tsu và Tinh túy vĩ thú. Lần đầu qua màn được hết các món. Từ chương 6 trở đi cần đồ tốt mới qua nổi.
- **Đại hải trình** (cấp 41): *Daily system* > *Đại hải trình*. Chọn tuyến và lệnh thuyền (mua ở Cửa hàng, trang Đạo cụ, hoặc nhặt trong Phó bản ẩn), thuyền đi 5 tới 13 phút rồi về với bạc và uy danh. Lệnh quý hơn một màu thì thưởng gấp đôi (Trắng 1, Xanh lá 2, Xanh dương 4, Tím 8, Vàng 16), nhân thêm theo kho báu nhặt dọc đường và cấp nhân vật. **Sự kiện tầm bảo nhân 8** vào mọi dịp lễ và cả ngày thứ Bảy, Chủ nhật: một Lệnh Vàng ở cấp 120 khi đó trung bình được 2 tỷ bạc và 200 triệu uy danh (cấp 100: 1,1 tỷ và 100 triệu; cấp 60: 140 triệu và 6,7 triệu). Uy danh giữ tối đa 2 tỷ. Chỉnh ở `data/escort.js`. Bot có thể chặn cướp, hai đội tự đánh, thua mất 20% hàng, tối đa hai lần; thoát game thì thuyền vẫn chạy. Bấm vào thuyền của bot để cướp lại, 8 lượt mỗi ngày.
- **Tháp Lãng Quên** (cấp 50): 100 tầng, quái và đồ rơi đúng bảng của game. Thua mất 20% máu tháp. Mỗi ngày đặt lại miễn phí một lần. VIP 3 được tự động leo những tầng từng qua.

## Tăng sức cho đội

- **Bát môn:** cứ 10 cấp từ cấp 30 mở một cổng cho mỗi người. Tu luyện bằng năng lượng từ lò *Luyện tinh thể*, lên hạng bằng mảnh lõi.
- **Biến hình:** luyện bằng sức mạnh biến hình (phó bản tinh anh, boss) để tăng chỉ số nhân vật chính và mở 69 hình. Biến hình đổi hình ở mọi nơi (bản đồ, bảng Nhân vật, Đội hình, trong trận) và cả chiêu lúc ra trận; bỏ chọn trong bảng nếu muốn giữ chiêu của mình. *Tiến hóa* thì dùng hình đó mãi mãi. Hình đã tiến hóa thì mạnh hơn và dùng vĩnh viễn. Nút cửa hàng ở góc bảng Biến hình đổi *Mặt nạ biến thân* lấy 42 loại thẻ (10 tới 250 mặt nạ); mặt nạ rơi từ boss Akatsuki, và bán ở trang Sự kiện.
- **Linh thú** (cấp 50): 28 loài, 1 tới 5 sao. Gom đủ tinh linh thì tự ghép thành khế ước, bấm đúp để triệu hồi. Cho ăn *Linh thú quả* để lên cấp, tối đa cấp 10; mỗi nhẫn giả mang một con. Tẩy luyện số sao tốn một khế ước cùng loài.
- **Nông trại:** trồng, tưới, bắt sâu, nhổ cỏ, thu hoạch để lấy bạc và Linh thú quả. Cây lớn cạnh ruộng tích kinh nghiệm, tối đa 24 giờ.
- **Ràng buộc** (*Bond Friends*, tiếng Nga là *Узы*): 32 nhóm. Sở hữu đủ người trong nhóm thì bấm *Kích hoạt*, rồi gắn cho một người để cộng chỉ số. Mỗi ràng buộc chỉ gắn cho một người; cái đang gắn có nút *Đang dùng*, bấm vào thì mở đúng người đó. Mỗi người ba ô, ô hai và ba mở bằng *Chứng nhận ràng buộc* hoặc 200 nguyên bảo. Xem và gỡ ở thẻ thứ ba của bảng *Thuộc tính* (nút dưới cùng bên phải trong bảng Nhân vật). Thiếu mất một người trong nhóm thì buff tắt, có lại thì bật tiếp.
- **Bồi dưỡng** (nút *Foster* ở bảng Nhân vật): tốn Ngọc xanh từ chiến dịch, hoặc nguyên bảo.
- **Kết ấn:** mỗi lượt ra ba ấn, trúng ấn đang cần thì nhận bí kỹ.
- **Câu lạc bộ Nhẫn giả:** chia bốn thẻ, bỏ bớt thẻ không muốn, úp xuống rồi chọn một. Có lượt miễn phí theo giờ.

## Việc và quà hằng ngày

Bấm biểu tượng *Hoạt động* ở góc trên bên phải: **Con đường Hokage** (làm việc, nhận sao, mở hộp), **điểm tiên phong** và **điểm danh** tháng. Cạnh đó là **quà online** và **quà bảy ngày đầu**. Mọi thứ tính theo ngày trên đồng hồ máy.

## Thành tựu

Mở từ cấp 10. Client đã bỏ bảng thành tựu, nên chúng hiện ở nhánh thứ ba của bảng *Nhiệm vụ* và ở cuối khung theo dõi, ghi là *[Sự kiện]*: các mục đã xong chờ nhận, cộng thêm mỗi nhóm một mục sắp xong nhất. Muốn xem đủ 96 mục và nhận hết một lượt thì gặp Iruka ở Làng Lá.

Danh sách, mốc và phần thưởng lấy từ bảng `chengjiu.xml` của game. Đã bỏ 17 mục cần người chơi khác hoặc hệ thống không còn trong client. Kinh nghiệm mỗi mục tối đa bằng nửa cấp, vì mức gốc bằng nhiều cấp ở bản này. Số lần được đếm từ lúc cập nhật; cấp, đồng đội, ngọc, cổng... thì tính theo những gì đang có.

## Sự kiện hằng tuần

Trang *Sự kiện* của Cửa hàng, giống bản gốc: 24 sự kiện nối nhau, mỗi tuần một cái, 0 giờ thứ Hai (giờ máy) tự chuyển. Hàng, giá và số lượng mỗi món đọc từ bảng `npcsell` của game; bản gốc đổi mỗi nửa tháng. VIP 4, 6, 9 có thêm một trang riêng.

- **Tiền sự kiện** mỗi kỳ một loại (Chuông năm mới, Xu Trâu, Táo...). Nhặt ở ải, càn quét, phó bản tinh anh và phó bản ẩn, tháp, chiến dịch, boss, đấu trường, Đại hải trình, quà online, quà đăng nhập mỗi ngày và mốc điểm hoạt động. Boss cho nhiều hơn hẳn: 200 khi hạ boss thế giới, thêm 20 cho boss cuối của ải và phó bản. Mua bằng nguyên bảo cũng được, và nạp nguyên bảo thì được tặng thêm.
- Hết sự kiện thì tiền cũ đổi sang tiền mới 1 ăn 1, ở món đầu tiên của trang. Chỉ đổi được tiền của kỳ liền trước.
- *Ngọc bội ba tầng* (chiến dịch, boss, phó bản tinh anh) đổi Quà Cầu; 15.000 *Coupon* bấm đúp đổi được huy hiệu VIP của sự kiện, mỗi kỳ một lần.
- Số tiền rơi ở từng nơi là ước lượng, chỉnh trong `data/festival.js`. Không bán hoa (chỉ để tặng bạn) và hai mã kinh nghiệm VIP giá gần như cho không.
- Icon của 15 loại tiền và các hộp quà lễ không có trong file game nên dùng hình tự vẽ.

## Ngày lễ và các quỹ

- **Ngày lễ:** Tết Dương lịch, Tết Nguyên Đán, Tình nhân, 8/3, 30/4 và 1/5, Đoan Ngọ, Quốc khánh, Trung thu, sinh nhật Naruto (10/10), Halloween, Giáng sinh. Ngày âm lịch tự tính theo giờ Việt Nam. Trong dịp lễ:
  - mỗi ngày đăng nhập được một hộp quà lễ của game (Quà Tết, Bánh Trung thu, Thuyền Rồng, Cây Giáng sinh...);
  - kết ấn, chiêu tài, đấu trường và đánh boss được nhân thưởng, hệ số lấy từ bảng `duobeijiangli` của game, riêng Đại hải trình nhân 8, bấm biểu tượng *phần thưởng* ở hàng trên để xem;
  - hạ boss Hoang mạc hay Akatsuki rơi thêm một hộp quà lễ.
- **Quỹ trưởng thành** (cấp 10, biểu tượng *LV*): mua một trong hai gói bằng nguyên bảo, lên tới từng mốc cấp thì nhận lại phiếu, tổng cộng gấp ba hoặc bốn lần giá. Mỗi nhân vật mua một lần; mốc đã qua thì nhận được ngay.
- **Quỹ ngày lễ:** chỉ bán trong dịp lễ, nhận lại phiếu theo số ngày đăng nhập kể từ hôm mua, hết lễ vẫn nhận tiếp. Lễ sau mua lại được.
- Lịch lễ và quà ở `data/holidays.js`, giá và mốc của quỹ ở `data/funds.js` (ước lượng).

## Trang bị, cửa hàng và vật phẩm

- **Mặc đồ:** mở *Role* và *Bag* rồi bấm đúp vào món đồ. Chọn đồng đội ở cột phải bảng Nhân vật để mặc cho người đó. Mặc đủ số món cùng bộ thì có thêm máu, chakra và tấn công.
- **Đồ đỏ** có luật riêng từng món, theo mô tả của game:

  | Món | Tác dụng |
  | --- | --- |
  | Kubikiribocho | mỗi nhịp đánh 25% hồi 20% sát thương (tối đa 100.000); mỗi hiệp hồi 5% máu hiện tại (tối đa 40.000) |
  | Samehada | mỗi hiệp hồi 10 chakra, 25% hút 10% chakra đối thủ (tối đa 75) |
  | Nuibari | 35% bỏ qua mọi phòng thủ, trừ chống đỡ và né tránh |
  | Kabutowari | bỏ qua kỹ năng bị động chặn đòn và buff giảm sát thương |
  | Shibuki | chậm hơn đối thủ thì né đòn mở màn; 5% sống sót với 1 máu |
  | Kiba | 15% đánh thêm một lần |
  | Hiramekarei | mỗi nhịp của kỹ năng 40% tăng 25% công tuyệt kỹ |
  | Thất Tinh Kiếm | tỉ lệ khống chế +15% |
  | Quạt Ba Tiêu | mọi đòn tấn công +15% |
  | Hồ Lô Son | hút 10% sát thương (tối đa 10.000 mỗi nhịp) |
  | Sợi Chỉ Vàng | mỗi hiệp 25% xóa một trạng thái xấu; đánh kỹ năng thì lượt sau đối thủ mất 5% máu |
  | Bình Hổ Phách | phản 20% sát thương, 25% đốt người đánh tới 10% máu (tỉ lệ đốt là ước lượng) |
  | Manda, Cóc, Katsuyu | độc 2% máu khi đánh kỹ năng; sát thương kỹ năng +15%; sát thương bạo kích +15% |
  | Lưỡi Kiếm Kage, Kusanagi, Kiếm Lửa, Kiếm Hoàng Gia | hút 25% (tối đa 25.000); 10% hồi 20% máu; +30 chakra khi đánh thường; hút 5% |

  Mặc đủ bộ thì cộng thêm máu, chakra và công như các bộ khác.
- **Cường hóa** (*Enhance*): tốn bạc, luôn thành công, tối đa bằng cấp nhân vật. Nút bên phải cường hóa một mạch tới khi hết bạc hoặc chạm trần.
- **Tẩy luyện:** trang thứ hai của bảng Cường hóa, mở từ cấp 40. Quay lại phẩm chất C đến SSS, xem kết quả rồi mới chọn giữ hay bỏ.
- **Ngọc** (*Gem*): khảm vào trang bị, tháo ra không mất. Ba viên cùng loại ghép thành một viên cấp cao hơn.
- **Cửa hàng** (*Shop*): trang bị thường mua bằng bạc, hàng hiếm bằng uy danh, ngọc và rương bằng nguyên bảo hoặc phiếu, thẻ ninja bằng số thẻ. Đồ vừa bán nằm ở trang *Chuộc lại* cho tới khi thoát game.
- **Rèn:** mua công thức ở trang *Công thức*, bấm đúp để mở bảng rèn. Cần món gốc và nguyên liệu; trả thêm nguyên bảo thì giữ được cấp cường hóa và phẩm chất.
- **Bùa tăng sức:** bấm đúp để dùng, có tác dụng với cả đội trong thời gian ghi trên bùa, thoát game vẫn tính giờ.
- **Bãi luyện tập và các ải** rơi trang bị, rương, ngọc; từ cấp 60 có thêm mảnh trang bị, gom đủ thì tự ghép. Tsu (cấp 50), Thiên địa ngọc bài (60), Tinh túy lục đạo (65) và Tinh túy vĩ thú (85) trận nào cũng có.
- **Gói Ninja** có sẵn trong túi: mỗi mốc cấp mở được một gói.
- **Vật phẩm đặc biệt:** mì ramen, thẻ ngẫu nhiên, thẻ thuê nhẫn giả một ngày, hộp may mắn, gói biến hình... khai báo trong `usables.js`. Trong 2.188 mã vật phẩm của game có 1.702 mã dùng được. Phần còn lại chủ yếu là biểu tượng để hiện phần thưởng, và vật phẩm đổi quà của những sự kiện mà luật chỉ có trên server gốc.
- Túi 108 ô, kho 162 ô. Túi đầy thì đồ mới vào kho.

Kỹ năng, buff, trang bị, ngọc, điều kiện chiêu mộ đọc thẳng từ bảng dữ liệu của game. Bảng đó không có công thức sát thương, giá nâng kỹ năng, giá cường hóa và tỉ lệ rơi đồ, nên các số này do bản offline tự đặt: sửa trong `formulas.js`, `pace.js` (thưởng cốt truyện), `skill-book.js`, `equipment.js`, `shop.js` và `loot.js`.

## Gói tin chưa hỗ trợ

Khi bạn bấm vào tính năng chưa có, server ghi mã gói tin (hoặc yêu cầu web) vào `captures/<ngày>.jsonl`. Đó là danh sách việc cần viết tiếp.
Mật khẩu và token được ẩn, nhưng dữ liệu nhị phân và chữ thường trong yêu cầu web thì **không ẩn được**: xem lại trước khi gửi cho người khác.

## Cấu trúc

```
src/
  config/       đọc .env, mở database và cập nhật cấu trúc bảng (db.js)
  models/       câu lệnh SQL cho tài khoản, phiên đăng nhập, nhân vật, đội, nhiệm vụ
  views/        trang EJS: đăng nhập, đăng ký, chơi, quản lý, lỗi
  public/       CSS và JavaScript phía trình duyệt; admin/ là trang quản lý, mỗi mục một file trong admin/tabs
  controllers/  nhận yêu cầu, gọi service, trả kết quả
  services/     nghiệp vụ
  routes/       địa chỉ → middleware → controller
  middlewares/  auth, bảo mật, giới hạn tốc độ, hình thay thế, ghi yêu cầu lạ, xử lý lỗi
  game/         server game qua socket TCP
    codec.js            đóng gói và tách gói tin
    commands.js         mã gói tin
    messages.js         nội dung các gói gửi cho client (thêm team-messages.js, item-messages.js)
    player-session.js   xử lý từng gói của người chơi, bản đồ, trận đấu
    story.js            hội thoại NPC, nhiệm vụ, phân cảnh, diễn biến trong ải
    campaign.js         các chương: ải nào đã mở, sao, rương, thưởng sao, càn quét
    elite.js            phó bản tinh anh: vòng quay, thưởng, càn quét, làm mới mỗi ngày (gói tin ở elite-messages.js)
    wallet.js, vip.js   nguyên bảo, phiếu, VIP, tinh lực, mèo chiêu tài
    features.js         nơi các hệ thống nhỏ cất trạng thái, và đếm lượt trong ngày
    expedition.js       chiến dịch; world-boss.js là boss thế giới chung của cả server, boss.js là phần của từng người đánh; tower.js là tháp lãng quên
    arena.js            đấu trường; arena-bots.js dựng 500 bot, danh sách tên và mốc thưởng ở data/arena.js
    raid.js             phó bản ẩn; phần thưởng ở data/raids.js
    escort.js           Đại hải trình; tuyến, đảo và mức thưởng ở data/escort.js
    achievements.js     thành tựu; danh sách ở data/achievements.js
    festival.js         sự kiện hằng tuần; nơi rơi tiền và mốc thời gian ở data/festival.js
    battle-test.js      thử trận với Gai
    talents.js          thiên phú nào đang bật, theo đồng hành sở hữu; kekkei.js là huyết kế giới hạn
    holiday.js          ngày lễ (data/holidays.js), âm lịch ở lunar.js; funds.js là hai quỹ (data/funds.js)
    gates.js            bát môn và luyện tinh thể; transform.js là biến hình; pets.js là linh thú; farm.js là nông trại
    bonds.js            ràng buộc; foster.js là bồi dưỡng; gestures.js là kết ấn; club.js là câu lạc bộ rút thẻ
    activity.js         điểm tiên phong, điểm danh; hokage-road.js là việc hằng ngày; login-gifts.js là quà đăng nhập và online
    usables.js          những vật phẩm bấm vào có tác dụng riêng
    pace.js             mức thưởng của cốt truyện và phó bản, tính theo cấp
    quest-log.js        tiến độ nhiệm vụ của một nhân vật
    team.js             đồng đội, đội hình, chiêu mộ
    inventory.js        túi, kho, đồ đang mặc, bán và chuộc lại
    equipment.js        chỉ số trang bị, bộ trang bị, phẩm chất, giá cường hóa
    workshop.js         cường hóa, tẩy luyện, ngọc, rèn
    shop.js             các trang hàng và giá
    skill-book.js       cấp kỹ năng, cấm thuật và chỉ số cộng thêm
    ninja-war.js        Đại chiến Nhẫn giả của từng người; war-map.js là bản đồ mỏ chung của cả server
    elite-ranking.js    bảng xếp hạng cả server; roster.js tính sức của mọi nhân vật, kể cả người không ở trong game
    game-master.js      sửa dữ liệu nhân vật từ trang quản lý, đang chơi hay không đều được
    offline-session.js  phiên tạm của nhân vật không ở trong game, để sửa dữ liệu hoặc tính sức mạnh
    catalog.js          danh mục cho trang quản lý: hình, nhóm, món nào có tác dụng
    recruitable.js      ai chiêu mộ được, ai làm đối thủ luyện tập
    boosts.js           bùa tăng sức có thời hạn
    gift-text.js        đọc nội dung hộp quà từ câu mô tả
    art/                dựng lại hình chiến đấu còn thiếu, tách chân dung từ SWF, chọn hình thay thế
    loadout.js, loot.js thanh kỹ năng trong trận; đồ rơi và hộp quà
    formulas.js         chỉ số, sát thương, kinh nghiệm (ước lượng, sửa ở đây)
    battle/             luật trận đấu: battle.js, combatant.js (một người), buffs.js, traits.js (thiên phú, đồ đỏ), badges.js (icon nội tại), encode.js
    data/               đọc bảng dữ liệu, bản đồ; chapters.js (chương, ải), elites.js (phó bản tinh anh), expeditions.js (chiến dịch), boss.js, quests.js (nhiệm vụ), world.js (làng, NPC)
  utils/        mật khẩu, kiểm tra dữ liệu, lớp lỗi
```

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
| GET, POST | `/admin/users?search=&page=&limit=` | admin |
| GET, PATCH, DELETE | `/admin/users/:id` với `{"disabled": true}` hoặc `{"role": "admin"}` | admin |
| PUT, POST | `/admin/users/:id/password`, `/kick` | admin |
| POST, PATCH, DELETE | `/admin/users/:id/character` | admin |
| PUT | `/admin/users/:id/identity`, `/skills`, `/formation`, `/quest`, `/elites` | admin |
| POST, PATCH, DELETE | `/admin/users/:id/items/:entry`, `/admin/users/:id/ninjas/:entry` | admin |

`GET /healthz` cho biết server và database có hoạt động không.

## Dữ liệu

Tài khoản và nhân vật nằm trong `data/game.db`, tự tạo khi chạy lần đầu.

- **Sao lưu:** tắt server rồi chép thư mục `data`.
- **Chơi lại từ đầu:** tắt server rồi xóa thư mục `data`.
- **Xem dữ liệu:** mở file bằng [DB Browser for SQLite](https://sqlitebrowser.org).
- Đổi chỗ lưu bằng `DB_FILE` trong `.env`.

## Quản lý tài khoản

```bash
npm run user -- set-role <tên> admin
npm run user -- reset-password <tên>
npm run user -- full-ninja <tên>
```

`full-ninja` cho nhân vật mọi nhẫn giả chiêu mộ được, không cần điều kiện, để thử nghiệm. Trên Windows, bấm đúp **`full-ninja.bat`** là làm việc này cho tài khoản `admin`.

## Lưu ý khi viết tiếp

- Launcher đọc chữ trên mọi trang nó tải: thấy `OK200` thì mở trang đăng nhập, thấy `FAIL` thì mở `/startpage.php`. Không trang HTML nào được chứa hai chuỗi này.
- Launcher dùng Chromium 79, nên JavaScript và CSS của trang phải chạy được trên bản đó (ví dụ chưa có `?.`).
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
- Bảng Đại hải trình giữ chung giờ đến cho mọi thuyền trên cùng tuyến, nên mỗi tuyến chỉ có một thuyền, và phải gửi lại tuyến trước mỗi lần gửi thuyền.
- Vài bảng (xếp hạng đấu trường, hai quỹ) chỉ nghe trả lời sau khi tải xong giao diện, nên lần mở đầu server gửi nhắc lại vài lần.
- Client chỉ có một hộp thông báo, cái sau đè cái trước: lúc vào game mọi `notify` được gom thành một.
- Mã nhiệm vụ và mã ải được lưu trong database, đừng đổi mã đã phát hành.
- Khi đổi bản đồ phải báo từng NPC và quái biến mất, client không tự dọn.
- Trận nào cũng phải gửi gói phần thưởng trước kết quả, kể cả khi thua, nếu không client kẹt ở màn hình K.O.
- Gói `OPENED_UIS` kèm danh sách hướng dẫn đã xem. Bỏ trống thì màn hướng dẫn của client khóa bảng vừa mở.
- Bảng phó bản tinh anh chỉ có bốn ô cho mỗi phần thưởng, tính cả tiền lẫn vật phẩm; nhiều hơn thì client lỗi, còn số món thay đổi giữa các phó bản thì ô thừa vẫn hiện hình cũ. Nút *Làm Mới* chỉ hiện khi gói quyền lợi VIP cho phép, nên server gửi gói đó dù không có VIP.
- Thêm một hệ thống nhỏ: viết một lớp nhận `session`, cất trạng thái bằng `session.features`, tạo nó trong `#startPlaying` của `player-session.js`, thêm mã bảng vào `OPENED_UIS`. Nếu nó cộng chỉ số thì thêm hàm `bonusOf(id)` vào `team.js` và tạo cả trong `game-master.js`, để trang quản lý tính đúng.
- Bảng nào không có mã trong `OPENED_UIS` thì client không mở, và không báo gì.
- Phần thưởng gửi bạc là chuỗi: gửi `"0"` thì client vẽ thêm một ô bạc trống.
- Client tự dời vật phẩm vào ô trống đầu tiên rồi gửi lại vị trí cả túi, nên `inventory.js` chọn ô theo đúng cách đó.
- Bản client này thiếu một dòng khai báo ở hai chỗ trong cửa hàng (hộp xác nhận mua, trang chuộc lại). Cách tránh nằm ở hàm `shop` trong `item-messages.js`.
- Hơn 70 loại quái không có `01.swf`: client lấy dáng đứng trong trận (`d04.swf`), mà file đó chỉ có hướng nhìn ngang. Cho đứng hướng khác thì client vẽ quả trứng, nên hướng phải lấy từ `ArtLibrary.facing`.
- Giá huyết kế lấy đúng bảng của game. Riêng bí kỹ đổi đơn vị vì bảng tính cho mức thu nhập ở server gốc: trong bảng Huyết kế, số bí kỹ đang có hiện gấp 100 lần so với thanh tiền (`ARCANA_UNIT` trong `kekkei.js`).
- Bot đấu trường và quái luôn bật mọi thiên phú, bot cũng gắn ràng buộc mà không cần đủ người.
- Trang Ràng buộc trong bảng Thuộc tính chỉ vẽ lại khi nhận gói đổi một người (`sendMember`), gói cả đội thì nó bỏ qua.
- Client không tự dọn icon buff khi đổi người, nên người gục phải được gỡ hết icon trước gói đổi người. Icon nội tại (`battle/badges.js`) gửi trong phần phản hồi đầu lượt.
- Client đọc tên, chỉ số và giá từng bậc nhẫn giả trong `CompressXML.swf`, và dò bảng này rất chậm khi nó dài ra, nên không thể thêm cả chín nghìn bậc. `dictionary.js` dựng cho mỗi tài khoản một bản riêng khi mở trang vào game, gửi qua địa chỉ `/cdn_rus/u-<mã tài khoản>/Resource/...`; mọi file khác ở địa chỉ đó vẫn lấy từ thư mục game chung. File gốc trên đĩa không bị sửa.
- Cache của launcher thiếu hơn 500 icon vật phẩm. Lớp `Icons` trong `catalog.js` tìm hình thay thế, dùng chung cho client và trang quản lý: hình thật của món cùng loại, chân dung thật của nhẫn giả hay linh thú, rồi tới hình vẽ sẵn trong `src/public/icons` (phông Noto Color Emoji, giấy phép OFL; riêng `9004.png` là Kabutowari tự vẽ). Tên nào dùng hình nào thì sửa ở `data/icon-kinds.js`.
- Mười bốn nhân vật (Konan, Killer Bee, Tobirama...) thiếu `fight.swf` và `d04.swf` trong cache của launcher. `art/battle-art.js` dựng hai file này từ dáng đứng và dáng chạy trên bản đồ của chính người đó. Có file gốc thì server tự dùng file gốc.
- Điều kiện chiêu mộ nằm trong bảng mà client tự kiểm tra, nên không giảm được từ server. Muốn nhanh hay chậm hơn thì chỉnh phần thưởng: `monsterReward` trong `formulas.js`, `SUPPLIES` trong `loot.js`.
- Client chỉ có những hình mà launcher từng tải. `data/art.js` lo hoạt ảnh trận, `middlewares/missing-art.js` lo icon kỹ năng, icon vật phẩm và chân dung.
- Client chỉ đọc được gói tối đa 32.767 byte.
- Muốn đổi cấu trúc bảng thì thêm một phần tử vào cuối `MIGRATIONS` trong `config/db.js`, không sửa phần tử cũ.

## Kiểm thử

Bộ test dùng database tạm và tự xóa khi xong, không đụng tới `data/`.

```bash
npm test
```
