# Hướng dẫn chơi

Các hệ thống trong game, mở ở đâu và khác bản gốc chỗ nào. Cách cài và chạy nằm ở [README](../README.md).

## Bắt đầu

- **Hướng dẫn tân thủ:** nhân vật mới chỉ thấy vài nút cơ bản, các hệ thống mở dần đúng theo cấp ghi trong *Sổ tay Mộc Diệp* của game (6 Đội hình, 9 Cường hóa, 13 Nông trại, 20 Kỹ năng, 22 Đấu trường, 25 Tinh anh, 26 Biến hình...). Mỗi lần mở, client hiện màn giới thiệu, chỉ mũi tên vào nút và dẫn từng bước. Đã xem bước nào thì nhớ bước đó. Nhân vật có từ trước không phải xem lại. Lịch mở ở `guide.js`.
- **Kinh nghiệm:** càng lên cao càng khó. Cấp 30 cần 2,3 triệu, cấp 60 cần 53 triệu (chừng 160 trận), cấp 100 cần 1,2 tỷ, cấp 119 cần 4,2 tỷ. Mức này đặt theo các món ăn kinh nghiệm của game (Đu đủ, Bánh gạo, Bánh quy, Thẻ, Ấn, Cuộn kinh nghiệm: 2 triệu tới 200 triệu mỗi món, có giới hạn mỗi ngày). Cốt truyện đưa bạn tới chừng cấp 90, phần còn lại phải kiếm từ boss, mỏ, chiến dịch, đấu trường... Chỉnh ở `expToNext` và `expUnit` trong `formulas.js`, phần của cốt truyện ở `pace.js`.

## Cốt truyện và các chương

- **Nhiệm vụ:** NPC có mũi tên xanh trên đầu là đang có nhiệm vụ cho bạn. Bấm dòng chữ vàng trong bảng *Mission trace* để tự đi tới nơi.
- **Vào ải:** nhiệm vụ đánh ải mở bản đồ thế giới, tự chạy tới chương và chỉ vào ải cần đánh. Bấm vào ải rồi bấm *Thử thách phụ bản*. Quả địa cầu ở góc trên bên phải cũng mở bản đồ này.
- **Trong ải:** xem phân cảnh (có nút *Skip plot*), hạ hết quái, rồi bấm vào **rương** để xem thưởng và quay về bảng chương. Rời ải giữa chừng hoặc thua trong phân cảnh thì phải đánh lại từ đầu.
- **Ải mở lần lượt.** Ải cuối mỗi chương là Thủ Lĩnh, khó hơn hẳn: hãy cường hóa trang bị và nâng kỹ năng trước.
- **Sao:** ít hiệp và mất ít máu thì được nhiều sao, tối đa 5. Gom sao để nhận thưởng ở bảng xếp hạng, góc trên bên trái bản đồ thế giới. Qua trọn chương thì nhận thêm một phần thưởng ở đó.
- **Càn quét:** từ cấp 19, ải đã qua có nút càn quét để lấy thưởng mà không cần đánh lại.
- **Đồ rơi:** bảng chương liệt kê những món rơi ở đó. Lần đầu qua ải chắc chắn có món riêng của ải.
- **Thử trận** (nói chuyện với Gai ở Làng Lá): đánh một bao cát hình Shukaku có 250 triệu máu. Nó chỉ đánh thường và rất nhẹ, để bạn thoải mái xem chiêu, buff và đồ đỏ. Không tốn thể lực, không có thưởng, bỏ qua cũng miễn phí. Xong trận thì báo nó mất bao nhiêu máu và trung bình mỗi hiệp. Đổi nhân vật, chỉ số hay thêm đối thủ khác thì vào trang quản lý, mục *Bao cát*; có từ hai con trở lên thì Gai hỏi muốn đánh con nào.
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
- **Cấm thuật:** trang thứ hai của bảng Kỹ năng, mở từ cấp 15. Kích hoạt xong thì kéo vào ô ở trên để mang vào trận. Hai ô đầu mở ở cấp 15 và 25; ô thứ ba bấm vào để mở, tốn một *Cuộn Phong ấn Kinjutsu* (Cửa hàng, 1500 nguyên bảo). Mở rồi thì mỗi cuộn dùng thêm đổi được 20.000 bí kỹ.
- **Chiêu mộ:** Đội hình → *Recruit partner*, 67 nhân vật: 59 người bảng gốc cho chiêu mộ thẳng, từ Ebisu tới Madara Lục Đạo, và 8 người mở khóa nhờ phó bản tinh anh. Điều kiện giữ nguyên: cấp, tiền, thẻ, và người cấp cao thì phải có sẵn đồng đội khác ở một bậc nào đó. Thẻ mua ở *Shop* hoặc nhận khi thắng chính người đó ở bãi luyện tập.
- **Thăng cấp nhẫn giả:** cũng trong bảng Chiêu mộ, cần *uy danh*, *số thẻ* và cuộn thăng cấp, đều có ở bãi luyện tập.
  - Khác bản gốc, **ai cũng nâng được tới SSS+50**: C → B → A → S → SS → SSS, mỗi hạng 50 bậc, bắt đầu từ hạng sẵn có của người đó (Ebisu từ C là 305 bậc, Itachi từ SS là 101 bậc). Lên SS cần thêm Tinh túy lục đạo, lên SSS cần Tinh túy vĩ thú.
  - Các bậc có sẵn trong game giữ nguyên giá và điều kiện. Sasuke, Naruto và Gaara vẫn đổi hình khi lên hạng S. Người khác giữ hình, kỹ năng và thiên phú cũ, chỉ mạnh lên.
  - Cấp nhân vật cần có ở bậc +50: C 30, B 50, A 65, S 85, SS 105, SSS 120. Chỉnh sức, giá và cấp ở đầu file `data/ladder.js`.
  - Mỗi lần vào game chỉ nạp sẵn những bậc sắp tới (vài chục tới vài trăm bậc mỗi người, càng đông đồng đội càng ít). Đi hết số đó thì game hiện thông báo và tải lại, bấm nút là chơi tiếp.
