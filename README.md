# App Đặt Thịt Bò Cá Nhân (Quét Mã QR + Cài Thành App PWA)

Ứng dụng web đặt thịt bò tươi sạch hoàn chỉnh, **dễ dùng — dễ chỉnh sửa**, **tách biệt hoàn toàn tài khoản Chủ cửa hàng và Khách hàng**, hỗ trợ cài thành App trên màn hình chính điện thoại (iPhone & Android).

---

## 1. Cấu trúc dự án

```text
web beef/
├── index.html               # App Khách hàng (quét mã QR vào thẳng đây — không hiển thị lối vào Admin)
├── admin.html               # App Chủ cửa hàng (đăng nhập riêng: đơn cao điểm, doanh thu, giá & ảnh, QR, cài đặt)
├── manifest.json            # Cấu hình cài App (PWA) cho Khách hàng
├── manifest-admin.json      # Cấu hình cài App (PWA) riêng cho Chủ cửa hàng
├── sw.js                    # Service Worker chuẩn PWA (Network-First)
├── vercel.json              # Cấu hình triển khai Vercel (hỗ trợ link /admin gọn đẹp)
├── netlify.toml             # Cấu hình triển khai Netlify (hỗ trợ link /admin gọn đẹp)
├── config/
│   └── shop.js              # Cấu hình mặc định & khóa kết nối Supabase
├── css/
│   └── styles.css           # Giao diện tối ưu mobile & trạng thái đơn hàng
├── js/
│   ├── utils.js             # Định dạng tiền VNĐ, số kg, VietQR, băm mật khẩu SHA-256, xuất Excel (.CSV)
│   ├── imageUtils.js        # Tự động nén ảnh thịt bò chụp từ điện thoại trước khi lưu
│   ├── data.js              # Quản lý dữ liệu (Local Mode test ngay / Supabase Online Realtime + Auth)
│   ├── pwa.js               # Nút "Cài App" & hộp thoại hướng dẫn cài trên iPhone / Android / Zalo
│   ├── customer.js          # Logic App Khách hàng (tạo tài khoản, chọn kg, đặt lại đơn, hủy đơn mới)
│   ├── admin.js             # Logic App Chủ cửa hàng (list cao điểm, copy giao hàng, cân thực tế, doanh thu, cài đặt)
│   └── qrious.min.js        # Bộ tạo mã QR tích hợp sẵn (chạy cả khi mất mạng)
├── assets/
│   ├── icons/               # Biểu tượng App riêng cho Khách hàng & Chủ cửa hàng (192px & 512px)
│   └── images/              # Ảnh nền dự phòng khi món chưa tải ảnh chụp thực tế
└── supabase/
    └── schema.sql           # CSDL Supabase hoàn chỉnh + phân quyền RLS tách biệt Chủ shop & Khách hàng
```

---

## 2. Cơ chế tách biệt Tài khoản Chủ cửa hàng & Khách hàng

| Đối tượng | Đường dẫn | Cách đăng nhập | Quyền hạn |
| :--- | :--- | :--- | :--- |
| **Khách hàng** | `/` (`index.html`) | Tạo tài khoản nhanh bằng **Tên + SĐT + Địa chỉ** (tùy chọn mã PIN) | Xem thực đơn, đặt thịt theo kg, xem/đặt lại/hủy đơn mới của mình. **Không thấy** trang quản trị, không xem được doanh thu hay đơn người khác. |
| **Chủ cửa hàng** | `/admin` (`admin.html`) | Đăng nhập **tài khoản riêng** (không có mật khẩu mẫu):<br>• Khi chưa gắn Supabase: Chủ shop tự tạo tài khoản & mật khẩu riêng ở lần mở đầu tiên.<br>• Khi chạy Online Supabase: Email & Mật khẩu **Supabase Auth** thuộc bảng `shop_admins` (bảo mật RLS + RPC chống xem trộm đơn/doanh thu và chống sửa giá). | Toàn quyền xem danh sách đơn giờ cao điểm, tổng số kg cần chuẩn bị, cân thực tế, xem doanh thu, chỉnh giá & chụp ảnh thật, tạo mã QR và đổi thông tin cửa hàng. |

---

## 3. Cách đưa lên mạng miễn phí để dùng thật & Cài thành App trên điện thoại (3 bước)

### Bước 1: Tạo cơ sở dữ liệu & tài khoản Chủ cửa hàng trên Supabase (Miễn phí)
1. Đăng ký tài khoản miễn phí tại https://supabase.com → bấm **New Project**.
2. Vào **SQL Editor** → mở file `supabase/schema.sql`, dán toàn bộ nội dung và bấm **Run**.
3. Tạo **tài khoản riêng cho Chủ cửa hàng**:
   - Vào **Authentication → Users → Add user → Create new user**.
   - Nhập Email & Mật khẩu riêng của bạn (chỉ mình chủ shop biết).
   - Copy **User UID** vừa tạo, vào **SQL Editor** chạy lệnh:
     ```sql
     INSERT INTO public.shop_admins (user_id, display_name)
     VALUES ('DÁN_USER_UID_VÀO_ĐÂY', 'Chủ cửa hàng Thịt Bò');
     ```
4. Vào **Project Settings → API**, copy `Project URL` và `anon public key` dán vào mục `supabase` trong `config/shop.js`.

### Bước 2: Đưa web lên mạng miễn phí (Vercel hoặc Netlify)
- **Cách nhanh nhất (Netlify Drop):** Mở https://app.netlify.com/drop → kéo thả cả thư mục `web beef` vào → có ngay link `https://...netlify.app`!
- **Hoặc Vercel:** Đẩy thư mục lên GitHub rồi import tại https://vercel.com → tự động cấp link `https://...vercel.app`.

### Bước 3: Cài thành App & In mã QR
- **Chủ cửa hàng:** Mở `https://<link-của-bạn>/admin` trên điện thoại → đăng nhập → bấm **⬇ Cài App** để đưa biểu tượng *QL Thịt Bò* ra màn hình chính → vào tab **Mã QR** tải ảnh Poster QR về in dán quầy.
- **Khách hàng:** Quét mã QR → tạo tài khoản (Tên, SĐT, Địa chỉ) → bấm **⬇ Cài App** để lần sau mở đặt thịt ngay trên màn hình chính!
