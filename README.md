# naruto-offline-server

Server chơi một mình, chạy trên máy cá nhân, cho launcher Naruto Infinity: Node.js, Express 5, SQLite, kiến trúc MVC.

**Chơi được:** đăng ký, chọn giới tính và hệ phái, vào Làng Lá, đi lại, đánh quái bằng đòn thường, kỹ năng hoặc auto, nhận kinh nghiệm và bạc, lên cấp, thoát ra vào lại vẫn còn.
**Chưa có:** nhiệm vụ, NPC, vật phẩm, trang bị, đồng đội, linh thú, phó bản, các bản đồ khác. Bấm vào những chỗ này sẽ không có phản hồi.

## Chơi trên Windows

1. Cài [Node.js](https://nodejs.org) bản 22.13 trở lên. Không cần cài database: SQLite có sẵn trong Node.
2. Bấm đúp **`play.bat`**.

Lần đầu, cửa sổ lệnh sẽ hướng dẫn từng bước:

- **Launcher:** kéo file `NarutoInfinityClient.exe` thả vào cửa sổ (tự tìm nếu launcher nằm cạnh thư mục này). Đường dẫn được nhớ trong `launcher-path.txt`, xóa file đó để chọn lại.
- **File game:** cần **cả hai nguồn**. Phần lấy từ cache của launcher là tự động. Phần còn lại, gồm bản đồ làng và màn hình tạo nhân vật, thì bạn kéo thư mục `cdn_rus` (trong `swf_cache`) thả vào.
- **File hosts:** nếu Windows chưa trỏ `www.narutoinfinity.online` về máy này, nó sẽ xin quyền quản trị để thêm.

Từ lần sau chỉ cần bấm đúp. Giữ cửa sổ lệnh mở khi chơi, nó tự đóng khi bạn thoát launcher.

Mật khẩu ở đây nên khác mật khẩu ở server thật. Muốn chơi lại server thật thì mở `C:\Windows\System32\drivers\etc\hosts` bằng Notepad quyền quản trị, xóa dòng `127.0.0.1 www.narutoinfinity.online`, rồi mở launcher như bình thường.

Cache chỉ có những gì bạn từng mở trong game. Nhân vật, bản đồ hay kỹ năng chưa từng xem sẽ thiếu hình.
Không đưa file game lên GitHub: chúng có bản quyền, và cache có thể chứa thông tin đăng nhập.

### Chạy từng bước bằng tay

```bash
npm install
copy .env.example .env
npm run import-cache -- "C:\đường\dẫn\launcher\cache\global_cache\Cache"
npm start
```

Trước đó, chép thư mục `cdn_rus` (bên trong có `Game`, `Resource`, `version`) vào `game-files/`. Khi đủ file, cửa sổ lệnh hiện `Game chạy ở cổng 9010`.

## Gói tin chưa hỗ trợ

Khi bạn bấm vào tính năng chưa có, server ghi mã gói tin (hoặc yêu cầu web) vào `captures/<ngày>.jsonl`. Đó là danh sách việc cần viết tiếp.
Mật khẩu và token được ẩn, nhưng dữ liệu nhị phân và chữ thường trong yêu cầu web thì **không ẩn được**: xem lại trước khi gửi cho người khác.

## Cấu trúc

```
src/
  config/       đọc .env, mở database và cập nhật cấu trúc bảng (db.js)
  models/       câu lệnh SQL cho tài khoản, phiên đăng nhập, nhân vật
  views/        trang EJS: đăng nhập, đăng ký, chơi, lỗi
  controllers/  nhận yêu cầu, gọi service, trả kết quả
  services/     nghiệp vụ
  routes/       địa chỉ → middleware → controller
  middlewares/  auth, bảo mật, giới hạn tốc độ, ghi yêu cầu lạ, xử lý lỗi
  game/         server game qua socket TCP
    codec.js            đóng gói và tách gói tin
    commands.js         mã gói tin
    messages.js         nội dung các gói gửi cho client
    player-session.js   xử lý từng gói của người chơi
    formulas.js         chỉ số, sát thương, kinh nghiệm (ước lượng, sửa ở đây)
    battle/             luật trận đấu và cách mã hóa trận đấu
    data/               đọc bảng dữ liệu, bản đồ; world.js đặt vị trí quái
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
| GET | `/admin/users?page=&limit=` | admin |
| PATCH | `/admin/users/:id` với `{"disabled": true}` | admin |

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
```

## Lưu ý khi viết tiếp

- Launcher đọc chữ trên mọi trang nó tải: thấy `OK200` thì mở trang đăng nhập, thấy `FAIL` thì mở `/startpage.php`. Không trang HTML nào được chứa hai chuỗi này.
- Launcher dùng Chromium 79, nên JavaScript và CSS của trang phải chạy được trên bản đó (ví dụ chưa có `?.`).
- Trận đấu do server tính, client chỉ phát lại. Công thức gốc không có trong client, nên `formulas.js` là ước lượng.
- Vị trí quái và NPC cũng không có trong client, phải tự đặt trong `data/world.js`.
- Bảng dữ liệu (nhân vật, quái, kỹ năng, vật phẩm...) nằm trong `Resource/ui/newshare/CompressXML.swf`, thực chất là XML nén zlib.
- Client chỉ đọc được gói tối đa 32.767 byte.
- Muốn đổi cấu trúc bảng thì thêm một phần tử vào cuối `MIGRATIONS` trong `config/db.js`, không sửa phần tử cũ.

## Kiểm thử

Bộ test dùng database tạm và tự xóa khi xong, không đụng tới `data/`.

```bash
npm test
```