- **Cuộn thăng cấp** (B, A, S, SS, SSS): năm cuộn hạng dưới gộp thành một cuộn hạng trên. Bấm đúp vào cuộn trong túi để gộp một lần. Muốn gộp nhiều một lúc, hoặc tách một cuộn thành năm cuộn hạng dưới, thì gặp **Thợ rèn** cạnh quầy hàng bên trái Làng Lá, gần Sakura. Không tốn tiền.
- **Thiên phú theo đồng hành:** mỗi nhẫn giả có ba hoặc bốn thiên phú, và gần như cái nào cũng đòi bạn phải *sở hữu* những đồng hành nhất định, ở bậc nhất định (bậc cao hơn vẫn tính, không cần cho họ ra trận). Nhiều cái còn đòi huyết kế của chính người đó đủ cấp. Rê chuột lên biểu tượng ở mục *Talent* trong bảng Chiêu mộ để xem còn thiếu ai: tên màu xanh là đã có. Vừa đủ điều kiện thì game báo ngay. Thiên phú ghi "chỉ trong PvP" có tác dụng ở mọi trận với bot và người chơi khác (Đấu trường, đấu giao hữu, hộ tống, cướp mỏ, giải đấu), không có tác dụng ở ải và boss.
  - *Sức Mạnh Liên Kết Naruto* của Naruto Jinchuriki Cửu Vĩ (SSS) có thêm luật riêng: mỗi hiệp trôi qua, toàn bộ công của toàn đội +1%, cộng dồn không giới hạn, có tác dụng ở mọi trận. Hạ được đối thủ thì vẫn giữ; người đang đánh gục (kể cả khi hồi sinh lại) thì mất hết, người vào thay tính lại từ đầu. Con số trên icon công là phần trăm đang được cộng.
- **Dẻo dai** trừ thẳng vào tỉ lệ bạo kích của đối thủ: đối thủ 40% bạo kích, bạn 30% dẻo dai thì họ còn 10%.
- **Giảm sát thương nhận vào:** mỗi nguồn giảm phần còn lại sau nguồn trước. Hai nguồn 50% thì còn chịu 25%, và luôn chịu ít nhất 10%.
- **Huyết kế giới hạn** (*Bloodline*, cấp 70): trả kinh nghiệm và bí kỹ để lên cấp cho từng người, tối đa cấp 179. Mỗi cấp được một điểm: Sharingan ở giữa cộng máu, tám kỹ năng xung quanh hồi chakra, rút ngắn hồi chiêu, tăng khống chế... Bốn kỹ năng ghi "chỉ trong PvP" có tác dụng ở Đấu trường và khi cướp thuyền. Đặt lại điểm tốn 50 nguyên bảo.
- **Truyền thừa nhẫn giả** (cấp 50, nút *Partner inheritance* trong bảng Đội hình): chọn người truyền và người nhận, cả hai từ hạng B. Điểm bồi dưỡng chuyển sang người nhận, huyết kế của hai người đổi chỗ. Người truyền **về lại bậc đầu** và đóng hết bát môn, đổi lại được hoàn kinh nghiệm và mảnh bát môn, số thẻ và các cuộn đã dùng để thăng cấp; uy danh không hoàn. Loại thường giữ 80%, trả bằng bạc; loại hoàn mỹ giữ 100%, tốn 500 nguyên bảo, từ VIP 9.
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

**Danh hiệu và huy chương trên đầu nhân vật:** bấm nút bánh răng cạnh bản đồ nhỏ. *Name set* chọn danh hiệu (hàng chữ trên đầu), *Badge set* chọn huy chương (đồng xu cạnh tên), rồi bấm nút **bên phải** để lưu; nút bên trái trả mọi thứ về mặc định, tức là không hiện gì. Danh sách gồm những bùa đang dùng có hình, danh hiệu Đấu trường, và mọi buff tự tạo ở trang quản lý. Buff nào được gắn hiệu ứng thì tự hiện cho tới khi bạn chọn thứ khác hoặc tắt đi, không gắn thì làm huy chương. Người khác trong làng cũng thấy. Mười bốn danh hiệu chưa có hình trong cache nên không hiện trong danh sách, bù hình xong thì tự có.

