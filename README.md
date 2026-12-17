# Hệ thống đăng ký thi MOS – CLB thuộc ĐHBK Hà Nội

Website đăng ký thi Microsoft Office Specialist cho **sinh viên Bách khoa**: xem lịch thi với số slot còn lại theo thời gian thực, giữ chỗ, chuyển khoản VietQR, gửi biên lai, nhận phiếu dự thi PDF có mã QR. Trang quản trị cho phép **chỉnh slot tại chỗ**, duyệt thanh toán, chốt danh sách và **xuất Excel gửi IIG**, check-in ngày thi.

Công nghệ: Next.js 16 (App Router, Node.js) trên Vercel · Supabase (Postgres, Auth Microsoft, Storage, Realtime, pg_cron) · Resend (email) · SePay (webhook ngân hàng, tùy chọn).

## Tính năng

**Thí sinh**
- Đăng nhập bằng tài khoản Microsoft của trường; chỉ chấp nhận email thuộc tên miền cho phép (mặc định `sis.hust.edu.vn`, `hust.edu.vn`).
- Hồ sơ dự thi (họ tên, ngày sinh, CCCD/hộ chiếu, MSSV…), có đồng ý xử lý dữ liệu theo NĐ 13/2023. Họ tên/giấy tờ tự khóa khi đã có đăng ký chờ duyệt/xác nhận.
- Lịch thi có bộ lọc; số chỗ trống tự cập nhật (Supabase Realtime + hỏi lại máy chủ mỗi 15 giây).
- Giữ chỗ 15 phút (cấu hình được) kèm đồng hồ đếm ngược, mã VietQR đúng số tiền và nội dung `MOS <mã>`.
- Gửi ảnh biên lai (kiểm tra chữ ký tệp, tối đa 5 MB). Chỉ tự hủy được khi chưa thanh toán; **không có đổi ca**.
- Danh sách chờ: có chỗ trống thì người đầu hàng chờ được giữ chỗ tự động và nhận email.
- Phiếu dự thi PDF (tiếng Việt, mã QR ký HMAC). Email ở mọi bước + nhắc lịch thi trước 1 ngày.

**Quản trị** (`/admin`, 3 cấp: cộng tác viên → quản trị viên → quản trị cấp cao)
- **Ca thi & Slot**: sửa số slot ngay trong bảng (−1/+1/+5 hoặc gõ số), hoàn tác 10 giây, chỉnh hàng loạt có xem trước. Không giảm được dưới số chỗ đang chiếm; vượt sức chứa phòng cần quản trị cấp cao; hai admin cùng sửa thì người sau được báo.
- Tạo/sửa/nhân bản ca thi, mở/tạm khóa/đóng/hủy ca (hủy ca tự hủy đăng ký và gửi email).
- Duyệt biên lai (xem ảnh qua đường dẫn có kiểm quyền), từ chối kèm lý do; webhook SePay tự xác nhận khi tiền về đúng mã và đủ số tiền.
- **Chốt danh sách** → khóa toàn bộ đăng ký của ca (kể cả admin) → **xuất Excel** theo cột cấu hình được để gửi IIG. Mở khóa chỉ quản trị cấp cao.
- Đăng ký hộ, chuyển ca/hủy trong trường hợp đặc biệt (trước khi chốt), sửa hồ sơ thí sinh, ghi nhận hoàn phí.
- Check-in: quét QR bằng camera điện thoại (Chrome Android) hoặc nhập mã.
- Danh mục môn thi/phòng thi, cấu hình (thông tin CLB, tài khoản nhận tiền, thông báo, nội dung hướng dẫn, thời gian giữ chỗ, tên miền email), phân quyền, **nhật ký mọi thao tác**.

## Kiến trúc

```
Trình duyệt ──HTTPS──▶ Next.js trên Vercel ──Postgres (pooler 6543)──▶ Supabase Postgres
     ▲                    │  Server Actions / Route Handlers          (RLS + hàm SQL nghiệp vụ, pg_cron)
     └── Realtime ◀───────┼── Supabase Auth (Microsoft) · Storage (bucket receipts) 
                          └── Resend (email) · SePay webhook ──▶ /api/webhooks/payment
```

