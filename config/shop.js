/**
 * ============================================================================
 * CẤU HÌNH HỆ THỐNG CỬA HÀNG THỊT BÒ (CHẠY THẬT - PRODUCTION)
 * ============================================================================
 * Để chạy Online đồng bộ giữa điện thoại Khách hàng và Chủ cửa hàng:
 *   1. Chạy file supabase/schema.sql trong Supabase SQL Editor.
 *   2. Tạo tài khoản Email & Mật khẩu cho Chủ shop trong Supabase Authentication
 *      và thêm User UID vào bảng shop_admins.
 *   3. Dán Project URL và Anon Key vào mục `supabase` bên dưới.
 */
window.SHOP_CONFIG = {
  // 1. Kết nối Supabase Online (bắt buộc để khách & chủ shop dùng chung trên nhiều điện thoại)
  supabase: {
    url: "https://klrqgczavazyiupyfmvh.supabase.co",
    anonKey: "sb_publishable_T0U5lQSSVhNZSwhF0y3bxw_9GbZrtnq",
    storageBucket: "beef-images",
  },

  // 2. Thông tin mặc định ban đầu (sau khi đăng nhập /admin, Chủ shop có thể tự sửa ngay trên app)
  shopName: "Thịt Bò Tươi Hương Mơ",
  tagline: "Ngã tư Quỹ Nhất • Bò tươi mổ sáng mỗi ngày • Thái theo yêu cầu",
  phone: "0982649485",
  zaloUrl: "https://zalo.me/0982649485",
  address: "Ngã tư Quỹ Nhất",
  openHours: "05:30 - 19:00 hằng ngày",

  // 3. Ngân hàng nhận chuyển khoản VietQR (sửa được ngay trong tab Cài đặt của Chủ shop)
  bank: {
    bankId: "MB",
    accountNo: "",
    accountName: "",
    template: "compact2",
  },

  // 4. Các tùy chọn đặt hàng thịt bò
  quickWeights: [0.5, 1, 1.5, 2],
  prepStyles: [
    "Thái lát ăn lẩu",
    "Thái mỏng xào",
    "Cắt miếng kho / hầm",
    "Cắt dày làm bít tết",
    "Xay nhuyễn",
    "Để nguyên tảng",
  ],
  deliverySlots: [
    "Sáng sớm (05:00 - 09:00)",
    "Buổi sáng (09:00 - 11:30)",
    "Buổi trưa (11:30 - 14:00)",
    "Buổi chiều (14:00 - 18:30)",
  ],
  categories: [
    "Tất cả",
    "Thịt tươi",
    "Bắp & Gân",
    "Ba chỉ & Lẩu",
    "Xương & Bò viên",
  ],
};