**Icon trong trận:** hàng trên cùng là bùa đang dùng. Các hàng dưới là thiên phú đang bật, đồ đỏ, huyết kế, và buff hay debuff do kỹ năng gây ra. Rê chuột để xem tên, tác dụng và số hiệp; con số trên icon là số lần cộng dồn. Thiên phú chỉ cộng chỉ số và vài thanh kiếm (Kubikiribocho, Kabutowari, Kiba, Hiramekarei) không có icon vì bảng của game không có dòng nào cho chúng.

## Tiền, VIP và tinh lực

- **Nguyên bảo** chỉ có khi nạp: bấm *Top up* cạnh ảnh nhân vật, hoặc mở `http://localhost/nap`. Bản offline không thu tiền, chọn bao nhiêu được bấy nhiêu.
- **Phiếu** (*Lễ kim*) kiếm từ nhiệm vụ, sao và quà. Phiếu tiêu được mọi chỗ cần nguyên bảo và luôn bị trừ trước.
- **VIP:** nạp 1 nguyên bảo được 1 kinh nghiệm VIP, mỗi ngày đăng nhập được 5. Quyền lợi 12 cấp đọc từ bảng của game: thêm lượt, càn quét, tự động leo tháp... Mỗi cấp có một gói quà.
- **Tinh lực:** tối đa 200, cứ 30 phút hồi 5. Mỗi lượt đánh ải hoặc phó bản tinh anh tốn 5, càn quét cũng vậy. Hết thì mua thêm hoặc ăn mì ramen.
- **Mèo chiêu tài:** đổi nguyên bảo lấy bạc, mỗi ngày vài lượt theo VIP.
- **Xem nhanh kết quả trận** tốn 2 nguyên bảo, từ VIP 6 thì miễn phí.

## Chiến dịch, boss, đấu trường và tháp

**Rút phần trăm máu chỉ có tác dụng trong PvP** (đấu trường, giải đấu, hộ tống, Đại chiến Làng Lá, đấu giao hữu): chảy máu, bỏng, độc, chiêu trừ thẳng phần trăm máu hay giết ngay, cùng thiên phú và đồ đỏ loại này. Đánh ải, boss, phó bản, tháp, chiến dịch và mỏ của Đại chiến Nhẫn giả thì chúng không có tác dụng; sát thương, choáng, câm lặng và mọi thứ khác của chiêu vẫn như cũ. Quái và boss vẫn rút được máu của bạn. Ngoại lệ duy nhất là độc của **bộ Manda đỏ**: đánh ở đâu cũng có tác dụng. Riêng với boss thế giới, mỗi lần độc trừ tối đa 50 triệu máu.

