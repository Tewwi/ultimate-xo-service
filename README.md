# Ultimate Tic Tac Toe

Service dùng TypeScript. NestJS chạy trên Node.js 22, mặc định ở cổng 3006. Cloudflare Worker dùng SQLite Durable Object cho mỗi mã phòng. Hai runtime dùng chung luật chơi, vòng đời phòng và hợp đồng xác thực.

Chủ phòng giữ ghế X, người chơi thứ hai giữ ghế O và các thành viên khác có thể vào xem. Hai người chơi cùng sẵn sàng để bắt đầu và cùng bỏ phiếu để đấu lại. Client đồng bộ bàn cờ mỗi giây. Phòng hết hạn sau 12 giờ kể từ lần hoạt động cuối. NestJS local giữ phòng trong bộ nhớ, còn Worker giữ phòng trong Durable Object qua các lần khởi động lại.

## Chạy local với Chat NestJS

1. Trong Ultimate XO, chạy `npm ci`. Đặt `CHAT_SHARED_SECRET` thành một secret riêng cho game, dài ít nhất 32 ký tự ASCII in được và không chứa khoảng trắng. Đặt `CHAT_INTERNAL_ORIGIN` nếu địa chỉ Chat từ phía Ultimate XO khác `http://127.0.0.1:3002`. Chạy `npm run dev`.
2. Thêm mục sau vào mảng `GAMES_JSON` của [Chat Service](../uwu-chat-service/README.md) rồi khởi động Chat. Thay giá trị mẫu bằng cùng secret. Dùng địa chỉ mà tiến trình Chat có thể truy cập cho `membershipUrl`. Khi Chat chạy trong Docker và game chạy trên máy host, dùng `host.docker.internal` nếu môi trường Docker hỗ trợ tên này.

   ```json
   {
     "gameKey": "uwu-ultimate-xo",
     "issuer": "uwu-ultimate-xo",
     "membershipUrl": "http://127.0.0.1:3006/internal/chat/membership",
     "sharedSecret": "<CHAT_SHARED_SECRET>"
   }
   ```

3. Đặt `NEXT_PUBLIC_ULTIMATE_TTT_LOCAL=true` trong `uwu-game-client/client/.env.local`. Chạy `npm run dev` trong thư mục client rồi mở `/game/ultimate-tic-tac-toe`. Client gọi trực tiếp game ở cổng 3006 và Chat ở cổng 3002. Dùng `NEXT_PUBLIC_ULTIMATE_TTT_API_ORIGIN` và `NEXT_PUBLIC_ULTIMATE_TTT_CHAT_ORIGIN` nếu cần đổi địa chỉ. Đặt `CORS_ORIGINS` của game và Chat theo origin của frontend nếu chạy frontend ngoài các origin local mặc định.

`POST /rooms/:code/chat-ticket` nhận Bearer token của thành viên và trả `ticket`, `expiresAt`, `chatRoomId`. Chat Service xác minh membership, gửi/nhận tin, quản lý lịch sử và cung cấp tìm GIF. Khi rời hoặc đóng phòng, Ultimate XO ghi sự kiện thu hồi rồi gửi callback cho Chat. Ở môi trường local, vòng đời phòng và hàng đợi callback gắn với tiến trình NestJS.

## Cloudflare

1. Chạy `npm ci`, `npm run build:worker` và `npm run test:worker`. Chat Worker `uwu-chat-worker` cần tồn tại trên cùng tài khoản Cloudflare để binding `CHAT` hoạt động.
2. Deploy Ultimate XO bằng `npm run deploy:worker`. Đặt secret bằng `npm exec -- wrangler secret put CHAT_SHARED_SECRET`. Dùng secret riêng cho Cloudflare.
3. Thêm cấu hình game vào `GAMES_JSON` của Chat Worker, giữ các mục game khác. Dùng secret cùng giá trị và đặt `membershipUrl` thành URL trực tiếp của Ultimate XO Worker, ví dụ `https://uwu-ultimate-xo-worker.<subdomain>.workers.dev/internal/chat/membership`. Đường dẫn này xác thực bằng bearer secret theo hợp đồng Chat Service.
4. Deploy Cloudflare Gateway có binding `ULTIMATE_XO`. Kiểm tra `GET /api/ultimate-tic-tac-toe/health/ready`. Client mặc định dùng `https://uwu-game-gateway.uwu-service.workers.dev` cho API game, WebSocket chat và GIF. Nếu gateway có URL khác, đặt `NEXT_PUBLIC_ULTIMATE_TTT_API_ORIGIN` khi build/deploy client. Đưa origin của client vào danh sách CORS của gateway và Chat Worker.
5. Tạo phòng, mở một phiên khác để tham gia, gửi tin và tải lại trang để kiểm tra lịch sử. Rời hoặc đóng phòng để xác nhận Chat ngắt các socket tương ứng. Nếu log Worker có `Chat revocation rejected` hoặc `Chat revocation exceeded retry window`, dùng event ID để tra lại sự kiện trong `room-slot.jobs` của Durable Object và đối chiếu cấu hình hoặc lỗi phản hồi ở phía Chat. Các sự kiện đó được giữ với `nextAt: null`.

Để chạy Worker local, đặt secret trong `.dev.vars` và chạy `npm run dev:worker` ở cổng 8786. Chạy Chat Worker local cùng phiên phát triển và cấu hình membership trỏ đến cổng 8786. Dùng Cloudflare Gateway local hoặc gọi HTTP trực tiếp vào game Worker trong lúc kiểm tra.

Phòng và tin nhắn đang nằm trong RAM của phiên bản JavaScript cũ sẽ kết thúc khi chuyển phiên bản. Hãy tạo phòng mới khi chuyển.

## Kiểm tra

| Lệnh | Kiểm tra |
| --- | --- |
| `npm run build` | Biên dịch NestJS để chạy với `npm start` |
| `npm test` | Luật chơi, vòng đời phòng, hợp đồng chat và retry callback |
| `npm run build:worker` | Sinh type Cloudflare, kiểm tra kiểu và đóng gói thử |
| `npm run test:worker` | Kiểm tra chạy thật trên Workerd với binding Chat mô phỏng |
