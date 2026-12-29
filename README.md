# Ultimate Tic Tac Toe

Chạy `npm start` bằng Node.js 20 trở lên. Service mặc định lắng nghe ở cổng 3006. Dùng biến `PORT` để đổi cổng.

Chạy `npm run dev` trong `uwu-game-client/client` rồi mở `/game/ultimate-tic-tac-toe`. Khi chạy service ở máy khác, đặt `ULTIMATE_TTT_SERVICE_ORIGIN` trong môi trường build/dev của Next.js.

Mỗi phòng có hai ghế X và O. Service lưu phòng trong bộ nhớ của một tiến trình và dọn phòng sau 12 giờ không hoạt động. Khởi động lại service sẽ kết thúc các phòng đang mở.

## Phòng chơi

Nhập tên để tạo phòng hoặc tham gia bằng mã hay liên kết mời. Chủ phòng giữ quân X. Thành viên thứ hai giữ quân O. Khán giả có thể theo dõi và trò chuyện kể cả khi cả hai ghế đã có người. Khi hai người chơi bấm **Sẵn sàng**, X đi trước. Sau khi kết thúc, cả hai bấm **Đấu lại** để bắt đầu ván mới trong cùng phòng.

Phòng lưu tối đa 100 tin chat gần nhất, kể cả giữa các ván. Client đồng bộ phòng mỗi giây và dùng token trong sessionStorage để giữ chỗ khi tải lại trang. Người chơi O rời phòng sẽ đưa bàn về sảnh chờ. Chủ phòng đóng phòng sẽ kết thúc phiên của mọi thành viên.

## Cấu trúc backend

- `src/main.js` khởi động HTTP server với cổng đọc từ `src/config/`.
- `src/rooms/` tiếp nhận yêu cầu HTTP và quản lý phòng, thành viên, lượt sẵn sàng và đấu lại.
- `src/game/game.engine.js` kiểm tra nước đi và xác định kết quả ván.
- `src/chat/` kiểm tra nội dung và tạo tin nhắn trong phòng.
- `test/` chứa các bài kiểm tra luật chơi và vòng đời phòng. Chạy bằng `npm test`.