- **Chiến dịch** (cấp 40 trở lên): 7 chiến dịch, mỗi cái ba độ khó. Cả đội dùng chung một ống máu trong ngày; nói chuyện với Kakashi để sang bản đồ kế tiếp. Qua xong được chấm điểm và lật thẻ: hàng đầu miễn phí, hàng hai cho VIP, hàng ba tốn nguyên bảo. VIP 4 được càn quét.
- **Boss** (cấp 30): bấm **biểu tượng đồng hồ** ở góc trên bên phải để xem giờ và vào. *Hoang mạc Lục Đạo* mở lúc 6, 9, 12 và 18 giờ, boss là Shukaku; quanh đó có 12 *quái Lục Đạo* hợp cấp của bạn (từ Konohamaru cấp 35 tới Madara Hiền Nhân cấp 120). Đi ngang qua chúng thì không sao, **bấm vào mới đánh**; hạ được thì có kinh nghiệm, bạc, 50 sức mạnh biến hình, có khi rơi tinh linh vĩ thú hoặc *Táo cưng* (gục trong hoang mạc thì bấm Hồi sinh là tự dùng, không tốn nguyên bảo), 45 giây sau quái ra lại. Máu đội giữ nguyên qua các trận, kể cả sang trận với boss. *Akatsuki* mở lúc 2, 4, 7, 14, 17 và 19 giờ, mỗi lần một cặp khác nhau. Mỗi lần 30 phút, theo giờ máy. Ngoài giờ thì nhờ Ibiki ở Làng Lá triệu hồi, mỗi người mỗi loại một lần mỗi ngày, boss ra cho cả server. Đây là **boss thế giới**: mọi người đánh chung một con, chung lượng máu, có bảng xếp hạng sát thương. Mỗi con có **10 tỷ máu**, client chỉ hiện được số tới 2,1 tỷ nên trong trận thanh máu ghi số chia mười và tên boss có chữ *(máu x10)*; số sát thương vẫn là số thật. Công, thủ và các tỉ lệ của boss tính theo nhân vật có lực chiến đội cao nhất server lúc mở lượt, kể cả người không ở trong game (không tính tài khoản bị khóa và bot đấu trường), và không có trần. Máu boss và máu đội giữ nguyên giữa các trận. Từng trận không có thưởng; **hạ được boss** thì ai góp sát thương cũng có thư thưởng (biểu tượng đỏ ở góc trên), vắng mặt thì thư nằm chờ, hết giờ mà boss còn sống thì không có. Mỗi boss Akatsuki cho 10 triệu kinh nghiệm; Hoang mạc cho sức mạnh biến hình theo hạng sát thương, từ 20.000 cho hạng nhất giảm dần tới 2.000 (`transformRanks` trong `data/boss.js`). Đánh quá 30 lượt thì boss nổi giận, đòn mạnh dần và khó né dần. Đội nâng hết mức và đủ mọi bùa mất chừng 50 trận mỗi con, hết mức mà không bùa thì chừng 250 trận. Máu, công, thủ và các tỉ lệ sửa ở trang quản lý, mục *Sự kiện, shop*, thẻ *Boss thế giới*. Shukaku rơi tinh linh Vĩ thú; Akatsuki rơi thẻ biến hình của chính họ, Tsu và *Mặt nạ biến thân* (đổi thẻ biến hình).
- **Đại chiến Nhẫn giả** (cấp 60): bấm biểu tượng đồng hồ, chọn *Đại chiến Nhẫn giả* rồi *Go*. Chín làng, 56 mỏ; mỏ, quái trấn giữ và phần thưởng đều sửa được ở trang quản lý, mục *Nhẫn giới*. Lần đầu phải hạ quái trấn giữ từng mỏ (máu của họ giữ nguyên giữa các trận; quái không có thiên phú), hạ hết một làng thì mở làng sau. Mỏ đã qua thì chiếm được: mỗi lần đánh tốn một lệnh tấn công, lệnh hồi đầy 20 lúc 11, 16 và 20 giờ. Mỗi mỏ giữ tối đa 4 giờ, mỗi giờ ra tài nguyên một lần: bạc, bí kỹ hoặc kinh nghiệm, luôn kèm tiền của sự kiện đang mở; mỏ cấp càng cao càng nhiều. Mỏ Thủ Lĩnh ra nhiều gấp đôi, có thêm cuộn nâng cấp và Ngọc bội, và nhân 5 lúc 11-13, 16-18 giờ, nhân 8 lúc 20-22 giờ. Ai giữ mỏ nào là chung cho cả server: bot thay nhau chiếm, và có thể tới cướp mỏ của bạn, nên nhớ cử thủ quân. Tài nguyên trong ngày được gửi vào thư thưởng lúc 0 giờ. Danh sách mỏ ở `data/ninja-war.js`, lượng tài nguyên ở `yieldOf` trong `war-map.js`.
- **Đấu trường** (cấp 20): bảng 500 tài khoản bot, bấm biểu tượng đấu trường hoặc mục *Điểm Đấu trường* trong bảng đồng hồ. Bot mặc đồ, có bát môn, linh thú, biến hình như người chơi. Bot từ cấp 50 thì cả đội đều mang linh thú, cấp càng cao thú càng mạnh: cấp 50 là Akamaru, heo Tonton; cấp 120 là vĩ thú 5 sao cấp 10. Càng lên cao cấp và sức càng lớn; mười người đầu cấp 120, mọi hệ thống đều ở mức cao nhất (đồng đội SSS+50, bộ đồ mạnh nhất, huyết kế, bát môn, bồi dưỡng, linh thú, ràng buộc, biến hình), dùng đủ bùa bán ở Cửa hàng. Tất cả đều là thứ người chơi cũng kiếm được, không ai được cộng thẳng chỉ số, nên nâng hết mức và mua đủ bùa thì đánh ngang ngửa với họ; ai có đội mạnh hơn thì đứng hạng cao hơn. Họ chỉ ở đấu trường và các bảng xếp hạng, không giữ mỏ Nhẫn Giới Đại Chiến hay dự giải Shinobi số 1. Thắng được điểm, thua mất điểm; máu đội giữ lại giữa các trận, mỗi phút hồi 1%. Danh hiệu cộng chỉ số cho cả đội, thưởng hạng chốt lúc 0 giờ. Vắng mặt lâu thì có bot tới thách đấu, xem trong chiến báo. Người chơi khác trên server cũng nằm trong bảng: mỗi lượt đối thủ có tối đa hai người thật ngang sức, đội của họ do máy đánh thay nên họ vắng mặt vẫn thách đấu được, và điểm của họ cũng đổi theo. **Đội hình:** mười người đầu dùng các tướng mạnh nhất (Madara, Madara Lục Đạo, Naruto Cửu Vĩ, Killer Bee, Hidan, Hashirama, Kabuto Tiên Nhân...), hạng 11 tới 50 mỗi đội có ít nhất một người trong nhóm đó, còn lại thì nhẫn giả nào cũng có bot dùng. **Cấm thuật:** bot tự dùng cấm thuật như người chơi, cấp 15 mang một, cấp 25 mang hai, cấp 40 mang ba; bùa của bot hiện ở hàng icon bên phải. Đội của người chơi khác mà do máy cầm cũng vậy. Bấm *Bỏ qua* trong những trận này thì máy dùng cấm thuật giúp bạn.
  - Bot từ khoảng hạng 200 trở lên bắt đầu mặc đồ đỏ Lục Đạo, phối mỗi bộ một mảnh để hưởng nhiều hiệu ứng cùng lúc. Bạn cũng làm vậy được: một mảnh Manda (độc), một mảnh Cóc (sát thương kỹ năng), hai mảnh Tăng cường (công), thêm *Kohaku no Jōhei* hoặc *Kōkinjō* làm vũ khí.
