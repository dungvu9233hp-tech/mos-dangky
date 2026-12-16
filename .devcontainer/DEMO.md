# Demo trên GitHub Codespaces

Website đang được dựng tự động (lần đầu khoảng 3–5 phút). Khi xong, tab **PORTS** có cổng **3000** – bấm biểu tượng quả cầu để mở.

- Đây là **chế độ demo**: đăng nhập chỉ cần gõ email, không cần mật khẩu; email không gửi thật (xem trong `.data/server.log`).
- **Thí sinh**: đăng nhập bằng email bất kỳ dạng `ten.mssv@sis.hust.edu.vn`.
- **Quản trị**: đăng nhập `admin@hust.edu.vn` rồi vào `/admin`.
- Gửi link cho người khác: tab PORTS → chuột phải cổng 3000 → **Port Visibility → Public** (script đã thử tự làm), rồi copy link.
- Muốn xóa dữ liệu demo và làm lại: chạy `scripts/db-local.sh reset` trong Terminal.
- Codespace tự ngủ sau 30 phút không dùng; mở lại thì website tự chạy lại.

Không dùng chế độ này để thu lệ phí thật – xem README để triển khai lên Vercel + Supabase.
