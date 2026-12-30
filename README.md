# naruto-offline-server

Naruto Infinity chạy trên máy cá nhân, có server và client riêng, chơi một mình hoặc cùng bạn bè: Node.js, Express 5, SQLite, kiến trúc MVC.

**Chơi được:** trọn cốt truyện 18 chương, phó bản tinh anh và phó bản ẩn, chiêu mộ và thăng cấp nhẫn giả, trang bị, thiên phú, linh thú, biến hình, boss thế giới, đấu trường, Đại hải trình, tháp, bang hội, giải đấu, sự kiện tuần, ngày lễ và mọi sự kiện có biểu tượng trên màn hình chính. Những chỗ cần người chơi khác thì có 500 bot, và nhiều người vào chung một server thì gặp nhau thật: trong làng, đấu tập, đấu trường, Đại chiến Làng Lá, cướp và hộ tống thuyền, nông trại.

**Chưa có, vì launcher chưa từng tải file giao diện của chúng:** bang chiến trên bản đồ (nút của nó chỉ mở bảng lực chiến các bang), đấu bang liên server, bùa nhẫn giả, truyền thừa riêng cho bát môn, càn quét đấu trường, xác minh điện thoại, nhật ký trong Bảng hoa, World Cup. Nút *Nhật Ký* trong Bảng hoa làm client hiện thanh tải đứng ở 0% cho tới khi tải lại game, nên đừng bấm.

- [Hướng dẫn chơi](docs/huong-dan-choi.md): từng hệ thống, mở ở đâu, khác bản gốc chỗ nào.
- [Ghi chú kỹ thuật](docs/ky-thuat.md): cấu trúc mã, API, những điều cần biết về client.

## Chơi trên Windows