- **Phó bản ẩn** (cấp 31): biểu tượng *Daily system* > *Phó bản*. 8 chương truyện bên lề, tối đa 4 độ khó, tổng cộng 414 màn, quái dùng đúng chỉ số trong bảng của game. Màn mở lần lượt; từ chương 3 còn đòi cấp 50, 60... tới 100. Mỗi trận 5 thể lực, chấm tối đa 5 sao; đủ 5 sao thì càn quét được, đủ sao cả độ khó thì mở rương. Độ khó cao rơi lệnh thuyền xịn hơn, thêm thẻ ấn chú, Tsu và Tinh túy vĩ thú. Lần đầu qua màn được hết các món. Từ chương 6 trở đi cần đồ tốt mới qua nổi.
- **Đại hải trình** (cấp 41): *Daily system* > *Đại hải trình*. Chọn tuyến và lệnh thuyền (mua ở Cửa hàng, trang Đạo cụ, hoặc nhặt trong Phó bản ẩn), thuyền đi 5 tới 13 phút rồi về với bạc và uy danh. Lệnh quý hơn một màu thì thưởng gấp đôi (Trắng 1, Xanh lá 2, Xanh dương 4, Tím 8, Vàng 16), nhân thêm theo kho báu nhặt dọc đường và cấp nhân vật. **Sự kiện tầm bảo nhân 8** vào mọi dịp lễ và cả ngày thứ Bảy, Chủ nhật: một Lệnh Vàng ở cấp 120 khi đó trung bình được 2 tỷ bạc và 200 triệu uy danh (cấp 100: 1,1 tỷ và 100 triệu; cấp 60: 140 triệu và 6,7 triệu). Uy danh giữ tối đa 2 tỷ. Chỉnh ở `data/escort.js`. Bot có thể chặn cướp, hai đội tự đánh, thua mất 20% hàng, tối đa hai lần; thoát game thì thuyền vẫn chạy. Bấm vào thuyền của bot để cướp lại, 8 lượt mỗi ngày. Thuyền của người chơi thật cũng hiện ở đây, mỗi chuyến cướp được một lần. Mời bạn thật hộ tống thì họ nhận thư ở mép dưới màn hình, đồng ý thì được chia 10% uy danh của chuyến đi; mỗi người đi hộ tống ba chuyến một ngày.
- **Tháp Lãng Quên** (cấp 50): 100 tầng, quái và đồ rơi đúng bảng của game. Thua mất 20% máu tháp. Mỗi ngày đặt lại miễn phí một lần. VIP 3 được tự động leo những tầng từng qua.

## Sự kiện trên màn hình chính

Tên, luật và cách tính là của client; mức quà và đối thủ là phần tự đặt, vì bảng gốc chỉ có trên server của nhà phát hành. Quà, giá và tỉ lệ sửa ở trang quản lý, mục *Sự kiện*.

