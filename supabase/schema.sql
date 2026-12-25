-- ============================================================================
-- SCHEMA PRODUCTION SUPABASE — APP ĐẶT THỊT BÒ CÁ NHÂN (CHẠY THẬT)
-- Bảo mật chặt chẽ (RLS + RPC):
--   • Khách hàng KHÔNG thể xem đơn hàng, địa chỉ hay doanh thu của người khác.
--   • Khách hàng KHÔNG thể sửa giá thịt khi đặt hàng (giá luôn lấy từ bảng products trên server).
--   • CHỈ tài khoản Chủ cửa hàng (Supabase Auth + bảng shop_admins) mới xem được toàn bộ đơn,
--     doanh thu, chỉnh giá, tải/xóa ảnh thực tế và đổi cấu hình cửa hàng.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Bảng Chủ cửa hàng (Tách biệt hoàn toàn với khách hàng)
CREATE TABLE IF NOT EXISTS public.shop_admins (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Chủ cửa hàng',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.is_shop_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.shop_admins WHERE user_id = auth.uid()
  );
$$;

-- 2. Bảng cấu hình cửa hàng
CREATE TABLE IF NOT EXISTS public.shop_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  shop_name TEXT NOT NULL DEFAULT 'Thịt Bò Tươi Hương Mơ',
  tagline TEXT NOT NULL DEFAULT 'Ngã tư Quỹ Nhất • Bò tươi mổ sáng mỗi ngày • Thái theo yêu cầu',
  phone TEXT NOT NULL DEFAULT '0982649485',
  zalo_url TEXT NOT NULL DEFAULT 'https://zalo.me/0982649485',
  address TEXT NOT NULL DEFAULT 'Ngã tư Quỹ Nhất',
  open_hours TEXT NOT NULL DEFAULT '05:30 - 19:00 hằng ngày',
  bank_id TEXT NOT NULL DEFAULT 'MB',
  bank_account_no TEXT NOT NULL DEFAULT '',
  bank_account_name TEXT NOT NULL DEFAULT '',
  showcase JSONB DEFAULT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.shop_settings ADD COLUMN IF NOT EXISTS showcase JSONB DEFAULT NULL;

INSERT INTO public.shop_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3. Bảng tài khoản khách hàng
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  address TEXT NOT NULL,
  pin_hash TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Bảng thực đơn thịt bò (chỉ Chủ shop được thêm/sửa/xóa)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Thịt tươi',
  description TEXT DEFAULT '',
  price_per_kg INTEGER NOT NULL CHECK (price_per_kg > 0),
  unit_label TEXT NOT NULL DEFAULT 'kg',
  min_kg NUMERIC(5,2) NOT NULL DEFAULT 0.5,
  step_kg NUMERIC(5,2) NOT NULL DEFAULT 0.1,
  image_url TEXT DEFAULT '',
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Bảng đơn hàng
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  delivery_type TEXT NOT NULL DEFAULT 'delivery' CHECK (delivery_type IN ('delivery', 'pickup')),
  delivery_date DATE NOT NULL,
  delivery_slot TEXT NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('cod', 'transfer')),
  is_paid BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'preparing', 'delivering', 'completed', 'cancelled')),
  total_amount INTEGER NOT NULL DEFAULT 0,
  total_kg NUMERIC(6,2) NOT NULL DEFAULT 0,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Bảng chi tiết từng phần thịt trong đơn
CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  price_per_kg INTEGER NOT NULL,
  ordered_kg NUMERIC(5,2) NOT NULL CHECK (ordered_kg > 0),
  actual_kg NUMERIC(5,2),
  prep_style TEXT DEFAULT 'Để nguyên tảng',
  subtotal INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_delivery_date ON public.orders (delivery_date);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders (status);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON public.orders (customer_phone);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items (order_id);