1. Cài [Node.js](https://nodejs.org) bản 22.13 trở lên. Không cần cài database: SQLite có sẵn trong Node.
2. Bấm đúp **`play.bat`**.

Game mở trong **client riêng** (*Naruto Offline*), không dùng cửa sổ của launcher gốc. Lần đầu, cửa sổ lệnh sẽ hướng dẫn từng bước:

- **Launcher gốc:** chỉ cần để lấy file game và Flash, không bị sửa gì. Kéo file `NarutoInfinityClient.exe` thả vào cửa sổ (tự tìm nếu launcher nằm cạnh thư mục này). Đường dẫn được nhớ trong `launcher-path.txt`, xóa file đó để chọn lại.
- **File game:** cần **cả hai nguồn**. Phần lấy từ cache của launcher là tự động. Phần còn lại, gồm bản đồ làng và màn hình tạo nhân vật, thì bạn kéo thư mục `cdn_rus` (trong `swf_cache`) thả vào.
- **Client riêng:** tự tải Electron (75 MB) rồi dựng vào `build/client`, khoảng 210 MB.

**Máy mới, nhanh nhất:** clone repo, chép file `khoa-du-lieu.txt` vào thư mục vừa clone rồi bấm `play.bat`. File game và Flash nằm sẵn trong nhánh `du-lieu` (khoảng 450 MB, đã mã hóa), tự giải mã trong lần chạy đầu, không cần launcher hay cache. Không chép file khóa thì cửa sổ lệnh sẽ hỏi, dán khóa vào là được. Ai có khóa thì mở được dữ liệu, nên đừng đưa khóa lên mạng; mất khóa thì phải tạo gói mới. Muốn cập nhật gói bằng `game-files` của máy bạn: `npm run bundle -- "C:\đường\dẫn\launcher"`, rồi đẩy các file trong `build/goi-moi` lên nhánh `du-lieu` và commit `scripts/bundle.json`.

**Máy mới, đã có một máy chơi được:** chép hai thư mục `game-files` và `build` sang thư mục vừa clone rồi bấm `play.bat`. Không cần launcher hay cache. Muốn giữ nhân vật thì tắt game rồi chép thêm thư mục `data`.

Từ lần sau chỉ cần bấm đúp. Giữ cửa sổ lệnh mở khi chơi, nó tự đóng khi bạn thoát game. Đăng nhập được client nhớ lại; tài khoản và nhân vật vẫn nằm trong `data/game.db`.

**Launcher gốc vào thẳng server thật như lúc mới cài.** Bản cũ của `play.bat` từng thêm dòng `127.0.0.1 www.narutoinfinity.online` vào file hosts của Windows để launcher vào server trên máy này. Bản mới thấy dòng đó thì gỡ đi, Windows sẽ hỏi quyền quản trị một lần. Muốn tự gỡ thì mở `C:\Windows\System32\drivers\etc\hosts` bằng Notepad quyền quản trị rồi xóa dòng đó.

Mật khẩu ở đây nên khác mật khẩu ở server thật.

Cache chỉ có những gì bạn từng mở trong game. Nhân vật, bản đồ hay kỹ năng chưa từng xem sẽ thiếu hình. Muốn bù thì mở chúng trong launcher gốc, đóng launcher rồi chạy lại `play.bat` hoặc `dong-goi.bat`: hình mới tự được thêm vào. Đừng chọn *Clear cache* trong launcher, mục đó xóa cả những hình chưa kịp lấy. Quái không có hình ở đâu cả thì hiện thành quả trứng, chạm vào vẫn đánh được.
Không đưa file game lên GitHub: chúng có bản quyền, và cache có thể chứa thông tin đăng nhập.

### Chạy từng bước bằng tay

```bash
npm install
copy .env.example .env
npm run import-cache -- "C:\đường\dẫn\launcher\cache\global_cache\Cache"
npm start
```

Trước đó, chép thư mục `cdn_rus` (bên trong có `Game`, `Resource`, `version`) vào `game-files/`. Khi đủ file, cửa sổ lệnh hiện `Game chạy ở cổng 9010`.

## Chép sang máy khác

Bấm đúp **`dong-goi.bat`** trên máy đang chơi được. Nó gom client, server và file game vào `build/NarutoOffline`, khoảng 700 MB. Chép cả thư mục đó sang máy Windows 64-bit nào cũng được, bấm đúp **`Naruto Offline.exe`** là chơi: không cần launcher, cache, Node.js hay quyền quản trị.

- **Game giống hệt** vì vẫn dùng `Client.swf` và Flash của launcher, chỉ thay khung cửa sổ. Hình nào chưa có trong `game-files` thì ở đây cũng chưa có.
- **Menu Game:** tải lại, đổi tài khoản, thêm cửa sổ để chơi tài khoản khác cùng lúc. **Menu Server:** trang quản lý, cài đặt.
- **Chơi chung nhiều máy:** trên máy chủ, mở *Server > Cài đặt*, sửa thành `cho-may-khac-vao = co`, mở lại game rồi xem địa chỉ ở *Server > Địa chỉ cho máy khác vào*. Trên máy còn lại, ghi địa chỉ đó vào dòng `may-chu`. Mật khẩu đi qua mạng không mã hóa, nên chỉ dùng trong mạng nhà hoặc mạng riêng như Tailscale.
- **Dữ liệu:** tài khoản và nhân vật của bản đóng gói nằm riêng trong `server/data`, không dùng chung với `play.bat`. Nếu bạn từng chơi bằng bản đóng gói mà nhân vật ở đó khác, `play.bat` hỏi một lần xem chơi tiếp bộ nào; bộ còn lại vẫn được giữ.
- **Cập nhật:** đóng game rồi chạy lại `dong-goi.bat`. Nó chỉ thay phần mã và thêm file game còn thiếu, tài khoản trong bản đóng gói được giữ nguyên.

Thư mục này chứa file game và Flash có bản quyền: dùng riêng giữa các máy của bạn thì được, đừng đăng lên mạng.

## Trang quản lý

Bấm đúp **`admin.bat`**: trình duyệt mở trang quản lý, đã đăng nhập sẵn bằng tài khoản `admin`. Server chưa chạy thì file này mở luôn; đang chơi thì cứ để nguyên. Lần đầu, nó cấp quyền quản lý cho tài khoản `admin`, hoặc tạo tài khoản đó rồi hiện mật khẩu nếu chưa có. Cách khác: mở `http://localhost/admin` rồi đăng nhập.

- **Nhân vật:** sửa cấp, bạc, nguyên bảo, phiếu, bí kỹ, uy danh, số thẻ, tinh lực, kinh nghiệm VIP, tên, giới tính và hệ phái. Tài khoản chưa có nhân vật thì tạo luôn ở đây.
- **Vật phẩm:** tìm theo tên hoặc mã, không cần gõ dấu; lọc theo loại, vị trí, màu. Bấm vào món để chọn số lượng, cường hóa và phẩm chất rồi thêm vào túi. Bấm món đang có để sửa hoặc xóa. Trong hộp hiện ra có nút *Đổi icon*: chọn hình của game, hình vẽ sẵn hoặc tải ảnh từ máy lên, áp dụng cho mọi người chơi; *Trả icon gốc* để quay lại hình cũ.
- **Nhẫn giả:** bấm vào chân dung để thêm, không cần thẻ hay cấp; chọn hạng rồi chọn bậc, từ thấp nhất tới SSS+50; xếp đội hình. Muốn thêm đủ người thì bấm *Thêm tất cả*.
- **Sức mạnh:** mọi hệ thống làm nhân vật mạnh lên, ở cùng một chỗ. Hàng trên cùng nâng hết mức hoặc đưa về 0 cho cả đội, từng hệ thống hoặc tất cả một lần. Bên dưới chọn một nhẫn giả để sửa riêng: huyết kế và chín kỹ năng, tám cổng bát môn, bồi dưỡng, linh thú, ràng buộc, trang bị kèm cường hóa, phẩm chất và ngọc (có nút *Mặc bộ mạnh nhất*), thiên phú (nút *Bật hết* thêm luôn những người còn thiếu), biến hình. Cuối trang là chuồng linh thú, bùa và huy hiệu, năng lượng bát môn, mảnh lõi, điểm Đấu trường. Sửa ô nào thì lưu ngay ô đó, và thấy liền mỗi hệ thống góp bao nhiêu lực chiến.
- **Kỹ năng, Cốt truyện:** đặt cấp kỹ năng và cấm thuật, chuyển tới một nhiệm vụ bất kỳ, đánh dấu phó bản tinh anh đã qua.
- **Tài khoản:** tạo, khóa, đổi mật khẩu, đổi quyền, cho thoát game, xóa.
- **Buff** (nút ở góc trên bên trái): tự tạo buff mới. Chọn hình của game, hình vẽ sẵn hoặc tải ảnh từ máy lên; đặt tên, màu, mô tả; tối đa mười dòng chỉ số, cộng thẳng hay phần trăm; thời hạn từ một phút tới vĩnh viễn. Có khung xem trước giống trong game. Mục *Hiệu ứng trên người* gắn cho buff một trong khoảng một trăm hiệu ứng có sẵn của game (danh hiệu trên đầu, huy chương cạnh tên, hào quang quanh người): ai có buff thì tự hiện, người khác cũng thấy. Mỗi buff có luôn một món đồ để dùng nó, đặt được tên và cấp dùng riêng: bấm đúp trong túi là nhận buff. Tạo xong thì món đồ được gửi thẳng vào túi của người bạn chọn, sau đó trao thêm lúc nào cũng được, hoặc cho dùng buff ngay không cần món đồ. Đánh dấu *Bán ở Cửa hàng* và đặt giá thì món đồ lên kệ ngay; muốn làm quà sự kiện thì mở sự kiện đó, bấm vào ô quà và chọn nhóm *Buff tự tạo*. Sửa buff thì người đang dùng đổi theo, xóa thì lấy lại từ mọi người.
- **Bao cát** (nút ở góc trên bên trái): đối thủ khi nói chuyện với Gai và chọn *Thử trận*, tối đa 12 con. Mỗi con chọn nhân vật (nhẫn giả hay quái bất kỳ), tên, cấp, máu, số hiệp, từng chỉ số; có dùng kỹ năng, thiên phú và luật PvP không. Kiểu *Đứng cho đánh* thì cào rất nhẹ, *Đánh thật* thì mạnh như quái cùng cấp; ô nào để trống thì tự tính, cuối trang có chỉ số thật.
- **Buff cho bot**: chọn buff cho bot đấu trường theo từng nhóm hạng, và cho bot dự giải liên server. Dùng được mọi bùa của game lẫn buff bạn tự tạo; dưới mỗi nhóm có câu so lực chiến trước và sau. Lưu xong là có hiệu lực từ trận kế tiếp. Ban đầu chỉ mười bot đầu bảng và bot dự giải có buff, là các bùa bán ở Cửa hàng.
- **Nhẫn giới** (nút ở góc trên bên trái): chín làng của Đại chiến Nhẫn giả. Mỗi làng thêm bớt được mỏ, tối đa 24; mỗi mỏ chọn cấp, có phải mỏ Thủ Lĩnh không, một tới ba quái trấn giữ, tài nguyên mỗi giờ và thưởng lần đầu. Quái chọn trong mọi nhẫn giả và quái của game; chỉ số để trống thì game tự tính theo cấp mỏ và sức người đánh, nhập số vào thì dùng đúng số đó. Dưới các ô có câu báo chỉ số thật khi người mạnh nhất server tới đánh. Số làng cố định vì vẽ sẵn trên bản đồ của game.
- **Sự kiện, shop** (nút ở góc trên bên trái): thẻ *Boss thế giới* để chỉnh máu, công, thủ của boss Hoang mạc và Akatsuki; thẻ *Bang hội* có phần chọn trùm và sức boss khu cấm địa; thẻ *Giải đấu liên server* có phần chỉnh sức của bot dự giải; thẻ *Cửa hàng* để bán thêm món bất kỳ trong Cửa hàng của game, trả bằng tiền thường hoặc tiền sự kiện của tuần; và mười tám sự kiện, mỗi sự kiện một thẻ. Sửa được quà từng mốc, từng hạng, từng ô quay; giá, tỉ lệ, số lượt, cấp mở; thêm bớt mốc và hàng trong hai cửa hàng đổi điểm, đổi cống hiến; chọn người và giá trong ba thẻ lớn cùng Sách nhẫn giả của Trại chiêu mộ. Quà gồm cả vật phẩm lẫn tiền và kinh nghiệm. Lưu xong là có hiệu lực ngay, *Về mặc định* đưa một sự kiện về số ban đầu.

Số ô quà tối đa ở mỗi chỗ là số ô mà bảng trong game vẽ được. Vài con số nằm trong hình hoặc trong mã của client nên game vẫn ghi số cũ, trang quản lý có ghi chú ngay ở ô đó. Số ban đầu nằm trong `src/game/data`, phần đã chỉnh lưu trong database, các ô và giới hạn khai báo ở `src/game/settings/events.js`.

Người đang chơi thấy thay đổi ngay trong game. Riêng tên, hình dạng, cốt truyện và phó bản thì game báo ngắt kết nối, bấm nút trong thông báo để vào lại.

Danh mục mặc định chỉ hiện những món có tác dụng trong bản offline. Món thuộc phần chưa làm (vật phẩm đổi quà lễ hội, biểu tượng chỉ để hiện...) vẫn thêm được nếu đánh dấu *Hiện cả món chưa có tác dụng*. Món nào launcher chưa từng tải hình thì trang này hiện hình của món cùng họ, hoặc chân dung người ghi trên thẻ.

## Dữ liệu

Tài khoản và nhân vật nằm trong `data/game.db`, tự tạo khi chạy lần đầu.

- **Sao lưu:** tắt server rồi chép thư mục `data`.
- **Chơi lại từ đầu:** tắt server rồi xóa thư mục `data`.
- **Xem dữ liệu:** mở file bằng [DB Browser for SQLite](https://sqlitebrowser.org).
- Đổi chỗ lưu bằng `DB_FILE` trong `.env`.

Quên mật khẩu, hoặc cần cấp quyền quản lý cho tài khoản khác:

```bash
npm run user -- set-role <tên> admin
npm run user -- reset-password <tên>
```