- **Mọi quy tắc nghiệp vụ nằm trong hàm SQL** (`supabase/migrations/…_functions.sql`): giữ chỗ khóa dòng ca thi (`FOR UPDATE`) nên không bao giờ vượt slot; thêm `CHECK (seats_taken <= capacity)` làm chốt chặn cuối. Đã kiểm thử: 1.000 yêu cầu đồng thời vào ca 30 slot → đúng 30 thành công.
- Server Next.js kết nối Postgres trực tiếp qua pooler và chạy truy vấn của người dùng với `set local role authenticated` + JWT claims – giống hệt khi gọi qua Supabase API, nên **RLS và kiểm tra quyền trong hàm SQL luôn áp dụng**. Người dùng chỉ được `SELECT` theo chính sách; không ai ghi trực tiếp vào bảng.
- Email dùng mẫu *transactional outbox*: hàm SQL ghi email vào bảng `email_outbox` trong cùng giao dịch; server gửi sau khi phản hồi (`after()`) và cron dọn phần còn lại.

## Demo nhanh bằng GitHub Codespaces (không cần cài gì)

Trên trang repo GitHub: **Code → Codespaces → Create codespace on main**. Lần đầu mất khoảng 3–5 phút để cài PostgreSQL, dựng dữ liệu mẫu và build; xong sẽ có cổng **3000** trong tab **PORTS**.

- Chế độ demo: đăng nhập chỉ cần gõ email (thí sinh: `…@sis.hust.edu.vn`; quản trị: `admin@hust.edu.vn` → `/admin`). Email không gửi thật.
- Chia sẻ link: tab PORTS → chuột phải cổng 3000 → **Port Visibility → Public**, rồi copy địa chỉ `https://…-3000.app.github.dev`.
- Codespace ngủ sau 30 phút không dùng; tài khoản cá nhân được miễn phí khoảng 60 giờ/tháng (máy 2 nhân). Không dùng để thu lệ phí thật.

## Chạy trên máy

Yêu cầu: Node.js 20+, PostgreSQL 15+ (chỉ cần các lệnh `initdb/pg_ctl/psql`, không cần Docker).

```bash
npm install
cp .env.example .env.local      # rồi sửa theo khối "phát triển" bên dưới
npm run db:local                 # tạo DB cục bộ cổng 54329 + migration + dữ liệu mẫu
npm run dev                      # http://localhost:3000
```

`.env.local` cho máy cá nhân:

```
DATABASE_URL=postgres://postgres@127.0.0.1:54329/mos
APP_URL=http://localhost:3000
AUTH_MODE=dev
DEV_LOGIN_SECRET=chuoi-bat-ky-dai-it-nhat-32-ky-tu-0123456789
STORAGE_DRIVER=local
EMAIL_DRIVER=log
QR_HMAC_SECRET=chuoi-bat-ky-dai-it-nhat-32-ky-tu-abcdefghij
PAYMENT_WEBHOOK_API_KEY=test-webhook-key
CRON_SECRET=test-cron-secret
```

`AUTH_MODE=dev` hiện form đăng nhập giả lập (chỉ nhập email). Đăng nhập `admin@hust.edu.vn` để vào trang quản trị (dữ liệu mẫu đặt email này làm quản trị cấp cao). Email được ghi vào `.data/outbox.jsonl`, biên lai lưu ở `.data/uploads/`. Chế độ dev **tự chặn** khi `VERCEL_ENV=production`.

Nếu dùng Supabase CLI thay cho Postgres cục bộ: `supabase start` rồi `supabase db reset` (tự chạy migration và `seed.sql`), đặt `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres`.

### Kiểm thử