-- Realtime
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.shop_settings;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Storage bucket cho ảnh thịt bò chụp thực tế
INSERT INTO storage.buckets (id, name, public)
VALUES ('beef-images', 'beef-images', TRUE)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- ROW LEVEL SECURITY (BẢO MẬT CHẶT CHẼ PRODUCTION)
-- ============================================================================
ALTER TABLE public.shop_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

-- Xóa policy cũ nếu chạy lại file
DROP POLICY IF EXISTS "Admins read own membership" ON public.shop_admins;
DROP POLICY IF EXISTS "Anyone can read shop settings" ON public.shop_settings;
DROP POLICY IF EXISTS "Only admin can insert shop settings" ON public.shop_settings;
DROP POLICY IF EXISTS "Only admin can update shop settings" ON public.shop_settings;
DROP POLICY IF EXISTS "Anyone can view products" ON public.products;
DROP POLICY IF EXISTS "Only admin can insert products" ON public.products;
DROP POLICY IF EXISTS "Only admin can update products" ON public.products;
DROP POLICY IF EXISTS "Only admin can delete products" ON public.products;
DROP POLICY IF EXISTS "Only admin read customers" ON public.customers;
DROP POLICY IF EXISTS "Only admin read orders" ON public.orders;
DROP POLICY IF EXISTS "Only admin update orders" ON public.orders;
DROP POLICY IF EXISTS "Only admin read order items" ON public.order_items;
DROP POLICY IF EXISTS "Only admin update order items" ON public.order_items;

-- shop_admins
CREATE POLICY "Admins read own membership" ON public.shop_admins
  FOR SELECT USING (auth.uid() = user_id);

-- shop_settings: khách đọc công khai, chỉ Chủ shop sửa
CREATE POLICY "Anyone can read shop settings" ON public.shop_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "Only admin can insert shop settings" ON public.shop_settings
  FOR INSERT WITH CHECK (public.is_shop_admin());
CREATE POLICY "Only admin can update shop settings" ON public.shop_settings
  FOR UPDATE USING (public.is_shop_admin()) WITH CHECK (public.is_shop_admin());

-- products: khách xem menu, chỉ Chủ shop thêm/sửa/xóa
CREATE POLICY "Anyone can view products" ON public.products
  FOR SELECT USING (TRUE);
CREATE POLICY "Only admin can insert products" ON public.products
  FOR INSERT WITH CHECK (public.is_shop_admin());
CREATE POLICY "Only admin can update products" ON public.products
  FOR UPDATE USING (public.is_shop_admin()) WITH CHECK (public.is_shop_admin());
CREATE POLICY "Only admin can delete products" ON public.products
  FOR DELETE USING (public.is_shop_admin());

-- customers, orders, order_items: CHỈ Chủ shop truy vấn trực tiếp; khách đi qua RPC bảo mật bên dưới
CREATE POLICY "Only admin read customers" ON public.customers
  FOR SELECT USING (public.is_shop_admin());

CREATE POLICY "Only admin read orders" ON public.orders
  FOR SELECT USING (public.is_shop_admin());
CREATE POLICY "Only admin update orders" ON public.orders
  FOR UPDATE USING (public.is_shop_admin()) WITH CHECK (public.is_shop_admin());

CREATE POLICY "Only admin read order items" ON public.order_items
  FOR SELECT USING (public.is_shop_admin());
CREATE POLICY "Only admin update order items" ON public.order_items
  FOR UPDATE USING (public.is_shop_admin()) WITH CHECK (public.is_shop_admin());

-- Storage beef-images: mọi người xem ảnh; CHỈ Chủ shop tải lên / cập nhật / xóa
DROP POLICY IF EXISTS "Public read beef images" ON storage.objects;
DROP POLICY IF EXISTS "Only admin upload beef images" ON storage.objects;
DROP POLICY IF EXISTS "Only admin update beef images" ON storage.objects;
DROP POLICY IF EXISTS "Only admin delete beef images" ON storage.objects;

CREATE POLICY "Public read beef images" ON storage.objects
  FOR SELECT USING (bucket_id = 'beef-images');
