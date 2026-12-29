# Ultimate Tic Tac Toe

Chạy `npm start` bằng Node.js 20 trở lên. Service mặc định lắng nghe ở cổng 3006. Dùng biến `PORT` để đổi cổng.

Chạy `npm run dev` trong `uwu-game-client/client` rồi mở `/game/ultimate-tic-tac-toe`. Khi chạy service ở máy khác, đặt `ULTIMATE_TTT_SERVICE_ORIGIN` trong môi trường build/dev của Next.js.

Mỗi phòng có hai ghế X và O. Service lưu phòng trong bộ nhớ của một tiến trình và dọn phòng sau 12 giờ không hoạt động. Khởi động lại service sẽ kết thúc các phòng đang mở.