- *Khai mở server*: mười hai cuộc đua trong bảy ngày đầu của mỗi nhân vật (nhân vật cũ tính từ lần đầu vào bản này), có mốc quà, có xếp hạng, thêm ba ngày để nhận.
- *Nạp lần đầu, nạp mỗi ngày, nạp tích lũy tuần, quà tiêu phí*: tính theo nguyên bảo nạp ở trang /nap hoặc trang quản lý. Quà tiêu phí chỉ tính nguyên bảo, không tính phiếu.
- *Bảng hoạt động đỉnh cao*: bảy bảng đua hằng tuần, chốt tối Chủ nhật, nhận quà thứ Hai trước 20 giờ.
- *Tìm mỹ vị* (máy quay): bấm đúp vào *Lệnh Mỹ thực* trong túi để mở. Trúng thì được điểm, đoán đúng lớn nhỏ thì gấp đôi, điểm đổi quà ở nút Cửa hàng ngay trong bảng.
- *Tsunade cá cược* (cấp 20): nhìn xúc xắc của mình rồi đoán hơn hay kém Tsunade. *Lục Đạo Bí Cảnh* (cấp 30): quay bằng *Ngọc trai đen* hoặc nguyên bảo. *Tri ân VIP*: mỗi tháng mỗi cấp VIP một gói, quà trao trong năm ngày.
- *Mua chung* (cấp 30): đăng ký thứ Hai tới thứ Năm, mua từ thứ Sáu. *Trại chiêu mộ* (cấp 40, biểu tượng cuộn đỏ): đổi *Cuộn S-Shinobi* lấy nhẫn giả. Ba thẻ lớn đổi người hai tuần một lần (đợt 16-30/12/2026 là Tobirama 250.000, Utakata Lục Vĩ 500.000, Tsuchikage Onoki 200.000); *Sách nhẫn giả* luôn có 30 người: hạng A 3.000, S 10.000, SS 30.000 cuộn. Ai đòi đồng đội mà bạn đã có đủ thì giá còn 80%. Thiếu cuộn thì bù mỗi cuộn một phiếu hoặc nguyên bảo, cứ 5 được hoàn một cuộn. Cuộn rơi ở ải, phó bản tinh anh, phó bản ẩn (50% mỗi trận, chừng 200 cuộn, cả khi càn quét) và 1.000 cuộn cho mỗi boss thế giới bị hạ. *Bảng hoa* (cấp 40): tặng hoa cho bạn bè, bot cũng tặng lại.
- *Quà đăng nhập bảy ngày của dịp lễ* và *quà lưu trang game*.
- **Giải đấu liên server** (xem từ cấp 40, ghi danh từ cấp 50): ghi danh tới 20 giờ thứ Bảy, vòng loại năm phút một trận và thua ba trận thì bị loại, 32 người vào vòng chung kết từ 21 giờ. Trận của bạn được đánh tự động bằng đúng đội hình lúc hết giờ ghi danh. Đặt cược đúng được gấp đôi bằng phiếu.
  - Đối thủ là 63 bot cấp 120 của các server khác, mạnh dần đều: người yếu nhất nâng được nửa mức mọi hệ thống, người mạnh nhất đã nâng hết, ngang nhóm đầu Đấu trường. Đội nâng dở dang thường dừng ở vòng loại. Dễ hay khó chỉnh ở trang quản lý, thẻ *Giải đấu liên server*.
  - **Xem lại trận đấu:** mọi trận của giải đều được ghi lại, kể cả trận của người khác. Bấm vào số ván ở bảng thành tích của mình, hoặc bấm vào ô thắng trong bảng chung kết rồi chọn *Xem*: trận phát lại ngay trong game, bấm *Bỏ qua* để tới kết quả. Giữ kỳ này và kỳ trước. Mười trận gần nhất trong chiến báo **Đấu trường** cũng xem lại được như vậy, gồm cả những lần bị thách đấu khi vắng mặt.
  - **Tượng nhà vô địch** đứng giữa Làng Lá, tượng nam hoặc nữ theo người thắng, thay mỗi khi có nhà vô địch mới. Bấm vào để xem đội hình và xem lại trận chung kết. Bạn vô địch thì tượng mang tên bạn, có thêm danh hiệu *Chúa tể Hokage* trong tám ngày, và mỗi lần vào game cả server đều nghe loa báo.
- **Đại chiến Làng Lá** (cấp 30): 10:00, 13:00 và 21:00, mỗi lượt 30 phút. Gặp *Ibiki Morino* trong làng để vào, vì client không tự hiện nút của sự kiện này.

## Bạn bè, bang hội và xếp hạng

- **Bạn bè và chat:** nút *Social > Friend*. Kết bạn được với cả bot (gõ đúng tên trong bảng xếp hạng). Chat thế giới, chat bang, loa và tin riêng; người vắng mặt đọc tin sau.
- **Gặp nhau trong làng:** những người chơi cùng server nhìn thấy nhau ở Làng Lá, tổng đàn bang và bản đồ boss. Bấm vào một người để thấy cấp và mọi buff của họ (trỏ vào từng cái để xem chỉ số), xem thông tin, nhắn tin, kết bạn hoặc *Khiêu chiến*. Buff người quản lý vừa tạo thì vào lại game mới thấy trong bảng này. Muốn vắng thì bấm nút ẩn người chơi cạnh bản đồ nhỏ.
- **Đấu tập** (*Khiêu chiến*, cấp 20): người kia có 30 giây để nhận lời. Hai người thật đánh chung một trận, mỗi người bấm chiêu của đội mình. Không có thưởng, không mất gì. Một bên thoát giữa chừng thì máy đánh nốt.
- **Loa thông báo:** chuyện đáng chú ý chạy chữ trên đầu màn hình và hiện trong khung chat của cả server: có đồng đội từ hạng A, lên mốc 10 cấp, rèn được đồ tím trở lên, chuỗi thắng ở Đấu trường, boss sắp mở, vừa bỏ chạy hay bị hạ.
- **Hộp thư thưởng** (túi đỏ ở góc trên bên phải): chứa quà hạ boss thế giới, tài nguyên mỏ, quà khu cấm địa, bảng danh dự, giải đấu và bảng hoa. Bấm nhận thì có thông báo ghi tên và số lượng từng món.
- **Bang hội** (cấp 28): nút *Social > Faction*. Xin vào một trong hai mươi bang của bot, hoặc tự lập bang (1 triệu bạc) rồi duyệt đơn. Trong tổng đàn có điểm danh lúc 10, 15 và 20 giờ, yến tiệc, dấu ấn hiến tế, cửa hàng cống hiến, bảng danh dự, và *khu cấm địa* 27 bậc với đúng quái trong bảng của game. **Boss bang** ở khu cuối của mỗi bậc gồm hai đối thủ nối nhau: boss trong bảng (Kisame, Tobi, Konan...), rồi tới trùm: bóng ma Đệ Nhất ở bậc 1-6, Yugito Nhị Vĩ 7-12, Madara 13-21, Madara Lục Đạo 22-27. Sức của họ theo đội đang đánh và tăng dần theo bậc, nên đội mạnh mấy cũng phải đánh thật; thua thì mất một phần ống máu của lượt đi rồi đánh lại được. Đổi trùm, máu, công, thủ của từng khu ở trang quản lý, mục *Sự kiện, shop > Bang hội*.
- **Bảng xếp hạng** (nút *Ranking* cạnh bản đồ nhỏ): cấp, lực chiến, điểm Đấu trường, gồm mọi nhân vật trên server và 500 bot; trang bang hội gồm cả bang của người chơi lẫn bang của bot. Bấm vào tên để xem thông tin.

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