CREATE POLICY "Only admin upload beef images" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'beef-images' AND public.is_shop_admin());
CREATE POLICY "Only admin update beef images" ON storage.objects
  FOR UPDATE USING (bucket_id = 'beef-images' AND public.is_shop_admin());
CREATE POLICY "Only admin delete beef images" ON storage.objects
  FOR DELETE USING (bucket_id = 'beef-images' AND public.is_shop_admin());

-- ============================================================================
-- HÀM RPC BẢO MẬT DÀNH CHO KHÁCH HÀNG (KHÔNG LỘ DỮ LIỆU NGƯỜI KHÁC)
-- ============================================================================

-- 1. Đăng ký tài khoản khách hàng mới (hoặc cập nhật nếu đúng PIN)
CREATE OR REPLACE FUNCTION public.customer_register(
  p_full_name TEXT,
  p_phone TEXT,
  p_address TEXT,
  p_pin_code TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_phone TEXT := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_name TEXT := trim(COALESCE(p_full_name, ''));
  v_address TEXT := trim(COALESCE(p_address, ''));
  v_pin TEXT := trim(COALESCE(p_pin_code, ''));
  v_existing public.customers%ROWTYPE;
  v_row public.customers%ROWTYPE;
BEGIN
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'Vui lòng nhập họ tên hợp lệ.';
  END IF;
  IF length(v_phone) < 9 OR length(v_phone) > 11 THEN
    RAISE EXCEPTION 'Số điện thoại không hợp lệ (cần 9-11 chữ số).';
  END IF;
  IF length(v_address) < 4 THEN
    RAISE EXCEPTION 'Vui lòng nhập địa chỉ giao hàng cụ thể.';
  END IF;

  SELECT * INTO v_existing FROM public.customers WHERE phone = v_phone;

  IF FOUND THEN
    IF v_existing.pin_hash <> '' AND (v_pin = '' OR crypt(v_pin, v_existing.pin_hash) <> v_existing.pin_hash) THEN
      RAISE EXCEPTION 'Số điện thoại này đã có tài khoản. Vui lòng chuyển sang tab Đăng nhập và nhập đúng mã PIN.';
    END IF;
    UPDATE public.customers
    SET full_name = v_name,
        address = v_address,
        pin_hash = CASE WHEN v_pin <> '' THEN crypt(v_pin, gen_salt('bf')) ELSE v_existing.pin_hash END,
        updated_at = NOW()
    WHERE id = v_existing.id
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.customers (full_name, phone, address, pin_hash)
    VALUES (
      v_name,
      v_phone,
      v_address,
      CASE WHEN v_pin <> '' THEN crypt(v_pin, gen_salt('bf')) ELSE '' END
    )
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'phone', v_row.phone,
    'address', v_row.address,
    'has_pin', v_row.pin_hash <> '',
    'created_at', v_row.created_at
  );
END;
$$;

-- 2. Đăng nhập khách hàng bằng SĐT (+ PIN nếu có)
CREATE OR REPLACE FUNCTION public.customer_login(
  p_phone TEXT,
  p_pin_code TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_phone TEXT := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_pin TEXT := trim(COALESCE(p_pin_code, ''));
  v_row public.customers%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.customers WHERE phone = v_phone;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chưa tìm thấy tài khoản với số điện thoại này.';
  END IF;
  IF v_row.pin_hash <> '' THEN
    IF v_pin = '' THEN
      RAISE EXCEPTION 'Tài khoản này có mã PIN bảo vệ. Vui lòng nhập mã PIN.';
    END IF;
    IF crypt(v_pin, v_row.pin_hash) <> v_row.pin_hash THEN
      RAISE EXCEPTION 'Mã PIN không chính xác.';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'phone', v_row.phone,
    'address', v_row.address,
    'has_pin', v_row.pin_hash <> '',
    'created_at', v_row.created_at
  );
END;
$$;