```bash
npm run test:unit   # hàm tiện ích, email, Excel, PDF
npm run test:db     # 38 test nghiệp vụ trên Postgres thật (đồng thời, RLS, chốt danh sách, danh sách chờ, webhook…)
npm run test:e2e    # build + 23 kịch bản trình duyệt (Playwright; CHROME_PATH nếu Chrome không ở /usr/bin/google-chrome)
npx playwright test -c playwright.auth.config.ts   # đăng nhập bằng mã email với Supabase Auth giả lập
npm run lint && npm run typecheck
```

## Triển khai

### 1. Supabase

1. Tạo project, region **Southeast Asia (Singapore)**.
2. Chạy migration (chọn một cách):
   - Supabase CLI: `supabase link --project-ref <ref>` rồi `supabase db push`.
   - Hoặc mở **SQL Editor**, chạy lần lượt **4 file** trong `supabase/migrations/` (theo thứ tự tên).
   
   **Không** chạy `supabase/seed.sql` trên production (đó là dữ liệu mẫu). Môn thi, phòng thi, ca thi tạo trong trang quản trị.
3. Đặt email quản trị cấp cao đầu tiên (người này đăng nhập lần đầu sẽ tự có quyền):
   ```sql
   update settings set value = '["chu.nhiem@sis.hust.edu.vn"]' where key = 'bootstrap_super_admins';
   ```
4. **pg_cron** (trả slot giữ chỗ quá hạn mỗi phút): bật extension `pg_cron` trong *Database → Extensions* (hoặc *Integrations → Cron*), rồi:
   ```sql
   select cron.schedule('mos-expire-holds', '* * * * *', 'select public.expire_holds()');
   ```
   (Migration tự làm bước này nếu pg_cron đã bật sẵn.) Ngay cả khi cron chậm, giữ chỗ quá hạn vẫn được trả lại ngay lúc có người khác đăng ký.
5. *(Khuyến nghị)* Gửi email nhanh hơn: bật thêm `pg_net` và gọi endpoint gửi email mỗi phút:
   ```sql
   select cron.schedule('mos-send-mail', '* * * * *', $$
     select net.http_get(url := 'https://<APP_URL>/api/cron/minute',
                         headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'))
   $$);
   ```
6. Kiểm tra: *Storage* có bucket `receipts` ở chế độ **private**; *Database → Publications → supabase_realtime* có bảng `sessions`.
7. Kiểm tra nhanh RLS (SQL Editor) – kết quả phải là lỗi `permission denied`:
   ```sql
   begin; set local role authenticated; update sessions set capacity = 999; rollback;
   ```

### 2. Đăng nhập bằng email trường + mật khẩu (mặc định, `LOGIN_METHODS=password`)

Không cần SMTP. Sinh viên tự tạo tài khoản bằng email trường (chỉ nhận tên miền cho phép) và mật khẩu ≥ 8 ký tự.

1. Supabase → *Authentication → Sign In / Providers → Email*: bật **Email**, **tắt "Confirm email"** (nếu bật, Supabase sẽ cố gửi email xác nhận và người dùng không đăng nhập được khi chưa có SMTP).
2. *Authentication → URL Configuration*: **Site URL** = APP_URL.

Chống dùng email của người khác (vì không xác minh hộp thư):
- Hồ sơ yêu cầu MSSV + CCCD/CMND và cam kết thông tin; danh sách gửi IIG đối chiếu CCCD tại phòng thi.
- **Quản trị → Tài khoản thí sinh**:
  - *Cấp mật khẩu tạm* cho người quên mật khẩu (sau khi kiểm tra thẻ SV); thí sinh đổi lại ở trang Hồ sơ.
  - *Thu hồi tài khoản* khi chủ thật của email xuất trình thẻ SV: xóa tài khoản và hồ sơ (ghi nhật ký), chủ thật tạo lại được ngay. Không thu hồi được tài khoản đã có đăng ký chờ duyệt/đã thanh toán – hủy/hoàn những đăng ký đó trước.
  - *Tài khoản nghi vấn*: các địa chỉ IP tạo từ 3 tài khoản trở lên.

### 2a. (Tùy chọn) Đăng nhập bằng mã gửi về email trường (`LOGIN_METHODS` có `email`)