## Tăng sức cho đội

- **Bát môn:** cứ 10 cấp từ cấp 30 mở một cổng cho mỗi người. Tu luyện bằng năng lượng từ lò *Luyện tinh thể*, lên hạng bằng mảnh lõi.
- **Biến hình:** luyện bằng sức mạnh biến hình (phó bản tinh anh, boss) để tăng chỉ số nhân vật chính và mở 69 hình. Biến hình đổi hình ở mọi nơi (bản đồ, bảng Nhân vật, Đội hình, trong trận) và cả chiêu lúc ra trận; bỏ chọn trong bảng nếu muốn giữ chiêu của mình. *Tiến hóa* thì dùng hình đó mãi mãi. Hình đã tiến hóa thì mạnh hơn và dùng vĩnh viễn. Nút cửa hàng ở góc bảng Biến hình đổi *Mặt nạ biến thân* lấy 42 loại thẻ (10 tới 250 mặt nạ); mặt nạ rơi từ boss Akatsuki, và bán ở trang Sự kiện.
- **Linh thú** (cấp 50): 28 loài, 1 tới 5 sao. Gom đủ tinh linh thì tự ghép thành khế ước, bấm đúp để triệu hồi. Cho ăn *Linh thú quả* để lên cấp, tối đa cấp 10; mỗi nhẫn giả mang một con. Thú cộng chỉ số cho người mang và đứng cạnh người đó trong trận, nhưng không tự đánh. Con của nhân vật chính đi theo trên bản đồ, bấm nút hình thú dưới ảnh đại diện để cất hay thả ra. Tẩy luyện số sao tốn một khế ước cùng loài.
- **Nông trại:** trồng, tưới, bắt sâu, nhổ cỏ, thu hoạch để lấy bạc và Linh thú quả. Cây lớn cạnh ruộng tích kinh nghiệm, tối đa 24 giờ. Danh sách bên phải là ruộng của bạn bè (cả bot lẫn người thật): bấm vào tên để sang làm giúp hoặc hái trộm. Chăm và hái trộm tốn 5 thể lực. Quả vừa chín được bảo vệ 10 phút, mỗi người chỉ hái trộm mỗi ô một lần, và chủ ruộng luôn còn ít nhất hai phần ba. *Farm news* ghi ai đã hái của bạn.
- **Ràng buộc** (*Bond Friends*, tiếng Nga là *Узы*): 32 nhóm. Sở hữu đủ người trong nhóm thì bấm *Kích hoạt*, rồi gắn cho một người để cộng chỉ số. Mỗi ràng buộc chỉ gắn cho một người; cái đang gắn có nút *Đang dùng*, bấm vào thì mở đúng người đó. Mỗi người ba ô, ô hai và ba mở bằng *Chứng nhận ràng buộc* hoặc 200 nguyên bảo. Xem và gỡ ở thẻ thứ ba của bảng *Thuộc tính* (nút dưới cùng bên phải trong bảng Nhân vật). Thiếu mất một người trong nhóm thì buff tắt, có lại thì bật tiếp.
- **Bồi dưỡng** (nút *Foster* ở bảng Nhân vật): tốn Ngọc xanh từ chiến dịch, hoặc nguyên bảo.
- **Kết ấn:** mỗi lượt ra ba ấn, trúng ấn đang cần thì nhận bí kỹ.
- **Câu lạc bộ Nhẫn giả:** chia bốn thẻ, bỏ bớt thẻ không muốn, úp xuống rồi chọn một. Có lượt miễn phí theo giờ.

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
  | Manda, Cóc, Katsuyu | độc 3% máu khi đánh kỹ năng (game gốc 2%), có tác dụng ở mọi trận; sát thương kỹ năng +15%; sát thương bạo kích +15% |
  | Lưỡi Kiếm Kage, Kusanagi, Kiếm Lửa, Kiếm Hoàng Gia | hút 25% (tối đa 25.000); 10% hồi 20% máu; +30 chakra khi đánh thường; hút 5% |

  Phần làm đối thủ mất phần trăm máu của Sợi Chỉ Vàng và Bình Hổ Phách chỉ có tác dụng trong PvP. Mặc đủ bộ thì cộng thêm máu, chakra và công như các bộ khác.