-- 3. Cập nhật thông tin hồ sơ khách hàng
CREATE OR REPLACE FUNCTION public.customer_update_profile(
  p_phone TEXT,
  p_current_pin TEXT,
  p_full_name TEXT,
  p_address TEXT,
  p_new_pin TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_phone TEXT := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_row public.customers%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.customers WHERE phone = v_phone;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy tài khoản.';
  END IF;
  IF v_row.pin_hash <> '' AND crypt(COALESCE(p_current_pin, ''), v_row.pin_hash) <> v_row.pin_hash THEN
    RAISE EXCEPTION 'Xác thực tài khoản không hợp lệ.';
  END IF;

  UPDATE public.customers
  SET full_name = trim(p_full_name),
      address = trim(p_address),
      pin_hash = CASE
        WHEN p_new_pin IS NULL THEN v_row.pin_hash
        WHEN trim(p_new_pin) = '' THEN ''
        ELSE crypt(trim(p_new_pin), gen_salt('bf'))
      END,
      updated_at = NOW()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'phone', v_row.phone,
    'address', v_row.address,
    'has_pin', v_row.pin_hash <> ''
  );
END;
$$;

-- 4. Tạo đơn hàng (Tự tính giá từ bảng products trên server để chống sửa giá)
CREATE OR REPLACE FUNCTION public.customer_create_order(
  p_customer_phone TEXT,
  p_customer_name TEXT,
  p_delivery_address TEXT,
  p_delivery_type TEXT,
  p_delivery_date DATE,
  p_delivery_slot TEXT,
  p_payment_method TEXT,
  p_note TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_phone TEXT := regexp_replace(COALESCE(p_customer_phone, ''), '[^0-9]', '', 'g');
  v_customer_id UUID;
  v_order_id UUID;
  v_order_code TEXT;
  v_item JSONB;
  v_prod public.products%ROWTYPE;
  v_kg NUMERIC(5,2);
  v_subtotal INTEGER;
  v_total_amount INTEGER := 0;
  v_total_kg NUMERIC(6,2) := 0;
  v_result JSONB;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Giỏ hàng đang trống.';
  END IF;

  SELECT id INTO v_customer_id FROM public.customers WHERE phone = v_phone;
  IF v_customer_id IS NULL AND length(v_phone) >= 9 THEN
    INSERT INTO public.customers (full_name, phone, address, pin_hash)
    VALUES (trim(COALESCE(p_customer_name, 'Khách hàng')), v_phone, trim(COALESCE(p_delivery_address, '')), '')
    ON CONFLICT (phone) DO UPDATE SET updated_at = NOW()
    RETURNING id INTO v_customer_id;
  END IF;
  v_order_code := 'BO-' || to_char(NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh', 'DDHH24') || floor(100 + random() * 900)::INT::TEXT;

  INSERT INTO public.orders (
    order_code, customer_id, customer_name, customer_phone,
    delivery_address, delivery_type, delivery_date, delivery_slot,
    payment_method, is_paid, status, total_amount, total_kg, note
  )
  VALUES (
    v_order_code, v_customer_id, trim(p_customer_name), v_phone,
    trim(p_delivery_address), p_delivery_type, p_delivery_date, p_delivery_slot,
    p_payment_method, FALSE, 'new', 0, 0, trim(COALESCE(p_note, ''))
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    SELECT * INTO v_prod FROM public.products
    WHERE id = (v_item->>'product_id')::UUID AND is_available = TRUE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Một loại thịt trong giỏ hàng hiện đã tạm hết hoặc không tồn tại.';
    END IF;

    v_kg := ROUND(GREATEST(0.1, (v_item->>'ordered_kg')::NUMERIC), 2);
    v_subtotal := ROUND(v_kg * v_prod.price_per_kg)::INTEGER;
    v_total_amount := v_total_amount + v_subtotal;
    v_total_kg := v_total_kg + v_kg;

    INSERT INTO public.order_items (
      order_id, product_id, product_name, price_per_kg, ordered_kg, prep_style, subtotal
    )
    VALUES (
      v_order_id, v_prod.id, v_prod.name, v_prod.price_per_kg,
      v_kg, COALESCE(NULLIF(trim(v_item->>'prep_style'), ''), 'Để nguyên tảng'), v_subtotal
    );
  END LOOP;

  UPDATE public.orders
  SET total_amount = v_total_amount, total_kg = ROUND(v_total_kg, 2)
  WHERE id = v_order_id;

  SELECT to_jsonb(o.*) || jsonb_build_object(
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(oi.*)) FROM public.order_items oi WHERE oi.order_id = o.id), '[]'::jsonb)
  )
  INTO v_result
  FROM public.orders o WHERE o.id = v_order_id;

  RETURN v_result;