Sinh viên nhập email trường → nhận mã (kèm link) → nhập mã là vào. Hệ thống chỉ gửi mã cho email thuộc tên miền cho phép.

1. **SMTP riêng (bắt buộc)**: dịch vụ gửi mặc định của Supabase chỉ gửi tới thành viên team project và rất ít email/giờ. Supabase → *Authentication → Emails → SMTP Settings* → bật **Custom SMTP**. Cách đơn giản cho CLB là Gmail của CLB:
   - Bật xác minh 2 bước cho Gmail, tạo **App password** tại myaccount.google.com/apppasswords.
   - Host `smtp.gmail.com`, Port `465`, Username = địa chỉ Gmail, Password = app password (16 ký tự), Sender email = địa chỉ Gmail, Sender name = tên CLB.
2. *Authentication → Emails → Templates*: sửa cả **Confirm signup** và **Magic Link** để email có mã, ví dụ:
   - Subject: `Mã đăng nhập Đăng ký thi MOS`
   - Body: `<h2>Mã đăng nhập: {{ .Token }}</h2><p>Nhập mã này trên trang đăng nhập, hoặc <a href="{{ .ConfirmationURL }}">bấm vào đây để đăng nhập</a>. Mã có hiệu lực 1 giờ.</p>`
3. *Authentication → Rate Limits*: tăng **Rate limit for sending emails** (mặc định 30/giờ) lên khoảng 100–200 vào đợt mở đăng ký.
4. *Authentication → URL Configuration*: Redirect URLs có `https://<APP_URL>/auth/callback`.

### 2b. Đăng nhập Microsoft (Azure / Entra ID, `LOGIN_METHODS` có `microsoft`)

1. Tạo *App registration* (Microsoft Entra ID). Redirect URI (Web): `https://<project-ref>.supabase.co/auth/v1/callback`. Tạo *client secret*.
   - Nếu được bộ phận CNTT của trường cho phép, đăng ký app **trong tenant HUST** và điền *Azure Tenant URL* = `https://login.microsoftonline.com/<tenant-id>` để chỉ tài khoản trường đăng nhập được.
   - Nếu không, đăng ký app đa tổ chức; hệ thống vẫn chặn mọi email ngoài tên miền cho phép (kiểm tra ở cả server và cơ sở dữ liệu).
2. Supabase → *Authentication → Providers → Azure*: bật, điền Client ID, Secret (và Tenant URL nếu có). Làm theo hướng dẫn "Login with Azure" của Supabase về claim email.
3. *Authentication → URL Configuration*: **Site URL** = APP_URL; thêm Redirect URL `https://<APP_URL>/auth/callback`.

### 3. Vercel

1. Đẩy mã nguồn lên GitHub, *Import Project* trên Vercel (framework Next.js, giữ mặc định).
2. Khai báo biến môi trường theo `.env.example`:
   - `DATABASE_URL`: Supabase → *Connect* → **Transaction pooler** (cổng **6543**).
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon/publishable key), `SUPABASE_SERVICE_ROLE_KEY` (service_role/secret key – **chỉ** đặt ở Vercel, không bao giờ đưa vào mã phía trình duyệt).
   - `LOGIN_METHODS`: `password` (mặc định, không cần đặt), có thể thêm `email` và/hoặc `microsoft`, ví dụ `password,microsoft`.
   - `APP_URL`, `QR_HMAC_SECRET` (`openssl rand -hex 32`), `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `PAYMENT_WEBHOOK_API_KEY` (nếu dùng SePay).
   - **Không** đặt `AUTH_MODE=dev` trên Vercel.
3. `vercel.json` đặt máy chủ ở Singapore (`sin1`, gần Supabase) và cron hằng ngày 18:00 giờ VN gửi email nhắc thi ngày mai.
4. Lưu ý gói: Vercel **Hobby** chỉ dành cho dự án cá nhân phi thương mại; vì có thu lệ phí, CLB nên cân nhắc gói **Pro** (cũng cho phép cron mỗi phút).

### 4. Email (Resend)

Xác minh tên miền gửi trên Resend (thêm bản ghi DNS), đặt `EMAIL_FROM` dùng tên miền đó. Không có tên miền riêng thì có thể dùng tên miền phụ của CLB.

### 5. Tự xác nhận chuyển khoản (SePay – tùy chọn)

Liên kết tài khoản ngân hàng nhận lệ phí với SePay → *Webhooks* → thêm URL `https://<APP_URL>/api/webhooks/payment`, kiểu xác thực **API Key** = giá trị `PAYMENT_WEBHOOK_API_KEY`. Giao dịch có nội dung chứa `MOS <mã>` và đủ số tiền sẽ tự xác nhận; giao dịch lệch tiền/không có mã hiện ở *Duyệt thanh toán → Giao dịch chưa khớp*. Không dùng SePay thì admin duyệt biên lai thủ công.