- **Cường hóa** (*Enhance*): tốn bạc, luôn thành công, tối đa bằng cấp nhân vật. Nút bên phải cường hóa một mạch tới khi hết bạc hoặc chạm trần.
- **Tẩy luyện:** trang thứ hai của bảng Cường hóa, mở từ cấp 40. Quay lại phẩm chất C đến SSS, xem kết quả rồi mới chọn giữ hay bỏ.
- **Hợp thành trang bị** (nút *Synthesize* ở menu chính, từ cấp 20): năm món cùng phẩm chất ghép thành một món cao hơn một phẩm.
  - Mở túi rồi kéo món muốn nâng vào lò trước, nó nằm ở ô giữa. Bấm *Trang Bị* để tự xếp bốn món cùng phẩm trong túi, rồi bấm *Syntetis*. Bấm đúp vào món trên lò để lấy về túi.
  - Năm món phải cùng phẩm, lệch món ở giữa không quá 20 cấp và đã tháo hết ngọc. Nâng được từ trắng lên xanh lá, xanh dương, tím rồi vàng. Đồ theo bộ đời cũ và đồ đỏ không nâng được.
  - Tỉ lệ thành công 80%, từ VIP 4 là 100%. Hụt thì mất bạc và bốn món xung quanh, món ở giữa còn nguyên.
  - Bạc đã cường hóa các món dùng để ghép được hoàn lại đủ. Món mới có phẩm chất tẩy luyện bằng hoặc tốt hơn món cũ.
  - Rèn đồ đỏ từ công thức thì bấm đúp vào công thức trong túi, bảng rèn tự mở.
- **Ngọc** (*Gem*): khảm vào trang bị, tháo ra không mất. Ba viên cùng loại ghép thành một viên cấp cao hơn.
- **Cửa hàng** (*Shop*): trang bị thường mua bằng bạc, hàng hiếm bằng uy danh, ngọc và rương bằng nguyên bảo hoặc phiếu, thẻ ninja bằng số thẻ. Đồ vừa bán nằm ở trang *Chuộc lại* cho tới khi thoát game.
- **Rèn:** mua công thức ở trang *Công thức*, bấm đúp để mở bảng rèn. Cần món gốc và nguyên liệu; trả thêm nguyên bảo thì giữ được cấp cường hóa và phẩm chất.
- **Bùa tăng sức:** bấm đúp để dùng, có tác dụng với cả đội trong thời gian ghi trên bùa, thoát game vẫn tính giờ.
- **Bãi luyện tập và các ải** rơi trang bị, rương, ngọc; từ cấp 60 có thêm mảnh trang bị, gom đủ thì tự ghép. Tsu (cấp 50), Thiên địa ngọc bài (60), Tinh túy lục đạo (65) và Tinh túy vĩ thú (85) trận nào cũng có.
- **Gói Ninja** có sẵn trong túi: mỗi mốc cấp mở được một gói.
- **Vật phẩm đặc biệt:** mì ramen, thẻ ngẫu nhiên, thẻ thuê nhẫn giả một ngày, hộp may mắn, gói biến hình... khai báo trong `usables.js`. Trong 2.188 mã vật phẩm của game có 1.702 mã dùng được. Phần còn lại chủ yếu là biểu tượng để hiện phần thưởng, và vật phẩm đổi quà của những sự kiện mà luật chỉ có trên server gốc.
- Túi 108 ô, kho 162 ô. Túi đầy thì đồ mới vào kho.

## Việc và quà hằng ngày

Bấm biểu tượng *Hoạt động* ở góc trên bên phải: **Con đường Hokage** (làm việc, nhận sao, mở hộp), **điểm tiên phong** và **điểm danh** tháng. Cạnh đó là **quà online** và **quà bảy ngày đầu**. Mọi thứ tính theo ngày trên đồng hồ máy.

## Thành tựu

Mở từ cấp 10. Client đã bỏ bảng thành tựu, nên chúng hiện ở nhánh thứ ba của bảng *Nhiệm vụ* và ở cuối khung theo dõi, ghi là *[Sự kiện]*: các mục đã xong chờ nhận, cộng thêm mỗi nhóm một mục sắp xong nhất. Muốn xem đủ 96 mục và nhận hết một lượt thì gặp Iruka ở Làng Lá.

Danh sách, mốc và phần thưởng lấy từ bảng `chengjiu.xml` của game. Đã bỏ 17 mục cần người chơi khác hoặc hệ thống không còn trong client. Kinh nghiệm mỗi mục tối đa bằng nửa cấp, vì mức gốc bằng nhiều cấp ở bản này. Số lần được đếm từ lúc cập nhật; cấp, đồng đội, ngọc, cổng... thì tính theo những gì đang có.
