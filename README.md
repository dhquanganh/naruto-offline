# naruto-offline-server

Khung backend chạy trên máy cá nhân cho launcher Naruto Infinity: Node.js, Express 5, MongoDB, kiến trúc MVC.

**Đã có:** bước khởi động của launcher, tài khoản, phân quyền, bảo mật, phục vụ file game, ghi lại những gì game gọi mà server chưa biết.
**Chưa có:** logic game (map, trận đấu, nhiệm vụ, túi đồ). Phần này cần file SWF mới viết được. Model `Character` chỉ là bản tạm.

## Cài đặt trên Windows

1. Cài [Node.js 22 trở lên](https://nodejs.org) và [MongoDB Community Server](https://www.mongodb.com/try/download/community).
2. Mở cửa sổ lệnh trong thư mục này:

   ```bash
   npm install
   copy .env.example .env
   npm start
   ```

3. Mở Notepad bằng quyền quản trị, mở `C:\Windows\System32\drivers\etc\hosts`, thêm dòng:

   ```
   127.0.0.1 www.narutoinfinity.online
   ```

4. Mở launcher. Trang đăng nhập của server này sẽ hiện ra.

Muốn chơi lại server thật thì xóa dòng trong file hosts, rồi xóa cache trong launcher (chuột phải → Очистить кэш).
Mật khẩu ở đây nên khác mật khẩu ở server thật.

## Thêm file game

Chép file vào `game-files/`, giữ nguyên cấu trúc thư mục như trên server gốc, ghi tên file SWF chính vào `GAME_SWF` trong `.env` rồi khởi động lại.

Mọi yêu cầu HTTP mà server chưa xử lý được ghi vào `captures/<ngày>.jsonl`. Đó là danh sách việc cần viết tiếp.
Mật khẩu và token trong form, JSON và địa chỉ được ẩn, nhưng dữ liệu nhị phân và chữ thường thì **không ẩn được**: xem lại trước khi gửi cho người khác.

## Cấu trúc

```
src/
  config/       đọc .env, kết nối MongoDB
  models/       User, Session, Character
  views/        trang EJS: đăng nhập, đăng ký, chơi, lỗi
  controllers/  nhận yêu cầu, gọi service, trả kết quả
  services/     nghiệp vụ và truy vấn database
  routes/       địa chỉ → middleware → controller
  middlewares/  auth, bảo mật, giới hạn tốc độ, ghi yêu cầu lạ, xử lý lỗi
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
| GET, POST | `/characters` | đăng nhập |
| GET, DELETE | `/characters/:id` | đăng nhập, nhân vật của mình |
| GET | `/admin/users?page=&limit=` | admin |
| PATCH | `/admin/users/:id` với `{"disabled": true}` | admin |

`GET /healthz` cho biết server và MongoDB có sống không.

## Quản lý tài khoản

```bash
npm run user -- set-role <tên> admin
npm run user -- reset-password <tên>
```

## Lưu ý khi viết tiếp

- Launcher đọc chữ trên mọi trang nó tải: thấy `OK200` thì mở trang đăng nhập, thấy `FAIL` thì mở `/startpage.php`. Không trang HTML nào được chứa hai chuỗi này.
- Launcher dùng Chromium 79, nên JavaScript và CSS của trang phải chạy được trên bản đó (ví dụ chưa có `?.`).
- Nếu game dùng socket TCP riêng, `captures/` sẽ không thấy. Khi đó cần viết thêm một server socket.

## Kiểm thử

Cần MongoDB đang chạy. Bộ test dùng database riêng và tự xóa khi xong.

```bash
npm test
```