### 6. Sau khi triển khai

Đăng nhập bằng email đã đặt ở bước 1.3 → `/admin`:
1. **Cấu hình**: tên CLB, liên hệ, tài khoản nhận lệ phí (mã BIN 6 số của ngân hàng), thông báo trang chủ, cột Excel theo mẫu IIG.
2. **Môn thi & phòng**: nhập môn với **lệ phí chính thức** và sức chứa từng phòng.
3. **Tài khoản quản trị**: cấp quyền cho ban tổ chức (họ cần đăng nhập một lần trước).
4. **Ca thi & Slot** → *Tạo ca thi* → *Mở đăng ký*.

## Quy trình một đợt thi

1. Tạo ca (nháp) → kiểm tra → **Mở đăng ký**.
2. Theo dõi slot, tăng/giảm ngay trên bảng; xử lý **Duyệt thanh toán** hằng ngày.
3. Hết hạn đăng ký → **Đóng đăng ký**; xử lý hết đăng ký giữ chỗ/chờ duyệt.
4. **Chốt danh sách** → **Xuất Excel** → gửi IIG. Từ đây mọi thay đổi theo quy định của IIG.
5. Ngày thi: cộng tác viên mở **Check-in** trên điện thoại, quét QR, đối chiếu CCCD bản gốc.

## Cấu trúc thư mục

```
supabase/migrations/   schema, hàm nghiệp vụ, RLS + quyền + cấu hình mặc định
supabase/seed.sql      dữ liệu mẫu (chỉ dev)
supabase/local/        giả lập auth của Supabase cho Postgres thường (chỉ dev/test)
src/app/(site)/        trang thí sinh: lịch thi, đăng ký, hồ sơ, đăng ký của tôi, hướng dẫn
src/app/admin/         trang quản trị + server actions
src/app/api/           availability, phiếu dự thi PDF, xuất Excel, biên lai, webhook, cron
src/lib/               db (RLS theo người dùng), auth, email, storage, PDF, Excel, định dạng giờ VN
tests/db, tests/e2e    kiểm thử cơ sở dữ liệu và trình duyệt
```

## Ghi chú vận hành & giới hạn

- Thêm migration mới: sau khi tạo hàm mới nhớ `revoke execute … from public, anon, authenticated` rồi chỉ `grant` cho đúng vai trò (Supabase mặc định cấp quyền gọi hàm cho mọi người).
- Chưa có giới hạn tần suất (rate limit) ở tầng ứng dụng; khi mở đăng ký đông người, bật **Vercel Firewall / BotID** cho trang đăng ký nếu thấy bị spam.
- Logo trong header là ký hiệu tạm; thay bằng logo chính thức của Trường/CLB trong `src/components/brand.tsx` (đặt tệp ở `public/brand/`). Mã màu đỏ tạm ở `src/app/globals.css`.
- Font Be Vietnam Pro (SIL Open Font License) đóng gói sẵn trong `src/assets/fonts/`.

## Tự kiểm tra sau khi triển khai

Mở `https://<APP_URL>/api/health?key=<CRON_SECRET>`: trang báo biến môi trường, kết nối cơ sở dữ liệu, migration và phân quyền có đúng không (không hiện mật khẩu hay khóa). `"ok": true` là cấu hình đã đúng.