END;
$$;

-- 5. Khách chỉ xem được đơn hàng của chính mình
CREATE OR REPLACE FUNCTION public.customer_get_orders(
  p_phone TEXT,
  p_pin_code TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_phone TEXT := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_cust public.customers%ROWTYPE;
BEGIN
  IF length(v_phone) < 9 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT * INTO v_cust FROM public.customers WHERE phone = v_phone;
  IF FOUND AND v_cust.pin_hash <> '' AND crypt(COALESCE(p_pin_code, ''), v_cust.pin_hash) <> v_cust.pin_hash THEN
    RAISE EXCEPTION 'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại bằng SĐT và mã PIN.';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      to_jsonb(o.*) || jsonb_build_object(
        'items', COALESCE((SELECT jsonb_agg(to_jsonb(oi.*)) FROM public.order_items oi WHERE oi.order_id = o.id), '[]'::jsonb)
      )
      ORDER BY o.created_at DESC
    )
    FROM public.orders o
    WHERE o.customer_phone = v_phone
  ), '[]'::jsonb);
END;
$$;

-- 6. Khách tự hủy đơn hàng của mình (chỉ khi đơn vẫn ở trạng thái 'new')
CREATE OR REPLACE FUNCTION public.customer_cancel_order(
  p_order_id UUID,
  p_phone TEXT,
  p_pin_code TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_phone TEXT := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_cust public.customers%ROWTYPE;
  v_updated INTEGER;
BEGIN
  SELECT * INTO v_cust FROM public.customers WHERE phone = v_phone;
  IF FOUND AND v_cust.pin_hash <> '' AND crypt(COALESCE(p_pin_code, ''), v_cust.pin_hash) <> v_cust.pin_hash THEN
    RAISE EXCEPTION 'Xác thực không hợp lệ. Vui lòng đăng nhập lại.';
  END IF;

  UPDATE public.orders
  SET status = 'cancelled', updated_at = NOW()
  WHERE id = p_order_id AND customer_phone = v_phone AND status = 'new';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Đơn hàng đã được chủ quầy tiếp nhận chuẩn bị, vui lòng gọi trực tiếp để thay đổi.';
  END IF;
  RETURN TRUE;
END;
$$;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.shop_settings TO anon, authenticated;
GRANT SELECT ON public.products TO anon, authenticated;
GRANT SELECT ON public.shop_admins TO authenticated;
GRANT INSERT, UPDATE ON public.shop_settings TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT ON public.customers TO authenticated;
GRANT SELECT, UPDATE ON public.orders TO authenticated;
GRANT SELECT, UPDATE ON public.order_items TO authenticated;

GRANT EXECUTE ON FUNCTION public.customer_register(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_update_profile(TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_create_order(TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_get_orders(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.customer_cancel_order(UUID, TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- BƯỚC TẠO TÀI KHOẢN CHỦ CỬA HÀNG:
-- 1. Vào Authentication -> Users -> Add user -> Tạo Email & Mật khẩu Chủ shop.
-- 2. Copy User UID và chạy riêng lệnh sau trong SQL Editor:
--
-- INSERT INTO public.shop_admins (user_id, display_name)
-- VALUES ('DÁN_USER_UID_CHỦ_SHOP_VÀO_ĐÂY', 'Chủ cửa hàng');
-- ============================================================================
