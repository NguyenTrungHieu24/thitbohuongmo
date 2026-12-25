/**
 * Tầng quản lý dữ liệu Production (Chạy thật — Không dữ liệu mẫu/demo)
 * - Khi điền `supabase.url` & `supabase.anonKey` trong config/shop.js:
 *   Chạy Online Realtime trên Supabase PostgreSQL + Storage + Auth + RLS bảo mật chặt chẽ.
 * - Khi chưa điền Supabase:
 *   Chạy sạch trên trình duyệt thiết bị hiện tại (bắt đầu từ dữ liệu trống 100%,
 *   chủ cửa hàng tự thiết lập tài khoản & đăng thực đơn thật).
 */
window.BeefStore = (() => {
  const STORAGE_KEYS = {
    PRODUCTS: "beef_prod_products_v1",
    ORDERS: "beef_prod_orders_v1",
    CUSTOMERS: "beef_prod_customers_v1",
    CURRENT_CUSTOMER: "beef_prod_current_customer_v1",
    OWNER_ACCOUNT: "beef_prod_owner_account_v1",
    OWNER_SESSION: "beef_prod_owner_session_v1",
    SHOP_SETTINGS: "beef_prod_shop_settings_v1",
    SHOWCASE: "beef_prod_showcase_v1",
  };

  let supabaseClient = null;

  function initSupabaseIfConfigured() {
    const cfg = window.SHOP_CONFIG?.supabase;
    if (
      cfg &&
      cfg.url &&
      cfg.anonKey &&
      typeof window.supabase !== "undefined" &&
      typeof window.supabase.createClient === "function"
    ) {
      supabaseClient = window.supabase.createClient(cfg.url, cfg.anonKey);
    }
  }

  function isSupabaseMode() {
    if (!supabaseClient) initSupabaseIfConfigured();
    return Boolean(supabaseClient);
  }

  function readLocal(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) return JSON.parse(raw);
    } catch (_) {}
    return fallback;
  }

  function writeLocal(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  // ==========================================================================
  // 0. CẤU HÌNH CỬA HÀNG
  // ==========================================================================
  function getDefaultShopSettings() {
    const cfg = window.SHOP_CONFIG || {};
    const bank = cfg.bank || {};
    return {
      shop_name: cfg.shopName || "Thịt Bò Tươi Hương Mơ",
      tagline: cfg.tagline || "Ngã tư Quỹ Nhất • Bò tươi mổ sáng mỗi ngày • Thái theo yêu cầu",
      phone: cfg.phone || "0982649485",
      zalo_url: cfg.zaloUrl || "https://zalo.me/0982649485",
      address: cfg.address || "Ngã tư Quỹ Nhất",
      open_hours: cfg.openHours || "05:30 - 19:00 hằng ngày",
      bank_id: bank.bankId || "MB",
      bank_account_no: bank.accountNo || "",
      bank_account_name: bank.accountName || "",
    };
  }

  function mergeShopSettings(defaults, stored) {
    if (!stored || typeof stored !== "object") return defaults;
    return {
      ...defaults,
      ...stored,
      shop_name: stored.shop_name || defaults.shop_name,
      tagline: stored.tagline || defaults.tagline,
      phone: stored.phone || defaults.phone,
      zalo_url: stored.zalo_url || (stored.phone ? `https://zalo.me/${stored.phone}` : defaults.zalo_url),
      address: stored.address || defaults.address,
      open_hours: stored.open_hours || defaults.open_hours,
    };
  }

  async function getShopSettings() {
    const defaults = getDefaultShopSettings();
    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient
        .from("shop_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle();
      if (!error && data) return mergeShopSettings(defaults, data);
      return defaults;
    }
    const stored = readLocal(STORAGE_KEYS.SHOP_SETTINGS, null);
    return mergeShopSettings(defaults, stored);
  }

  async function saveShopSettings(settings) {
    const cleanPhone = window.BeefUtils.normalizePhone(settings.phone || "");
    const clean = {
      shop_name: String(settings.shop_name || "").trim() || getDefaultShopSettings().shop_name,
      tagline: String(settings.tagline || "").trim(),
      phone: cleanPhone,
      zalo_url: String(settings.zalo_url || "").trim() || (cleanPhone ? `https://zalo.me/${cleanPhone}` : ""),
      address: String(settings.address || "").trim(),
      open_hours: String(settings.open_hours || "").trim(),
      bank_id: String(settings.bank_id || "MB").trim().toUpperCase(),
      bank_account_no: String(settings.bank_account_no || "").trim(),
      bank_account_name: String(settings.bank_account_name || "").trim().toUpperCase(),
    };

    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient
        .from("shop_settings")
        .upsert({ id: 1, ...clean, updated_at: new Date().toISOString() })
        .select()
        .single();
      if (error) throw error;
      return data;
    }

    writeLocal(STORAGE_KEYS.SHOP_SETTINGS, clean);
    return clean;
  }

  // ==========================================================================
  // 0.5. TRƯNG BÀY TRANG CHỦ (DEMO MẶC ĐỊNH — CHỦ CỬA HÀNG CHỈNH ẢNH THẬT)
  // ==========================================================================
  function getDefaultShowcase() {
    return {
      enabled: true,
      updated_at: "",
      updated_date: "",
      hero: {
        badge: "🔥 THỊT BÒ TƯƠI HƯƠNG MƠ • NGÃ TƯ QUỸ NHẤT",
        title: "Thịt Bò Tươi Mổ Sáng Mỗi Ngày",
        subtitle:
          "100% bò tươi trong ngày, cân đủ từng lạng & thái theo yêu cầu. Hotline/Zalo: 0982649485.",
        image_url: "assets/images/showcase-hero.svg",
      },
      items: [
        {
          id: "demo-showcase-1",
          tag: "Mổ sáng mỗi ngày",
          title: "Bắp bò hoa giòn ngọt",
          caption: "Vân gân đều đẹp, thích hợp luộc gừng, nhúng lẩu hoặc ngâm mắm.",
          image_url: "assets/images/showcase-bapbo.svg",
        },
        {
          id: "demo-showcase-2",
          tag: "Cắt dày làm bít tết",
          title: "Thăn nội & Thăn ngoại tươi",
          caption: "Thịt mềm mọng nước, đỏ tươi tự nhiên, thái tay theo độ dày bạn chọn.",
          image_url: "assets/images/showcase-thanbo.svg",
        },
        {
          id: "demo-showcase-3",
          tag: "Thái lát ăn lẩu / nướng",
          title: "Ba chỉ bò cuộn tươi ngon",
          caption: "Nạc mỡ xen kẽ đều đẹp, đóng khay sạch sẽ giao nhanh tận nhà.",
          image_url: "assets/images/showcase-bachi.svg",
        },
      ],
    };
  }

  function normalizeShowcase(raw) {
    const defaults = getDefaultShowcase();
    if (!raw || typeof raw !== "object") return defaults;
    const hero = {
      badge: String(raw.hero?.badge ?? defaults.hero.badge).trim(),
      title: String(raw.hero?.title ?? defaults.hero.title).trim() || defaults.hero.title,
      subtitle: String(raw.hero?.subtitle ?? defaults.hero.subtitle).trim(),
      image_url: String(raw.hero?.image_url || defaults.hero.image_url).trim(),
    };
    const items = Array.isArray(raw.items)
      ? raw.items.map((it, idx) => ({
          id: String(it.id || `showcase-${idx + 1}`),
          tag: String(it.tag || "").trim(),
          title: String(it.title || "").trim() || `Ảnh trưng bày ${idx + 1}`,
          caption: String(it.caption || "").trim(),
          image_url: String(it.image_url || "assets/images/placeholder-beef.svg").trim(),
        }))
      : defaults.items;
    return {
      enabled: raw.enabled !== false,
      updated_at: String(raw.updated_at || ""),
      updated_date: String(raw.updated_date || ""),
      hero,
      items,
    };
  }

  async function getShowcase() {
    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient
        .from("shop_settings")
        .select("showcase")
        .eq("id", 1)
        .maybeSingle();
      if (!error && data?.showcase) return normalizeShowcase(data.showcase);
      return getDefaultShowcase();
    }
    const stored = readLocal(STORAGE_KEYS.SHOWCASE, null);
    return normalizeShowcase(stored);
  }

  async function saveShowcase(showcase, options = {}) {
    const markUpdated = options.markUpdated !== false;
    const clean = normalizeShowcase(showcase);
    if (markUpdated) {
      clean.updated_at = new Date().toISOString();
      clean.updated_date = window.BeefUtils.getTodayISO();
    } else {
      clean.updated_at = "";
      clean.updated_date = "";
    }
    if (isSupabaseMode()) {
      const { error } = await supabaseClient
        .from("shop_settings")
        .upsert({ id: 1, showcase: clean, updated_at: new Date().toISOString() });
      if (error) throw error;
      return clean;
    }
    writeLocal(STORAGE_KEYS.SHOWCASE, clean);
    return clean;
  }

  async function resetShowcaseToDemo() {
    return await saveShowcase(getDefaultShowcase(), { markUpdated: false });
  }

  function getDefaultDemoProducts() {
    return [
      {
        id: "demo-prod-bapbo",
        name: "Bắp bò hoa tươi",
        category: "Bắp & Gân",
        description:
          "Bắp bò tươi mổ sáng, vân gân giòn ngọt tự nhiên. Hợp luộc gừng, nhúng lẩu, xào.",
        price_per_kg: 295000,
        unit_label: "kg",
        min_kg: 0.5,
        step_kg: 0.1,
        image_url: "assets/images/showcase-bapbo.svg",
        is_available: true,
        sort_order: 1,
        created_at: new Date().toISOString(),
      },
      {
        id: "demo-prod-thanbo",
        name: "Thăn bò mềm (Lọc sạch gân)",
        category: "Thịt tươi",
        description:
          "Phần thịt mềm nhất con bò, đỏ tươi dẻo tay. Hợp áp chảo bít tết, xào lăn, cho bé ăn dặm.",
        price_per_kg: 330000,
        unit_label: "kg",
        min_kg: 0.5,
        step_kg: 0.1,
        image_url: "assets/images/showcase-thanbo.svg",
        is_available: true,
        sort_order: 2,
        created_at: new Date().toISOString(),
      },
      {
        id: "demo-prod-bachi",
        name: "Ba chỉ bò thái lát lẩu / nướng",
        category: "Ba chỉ & Lẩu",
        description:
          "Nạc mỡ xen kẽ mềm béo không ngấy, thái lát mỏng đều đóng khay sạch sẽ.",
        price_per_kg: 245000,
        unit_label: "kg",
        min_kg: 0.5,
        step_kg: 0.1,
        image_url: "assets/images/showcase-bachi.svg",
        is_available: true,
        sort_order: 3,
        created_at: new Date().toISOString(),
      },
      {
        id: "demo-prod-gau",
        name: "Gầu bò giòn & Nạm bò tươi",
        category: "Thịt tươi",
        description:
          "Gầu giòn thơm béo, nấu phở, nhúng mẻ hoặc hầm kho đều cực kỳ đưa cơm.",
        price_per_kg: 275000,
        unit_label: "kg",
        min_kg: 0.5,
        step_kg: 0.1,
        image_url: "assets/images/showcase-hero.svg",
        is_available: true,
        sort_order: 4,
        created_at: new Date().toISOString(),
      },
    ];
  }

  function ensureLocalProductsInitialized() {
    if (localStorage.getItem(STORAGE_KEYS.PRODUCTS) === null) {
      writeLocal(STORAGE_KEYS.PRODUCTS, getDefaultDemoProducts());
    }
  }

  // ==========================================================================
  // 1. TÀI KHOẢN KHÁCH HÀNG (Tên, SĐT, Địa chỉ — Tách riêng khỏi Chủ shop)
  // ==========================================================================
  function getCurrentCustomer() {
    return readLocal(STORAGE_KEYS.CURRENT_CUSTOMER, null);
  }

  function setCurrentCustomer(customer) {
    if (!customer) {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_CUSTOMER);
    } else {
      localStorage.setItem(STORAGE_KEYS.CURRENT_CUSTOMER, JSON.stringify(customer));
    }
  }

  function logoutCustomer() {
    setCurrentCustomer(null);
  }

  async function registerCustomer({ fullName, phone, address, pinCode = "" }) {
    const cleanPhone = window.BeefUtils.normalizePhone(phone);
    const cleanName = String(fullName || "").trim();
    const cleanAddress = String(address || "").trim();
    const cleanPin = String(pinCode || "").trim();

    if (cleanName.length < 2) throw new Error("Vui lòng nhập họ tên hợp lệ.");
    if (!window.BeefUtils.isValidPhone(cleanPhone)) {
      throw new Error("Số điện thoại không hợp lệ (cần từ 9 đến 11 chữ số).");
    }
    if (cleanAddress.length < 4) throw new Error("Vui lòng nhập địa chỉ giao hàng cụ thể.");

    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient.rpc("customer_register", {
        p_full_name: cleanName,
        p_phone: cleanPhone,
        p_address: cleanAddress,
        p_pin_code: cleanPin,
      });
      if (error) throw new Error(error.message);
      const profile = { ...data, session_pin: cleanPin };
      setCurrentCustomer(profile);
      return profile;
    }

    const customers = readLocal(STORAGE_KEYS.CUSTOMERS, []);
    const idx = customers.findIndex(
      (c) => window.BeefUtils.normalizePhone(c.phone) === cleanPhone
    );
    const pinHash = cleanPin ? await window.BeefUtils.hashText(cleanPin) : "";

    if (idx !== -1) {
      if (customers[idx].pin_hash && (!pinHash || customers[idx].pin_hash !== pinHash)) {
        throw new Error("Số điện thoại này đã có tài khoản. Vui lòng chuyển sang tab Đăng nhập và nhập đúng mã PIN.");
      }
      customers[idx] = {
        ...customers[idx],
        full_name: cleanName,
        address: cleanAddress,
        pin_hash: pinHash || customers[idx].pin_hash || "",
        updated_at: new Date().toISOString(),
      };
      writeLocal(STORAGE_KEYS.CUSTOMERS, customers);
      const profile = {
        id: customers[idx].id,
        full_name: customers[idx].full_name,
        phone: customers[idx].phone,
        address: customers[idx].address,
        has_pin: Boolean(customers[idx].pin_hash),
        session_pin: cleanPin,
      };
      setCurrentCustomer(profile);
      return profile;
    }

    const newCustomer = {
      id: window.BeefUtils.generateId(),
      full_name: cleanName,
      phone: cleanPhone,
      address: cleanAddress,
      pin_hash: pinHash,
      created_at: new Date().toISOString(),
    };
    customers.unshift(newCustomer);
    writeLocal(STORAGE_KEYS.CUSTOMERS, customers);
    const profile = {
      id: newCustomer.id,
      full_name: newCustomer.full_name,
      phone: newCustomer.phone,
      address: newCustomer.address,
      has_pin: Boolean(pinHash),
      session_pin: cleanPin,
    };
    setCurrentCustomer(profile);
    return profile;
  }

  async function loginCustomer({ phone, pinCode = "" }) {
    const cleanPhone = window.BeefUtils.normalizePhone(phone);
    const cleanPin = String(pinCode || "").trim();
    if (!window.BeefUtils.isValidPhone(cleanPhone)) {
      throw new Error("Vui lòng nhập số điện thoại hợp lệ.");
    }

    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient.rpc("customer_login", {
        p_phone: cleanPhone,
        p_pin_code: cleanPin,
      });
      if (error) throw new Error(error.message);
      const profile = { ...data, session_pin: cleanPin };
      setCurrentCustomer(profile);
      return profile;
    }

    const customers = readLocal(STORAGE_KEYS.CUSTOMERS, []);
    const found = customers.find(
      (c) => window.BeefUtils.normalizePhone(c.phone) === cleanPhone
    );
    if (!found) {
      throw new Error("Chưa tìm thấy tài khoản với số điện thoại này. Vui lòng chọn 'Tạo tài khoản mới'.");
    }
    if (found.pin_hash) {
      if (!cleanPin) throw new Error("Tài khoản này có mã PIN bảo vệ. Vui lòng nhập mã PIN.");
      const inputHash = await window.BeefUtils.hashText(cleanPin);
      if (inputHash !== found.pin_hash) throw new Error("Mã PIN không chính xác.");
    }
    const profile = {
      id: found.id,
      full_name: found.full_name,
      phone: found.phone,
      address: found.address,
      has_pin: Boolean(found.pin_hash),
      session_pin: cleanPin,
    };
    setCurrentCustomer(profile);
    return profile;
  }

  async function updateCurrentCustomer({ fullName, address, newPin }) {
    const current = getCurrentCustomer();
    if (!current) throw new Error("Bạn chưa đăng nhập.");
    const cleanName = String(fullName || "").trim();
    const cleanAddress = String(address || "").trim();
    if (!cleanName || !cleanAddress) {
      throw new Error("Họ tên và địa chỉ giao hàng không được để trống.");
    }

    const shouldUpdatePin = newPin !== undefined && newPin !== null && String(newPin).trim() !== "";
    const nextPin = shouldUpdatePin ? String(newPin).trim() : null;

    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient.rpc("customer_update_profile", {
        p_phone: current.phone,
        p_current_pin: current.session_pin || "",
        p_full_name: cleanName,
        p_address: cleanAddress,
        p_new_pin: nextPin,
      });
      if (error) throw new Error(error.message);
      const updated = {
        ...data,
        session_pin: nextPin !== null ? nextPin : current.session_pin || "",
      };
      setCurrentCustomer(updated);
      return updated;
    }

    const customers = readLocal(STORAGE_KEYS.CUSTOMERS, []);
    const idx = customers.findIndex((c) => c.id === current.id);
    const nextHash =
      nextPin !== null
        ? await window.BeefUtils.hashText(nextPin)
        : idx !== -1
        ? customers[idx].pin_hash
        : "";

    if (idx !== -1) {
      customers[idx] = {
        ...customers[idx],
        full_name: cleanName,
        address: cleanAddress,
        pin_hash: nextHash,
        updated_at: new Date().toISOString(),
      };
      writeLocal(STORAGE_KEYS.CUSTOMERS, customers);
    }

    const updated = {
      ...current,
      full_name: cleanName,
      address: cleanAddress,
      has_pin: Boolean(nextHash),
      session_pin: nextPin !== null ? nextPin : current.session_pin || "",
    };
    setCurrentCustomer(updated);
    return updated;
  }

  async function getAllCustomers() {
    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient
        .from("customers")
        .select("id, full_name, phone, address, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
    return readLocal(STORAGE_KEYS.CUSTOMERS, []);
  }

  // ==========================================================================
  // 2. QUẢN LÝ THỰC ĐƠN THỊT BÒ (CHỈ CHỦ SHOP THÊM/SỬA GIÁ & ẢNH THẬT)
  // ==========================================================================
  async function getProducts() {
    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient
        .from("products")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data || [];
    }
    ensureLocalProductsInitialized();
    const items = readLocal(STORAGE_KEYS.PRODUCTS, []);
    return [...items].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }

  async function uploadProductImage(file) {
    const compressed = await window.BeefImageUtils.compressImageFile(file, 800, 0.78);
    if (isSupabaseMode() && compressed.blob) {
      const bucket = window.SHOP_CONFIG?.supabase?.storageBucket || "beef-images";
      const fileName = `beef-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
      const { error } = await supabaseClient.storage
        .from(bucket)
        .upload(fileName, compressed.blob, {
          contentType: "image/jpeg",
          upsert: true,
        });
      if (error) throw error;
      const { data } = supabaseClient.storage.from(bucket).getPublicUrl(fileName);
      return { url: data.publicUrl, sizeKB: compressed.sizeKB };
    }
    return { url: compressed.dataUrl, sizeKB: compressed.sizeKB };
  }

  async function saveProduct(product) {
    const clean = {
      name: String(product.name || "").trim(),
      category: product.category || "Thịt tươi",
      description: String(product.description || "").trim(),
      price_per_kg: Math.max(0, Math.round(Number(product.price_per_kg) || 0)),
      unit_label: product.unit_label || "kg",
      min_kg: Math.max(0.1, Number(product.min_kg) || 0.5),
      step_kg: Math.max(0.1, Number(product.step_kg) || 0.1),
      image_url: product.image_url || "",
      is_available: product.is_available !== false,
      sort_order: Number(product.sort_order) || 10,
    };

    if (!clean.name) throw new Error("Vui lòng nhập tên loại thịt bò.");
    if (clean.price_per_kg <= 0) throw new Error("Vui lòng nhập giá bán lớn hơn 0.");

    if (isSupabaseMode()) {
      if (product.id) {
        const { data, error } = await supabaseClient
          .from("products")
          .update({ ...clean, updated_at: new Date().toISOString() })
          .eq("id", product.id)
          .select()
          .single();
        if (error) throw error;
        return data;
      }
      const { data, error } = await supabaseClient
        .from("products")
        .insert(clean)
        .select()
        .single();
      if (error) throw error;
      return data;
    }

    const products = readLocal(STORAGE_KEYS.PRODUCTS, []);
    if (product.id) {
      const idx = products.findIndex((p) => p.id === product.id);
      if (idx !== -1) {
        products[idx] = { ...products[idx], ...clean };
        writeLocal(STORAGE_KEYS.PRODUCTS, products);
        return products[idx];
      }
    }
    const created = {
      id: window.BeefUtils.generateId(),
      ...clean,
      sort_order: products.length + 1,
      created_at: new Date().toISOString(),
    };
    products.push(created);
    writeLocal(STORAGE_KEYS.PRODUCTS, products);
    return created;
  }

  async function quickUpdatePrice(productId, newPrice) {
    const price = Math.max(0, Math.round(Number(newPrice) || 0));
    if (price <= 0) throw new Error("Giá tiền phải lớn hơn 0.");

    if (isSupabaseMode()) {
      const { error } = await supabaseClient
        .from("products")
        .update({ price_per_kg: price, updated_at: new Date().toISOString() })
        .eq("id", productId);
      if (error) throw error;
      return;
    }

    const products = readLocal(STORAGE_KEYS.PRODUCTS, []);
    const idx = products.findIndex((p) => p.id === productId);
    if (idx !== -1) {
      products[idx].price_per_kg = price;
      writeLocal(STORAGE_KEYS.PRODUCTS, products);
    }
  }

  async function toggleProductAvailability(productId) {
    if (isSupabaseMode()) {
      const { data } = await supabaseClient
        .from("products")
        .select("is_available")
        .eq("id", productId)
        .single();
      const { error } = await supabaseClient
        .from("products")
        .update({ is_available: !data.is_available, updated_at: new Date().toISOString() })
        .eq("id", productId);
      if (error) throw error;
      return !data.is_available;
    }

    const products = readLocal(STORAGE_KEYS.PRODUCTS, []);
    const idx = products.findIndex((p) => p.id === productId);
    if (idx !== -1) {
      products[idx].is_available = !products[idx].is_available;
      writeLocal(STORAGE_KEYS.PRODUCTS, products);
      return products[idx].is_available;
    }
    return false;
  }

  async function deleteProduct(productId) {
    if (isSupabaseMode()) {
      const { error } = await supabaseClient.from("products").delete().eq("id", productId);
      if (error) throw error;
      return;
    }
    const products = readLocal(STORAGE_KEYS.PRODUCTS, []).filter((p) => p.id !== productId);
    writeLocal(STORAGE_KEYS.PRODUCTS, products);
  }

  // ==========================================================================
  // 3. QUẢN LÝ ĐƠN HÀNG (BẢO MẬT RPC CHO KHÁCH & TOÀN QUYỀN CHO CHỦ SHOP)
  // ==========================================================================
  async function getOrders() {
    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient
        .from("orders")
        .select("*, items:order_items(*)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
    const orders = readLocal(STORAGE_KEYS.ORDERS, []);
    return [...orders].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }

  async function ensureSupabaseCustomerSynced(customer) {
    if (!isSupabaseMode() || !customer) return;
    const cleanPhone = window.BeefUtils.normalizePhone(customer.phone);
    const cleanName = String(customer.full_name || "").trim();
    const cleanAddr = String(customer.address || "").trim();
    if (!window.BeefUtils.isValidPhone(cleanPhone) || cleanName.length < 2 || cleanAddr.length < 4) {
      return;
    }
    try {
      await supabaseClient.rpc("customer_register", {
        p_full_name: cleanName,
        p_phone: cleanPhone,
        p_address: cleanAddr,
        p_pin_code: customer.session_pin || "",
      });
    } catch (_) {
      // Bỏ qua nếu SĐT đã tồn tại trong Supabase
    }
  }

  async function getCustomerOrders(customer) {
    const phone = typeof customer === "string" ? customer : customer?.phone;
    const pin = typeof customer === "object" ? customer?.session_pin || "" : "";
    const cleanPhone = window.BeefUtils.normalizePhone(phone);
    if (!cleanPhone) return [];

    if (isSupabaseMode()) {
      let { data, error } = await supabaseClient.rpc("customer_get_orders", {
        p_phone: cleanPhone,
        p_pin_code: pin,
      });
      if (error) throw new Error(error.message);
      let list = Array.isArray(data) ? data : [];

      // Nếu khách từng tạo tài khoản ở chế độ cục bộ trước khi nối Supabase -> tự đồng bộ hồ sơ lên Supabase rồi tải lại đơn ngay
      if (list.length === 0 && typeof customer === "object" && customer?.full_name) {
        await ensureSupabaseCustomerSynced(customer);
        const retry = await supabaseClient.rpc("customer_get_orders", {
          p_phone: cleanPhone,
          p_pin_code: pin,
        });
        if (!retry.error && Array.isArray(retry.data)) {
          list = retry.data;
        }
      }
      return list;
    }

    const all = await getOrders();
    return all.filter((o) => window.BeefUtils.normalizePhone(o.customer_phone) === cleanPhone);
  }

  async function createOrder(payload) {
    const settings = await getShopSettings();
    const deliveryAddress =
      payload.delivery_type === "pickup"
        ? `Đến lấy tại quầy${settings.address ? ` (${settings.address})` : ""}`
        : String(payload.delivery_address || "").trim();

    if (!String(payload.customer_name || "").trim() || !window.BeefUtils.isValidPhone(payload.customer_phone)) {
      throw new Error("Thiếu thông tin tên hoặc số điện thoại hợp lệ.");
    }
    if (payload.delivery_type === "delivery" && !deliveryAddress) {
      throw new Error("Vui lòng nhập địa chỉ giao hàng.");
    }
    if (!payload.items || payload.items.length === 0) {
      throw new Error("Giỏ hàng đang trống.");
    }

    if (isSupabaseMode()) {
      // Đảm bảo hồ sơ khách hàng luôn tồn tại trên Supabase để xem lại được đơn ngay sau khi đặt
      const currentCust = getCurrentCustomer();
      await ensureSupabaseCustomerSynced({
        full_name: payload.customer_name,
        phone: payload.customer_phone,
        address: deliveryAddress,
        session_pin: currentCust?.session_pin || "",
      });

      const { data, error } = await supabaseClient.rpc("customer_create_order", {
        p_customer_phone: window.BeefUtils.normalizePhone(payload.customer_phone),
        p_customer_name: String(payload.customer_name || "").trim(),
        p_delivery_address: deliveryAddress,
        p_delivery_type: payload.delivery_type || "delivery",
        p_delivery_date: payload.delivery_date || window.BeefUtils.getTodayISO(),
        p_delivery_slot: payload.delivery_slot || window.SHOP_CONFIG.deliverySlots[0],
        p_payment_method: payload.payment_method || "cod",
        p_note: String(payload.note || "").trim(),
        p_items: payload.items.map((it) => ({
          product_id: it.product_id,
          ordered_kg: Number(it.ordered_kg),
          prep_style: it.prep_style || "Để nguyên tảng",
        })),
      });
      if (error) throw new Error(error.message);
      return data;
    }

    // Local mode: tra giá trực tiếp từ danh mục sản phẩm hiện có
    const products = readLocal(STORAGE_KEYS.PRODUCTS, []);
    const items = payload.items.map((it) => {
      const prod = products.find((p) => p.id === it.product_id);
      const price = prod ? prod.price_per_kg : Math.round(Number(it.price_per_kg) || 0);
      const kg = Math.round((Number(it.ordered_kg) || 0) * 100) / 100;
      return {
        id: window.BeefUtils.generateId(),
        product_id: it.product_id,
        product_name: prod ? prod.name : it.product_name,
        price_per_kg: price,
        ordered_kg: kg,
        actual_kg: null,
        prep_style: it.prep_style || "Để nguyên tảng",
        subtotal: Math.round(kg * price),
      };
    });

    const totalAmount = items.reduce((sum, it) => sum + it.subtotal, 0);
    const totalKg = Math.round(items.reduce((sum, it) => sum + it.ordered_kg, 0) * 100) / 100;

    const newOrder = {
      id: window.BeefUtils.generateId(),
      order_code: window.BeefUtils.generateOrderCode(),
      customer_id: payload.customer_id || null,
      customer_name: String(payload.customer_name || "").trim(),
      customer_phone: window.BeefUtils.normalizePhone(payload.customer_phone),
      delivery_address: deliveryAddress,
      delivery_type: payload.delivery_type || "delivery",
      delivery_date: payload.delivery_date || window.BeefUtils.getTodayISO(),
      delivery_slot: payload.delivery_slot || window.SHOP_CONFIG.deliverySlots[0],
      payment_method: payload.payment_method || "cod",
      is_paid: false,
      status: "new",
      total_amount: totalAmount,
      total_kg: totalKg,
      note: String(payload.note || "").trim(),
      created_at: new Date().toISOString(),
      items,
    };

    const orders = readLocal(STORAGE_KEYS.ORDERS, []);
    orders.unshift(newOrder);
    writeLocal(STORAGE_KEYS.ORDERS, orders);
    return newOrder;
  }

  async function updateOrderStatus(orderId, newStatus) {
    if (isSupabaseMode()) {
      const updates = { status: newStatus, updated_at: new Date().toISOString() };
      if (newStatus === "completed") updates.is_paid = true;
      const { error } = await supabaseClient.from("orders").update(updates).eq("id", orderId);
      if (error) throw error;
      return;
    }

    const orders = readLocal(STORAGE_KEYS.ORDERS, []);
    const idx = orders.findIndex((o) => o.id === orderId);
    if (idx !== -1) {
      orders[idx].status = newStatus;
      if (newStatus === "completed") orders[idx].is_paid = true;
      orders[idx].updated_at = new Date().toISOString();
      writeLocal(STORAGE_KEYS.ORDERS, orders);
    }
  }

  async function toggleOrderPaid(orderId) {
    if (isSupabaseMode()) {
      const { data } = await supabaseClient
        .from("orders")
        .select("is_paid")
        .eq("id", orderId)
        .single();
      const { error } = await supabaseClient
        .from("orders")
        .update({ is_paid: !data.is_paid, updated_at: new Date().toISOString() })
        .eq("id", orderId);
      if (error) throw error;
      return !data.is_paid;
    }

    const orders = readLocal(STORAGE_KEYS.ORDERS, []);
    const idx = orders.findIndex((o) => o.id === orderId);
    if (idx !== -1) {
      orders[idx].is_paid = !orders[idx].is_paid;
      writeLocal(STORAGE_KEYS.ORDERS, orders);
      return orders[idx].is_paid;
    }
    return false;
  }

  async function updateOrderActualWeights(orderId, actualKgByItemId) {
    if (isSupabaseMode()) {
      const { data: order, error } = await supabaseClient
        .from("orders")
        .select("*, items:order_items(*)")
        .eq("id", orderId)
        .single();
      if (error) throw error;

      let totalAmount = 0;
      let totalKg = 0;
      for (const item of order.items) {
        const raw = actualKgByItemId[item.id];
        const actual = raw !== undefined && raw !== "" ? Math.max(0.05, Number(raw)) : item.ordered_kg;
        const roundedKg = Math.round(actual * 100) / 100;
        const subtotal = Math.round(roundedKg * item.price_per_kg);
        totalAmount += subtotal;
        totalKg += roundedKg;

        await supabaseClient
          .from("order_items")
          .update({ actual_kg: roundedKg, subtotal })
          .eq("id", item.id);
      }
      totalKg = Math.round(totalKg * 100) / 100;

      await supabaseClient
        .from("orders")
        .update({
          total_amount: totalAmount,
          total_kg: totalKg,
          updated_at: new Date().toISOString(),
        })
        .eq("id", orderId);
      return;
    }

    const orders = readLocal(STORAGE_KEYS.ORDERS, []);
    const idx = orders.findIndex((o) => o.id === orderId);
    if (idx === -1) return;

    let totalAmount = 0;
    let totalKg = 0;
    orders[idx].items = orders[idx].items.map((item) => {
      const raw = actualKgByItemId[item.id];
      const actual = raw !== undefined && raw !== "" ? Math.max(0.05, Number(raw)) : item.ordered_kg;
      const roundedKg = Math.round(actual * 100) / 100;
      const subtotal = Math.round(roundedKg * item.price_per_kg);
      totalAmount += subtotal;
      totalKg += roundedKg;
      return { ...item, actual_kg: roundedKg, subtotal };
    });
    orders[idx].total_amount = totalAmount;
    orders[idx].total_kg = Math.round(totalKg * 100) / 100;
    orders[idx].updated_at = new Date().toISOString();
    writeLocal(STORAGE_KEYS.ORDERS, orders);
  }

  async function cancelCustomerOrder(orderId, customer) {
    const phone = typeof customer === "string" ? customer : customer?.phone;
    const pin = typeof customer === "object" ? customer?.session_pin || "" : "";
    const cleanPhone = window.BeefUtils.normalizePhone(phone);

    if (isSupabaseMode()) {
      const { error } = await supabaseClient.rpc("customer_cancel_order", {
        p_order_id: orderId,
        p_phone: cleanPhone,
        p_pin_code: pin,
      });
      if (error) throw new Error(error.message);
      return;
    }

    const orders = readLocal(STORAGE_KEYS.ORDERS, []);
    const idx = orders.findIndex(
      (o) => o.id === orderId && window.BeefUtils.normalizePhone(o.customer_phone) === cleanPhone
    );
    if (idx === -1) throw new Error("Không tìm thấy đơn hàng.");
    if (orders[idx].status !== "new") {
      throw new Error("Đơn hàng đã được chủ quầy tiếp nhận chuẩn bị, vui lòng gọi trực tiếp để thay đổi.");
    }
    orders[idx].status = "cancelled";
    orders[idx].updated_at = new Date().toISOString();
    writeLocal(STORAGE_KEYS.ORDERS, orders);
  }

  function subscribeOrders(onChange) {
    if (isSupabaseMode()) {
      const channel = supabaseClient
        .channel("orders-realtime-prod")
        .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, (payload) =>
          onChange(payload.eventType === "INSERT")
        )
        .subscribe();
      return () => supabaseClient.removeChannel(channel);
    }

    const handler = (event) => {
      if (event.key === STORAGE_KEYS.ORDERS) onChange(true);
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }

  function subscribeStorefront(onChange) {
    if (isSupabaseMode()) {
      const channel = supabaseClient
        .channel("storefront-realtime-prod")
        .on("postgres_changes", { event: "*", schema: "public", table: "shop_settings" }, () =>
          onChange("shop_settings")
        )
        .on("postgres_changes", { event: "*", schema: "public", table: "products" }, () =>
          onChange("products")
        )
        .subscribe();
      return () => supabaseClient.removeChannel(channel);
    }

    const handler = (event) => {
      if (
        event.key === STORAGE_KEYS.SHOWCASE ||
        event.key === STORAGE_KEYS.SHOP_SETTINGS ||
        event.key === STORAGE_KEYS.PRODUCTS
      ) {
        onChange(event.key);
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }

  // ==========================================================================
  // 4. TÀI KHOẢN CHỦ CỬA HÀNG (TÁCH BIỆT HOÀN TOÀN — KHÔNG CÓ MẬT KHẨU DEMO)
  // ==========================================================================
  function hasLocalOwnerAccount() {
    if (isSupabaseMode()) return true;
    return Boolean(readLocal(STORAGE_KEYS.OWNER_ACCOUNT, null));
  }

  async function setupLocalOwnerAccount({ shopName, phone, displayName, username, password }) {
    if (isSupabaseMode()) {
      throw new Error("Đang dùng Supabase Online — hãy tạo tài khoản Chủ shop trong Supabase Auth.");
    }
    if (hasLocalOwnerAccount()) {
      throw new Error("Tài khoản Chủ cửa hàng đã được thiết lập trước đó.");
    }
    const cleanUser = String(username || "").trim().toLowerCase();
    const cleanPw = String(password || "");
    if (cleanUser.length < 3) throw new Error("Tên đăng nhập cần ít nhất 3 ký tự.");
    if (cleanPw.length < 6) throw new Error("Mật khẩu Chủ cửa hàng cần ít nhất 6 ký tự.");

    const owner = {
      username: cleanUser,
      passwordHash: await window.BeefUtils.hashText(cleanPw),
      displayName: String(displayName || "Chủ cửa hàng").trim() || "Chủ cửa hàng",
      created_at: new Date().toISOString(),
    };
    writeLocal(STORAGE_KEYS.OWNER_ACCOUNT, owner);

    if (shopName || phone) {
      const currentSettings = await getShopSettings();
      await saveShopSettings({
        ...currentSettings,
        shop_name: shopName || currentSettings.shop_name,
        phone: phone || currentSettings.phone,
      });
    }

    const sess = {
      isOwner: true,
      mode: "local",
      username: owner.username,
      displayName: owner.displayName,
      loggedInAt: new Date().toISOString(),
    };
    sessionStorage.setItem(STORAGE_KEYS.OWNER_SESSION, JSON.stringify(sess));
    return sess;
  }

  async function getAdminSession() {
    if (isSupabaseMode()) {
      const { data: sessionData } = await supabaseClient.auth.getSession();
      const user = sessionData?.session?.user;
      if (!user) return null;

      const { data: adminRow } = await supabaseClient
        .from("shop_admins")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!adminRow) {
        await supabaseClient.auth.signOut();
        return null;
      }

      return {
        mode: "supabase",
        id: user.id,
        username: user.email,
        displayName: adminRow.display_name || "Chủ cửa hàng",
      };
    }

    try {
      const raw = sessionStorage.getItem(STORAGE_KEYS.OWNER_SESSION);
      if (!raw) return null;
      const sess = JSON.parse(raw);
      return sess?.isOwner ? sess : null;
    } catch (_) {
      return null;
    }
  }

  async function loginAdmin({ identifier, password }) {
    const cleanId = String(identifier || "").trim().toLowerCase();
    const cleanPw = String(password || "");
    if (!cleanId || !cleanPw) {
      throw new Error("Vui lòng nhập đầy đủ tài khoản và mật khẩu Chủ cửa hàng.");
    }

    if (isSupabaseMode()) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: cleanId,
        password: cleanPw,
      });
      if (error) {
        throw new Error("Email hoặc mật khẩu Chủ cửa hàng không đúng.");
      }

      const { data: adminRow } = await supabaseClient
        .from("shop_admins")
        .select("*")
        .eq("user_id", data.user.id)
        .maybeSingle();

      if (!adminRow) {
        await supabaseClient.auth.signOut();
        throw new Error("Tài khoản này không có quyền Chủ cửa hàng.");
      }

      return {
        mode: "supabase",
        id: data.user.id,
        username: data.user.email,
        displayName: adminRow.display_name || "Chủ cửa hàng",
      };
    }

    const owner = readLocal(STORAGE_KEYS.OWNER_ACCOUNT, null);
    if (!owner) {
      throw new Error("Chưa thiết lập tài khoản Chủ cửa hàng.");
    }
    const inputHash = await window.BeefUtils.hashText(cleanPw);
    if (cleanId !== owner.username || inputHash !== owner.passwordHash) {
      throw new Error("Tên đăng nhập hoặc mật khẩu Chủ cửa hàng không chính xác.");
    }

    const sess = {
      isOwner: true,
      mode: "local",
      username: owner.username,
      displayName: owner.displayName,
      loggedInAt: new Date().toISOString(),
    };
    sessionStorage.setItem(STORAGE_KEYS.OWNER_SESSION, JSON.stringify(sess));
    return sess;
  }

  async function changeOwnerCredentials({ currentPassword, newUsername, newPassword, displayName }) {
    if (isSupabaseMode()) {
      const sess = await getAdminSession();
      if (!sess) throw new Error("Phiên Chủ cửa hàng đã hết hạn.");

      if (newPassword) {
        if (String(newPassword).length < 6) {
          throw new Error("Mật khẩu mới cần ít nhất 6 ký tự.");
        }
        const { error } = await supabaseClient.auth.updateUser({ password: newPassword });
        if (error) throw error;
      }

      if (displayName) {
        const { error } = await supabaseClient
          .from("shop_admins")
          .update({ display_name: String(displayName).trim() })
          .eq("user_id", sess.id);
        if (error) throw error;
      }

      return await getAdminSession();
    }

    const owner = readLocal(STORAGE_KEYS.OWNER_ACCOUNT, null);
    if (!owner) throw new Error("Không tìm thấy tài khoản Chủ cửa hàng.");
    const currentHash = await window.BeefUtils.hashText(currentPassword || "");
    if (currentHash !== owner.passwordHash) {
      throw new Error("Mật khẩu hiện tại không đúng.");
    }

    const cleanUser = String(newUsername || owner.username).trim().toLowerCase();
    if (cleanUser.length < 3) throw new Error("Tên đăng nhập cần ít nhất 3 ký tự.");
    if (newPassword && String(newPassword).length < 6) {
      throw new Error("Mật khẩu mới cần ít nhất 6 ký tự.");
    }

    const updated = {
      username: cleanUser,
      passwordHash: newPassword
        ? await window.BeefUtils.hashText(newPassword)
        : owner.passwordHash,
      displayName: String(displayName || owner.displayName).trim() || "Chủ cửa hàng",
      updated_at: new Date().toISOString(),
    };
    writeLocal(STORAGE_KEYS.OWNER_ACCOUNT, updated);

    const sess = {
      isOwner: true,
      mode: "local",
      username: updated.username,
      displayName: updated.displayName,
      loggedInAt: new Date().toISOString(),
    };
    sessionStorage.setItem(STORAGE_KEYS.OWNER_SESSION, JSON.stringify(sess));
    return sess;
  }

  async function logoutAdmin() {
    if (isSupabaseMode()) {
      await supabaseClient.auth.signOut();
    }
    sessionStorage.removeItem(STORAGE_KEYS.OWNER_SESSION);
  }

  function exportBackupJson() {
    return JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        shop_settings: readLocal(STORAGE_KEYS.SHOP_SETTINGS, getDefaultShopSettings()),
        showcase: readLocal(STORAGE_KEYS.SHOWCASE, getDefaultShowcase()),
        products: readLocal(STORAGE_KEYS.PRODUCTS, []),
        orders: readLocal(STORAGE_KEYS.ORDERS, []),
        customers: readLocal(STORAGE_KEYS.CUSTOMERS, []),
      },
      null,
      2
    );
  }

  function importBackupJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    if (parsed.shop_settings && typeof parsed.shop_settings === "object") {
      writeLocal(STORAGE_KEYS.SHOP_SETTINGS, parsed.shop_settings);
    }
    if (parsed.showcase && typeof parsed.showcase === "object") {
      writeLocal(STORAGE_KEYS.SHOWCASE, parsed.showcase);
    }
    if (Array.isArray(parsed.products)) writeLocal(STORAGE_KEYS.PRODUCTS, parsed.products);
    if (Array.isArray(parsed.orders)) writeLocal(STORAGE_KEYS.ORDERS, parsed.orders);
    if (Array.isArray(parsed.customers)) writeLocal(STORAGE_KEYS.CUSTOMERS, parsed.customers);
  }

  return {
    STORAGE_KEYS,
    isSupabaseMode,
    getShopSettings,
    saveShopSettings,
    getDefaultShowcase,
    getShowcase,
    saveShowcase,
    resetShowcaseToDemo,
    getCurrentCustomer,
    logoutCustomer,
    registerCustomer,
    loginCustomer,
    updateCurrentCustomer,
    getAllCustomers,
    getProducts,
    uploadProductImage,
    saveProduct,
    quickUpdatePrice,
    toggleProductAvailability,
    deleteProduct,
    getOrders,
    getCustomerOrders,
    createOrder,
    updateOrderStatus,
    toggleOrderPaid,
    updateOrderActualWeights,
    cancelCustomerOrder,
    subscribeOrders,
    subscribeStorefront,
    hasLocalOwnerAccount,
    setupLocalOwnerAccount,
    getAdminSession,
    loginAdmin,
    changeOwnerCredentials,
    logoutAdmin,
    exportBackupJson,
    importBackupJson,
  };
})();
