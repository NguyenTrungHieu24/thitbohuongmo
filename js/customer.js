/**
 * Logic giao diện Khách hàng (Quét QR -> Tạo tài khoản -> Chọn thịt theo kg -> Đặt hàng)
 */
(() => {
  const U = window.BeefUtils;
  const Store = window.BeefStore;
  const CFG = window.SHOP_CONFIG;

  const state = {
    shopSettings: null,
    showcase: null,
    products: [],
    myOrders: [],
    activeCategory: "Tất cả",
    searchQuery: "",
    cart: [], // { product, ordered_kg, prep_style }
    selectedProduct: null,
    selectedKg: 1,
    selectedPrep: CFG.prepStyles[0] || "Để nguyên tảng",
    activeTab: "menu",
    authRole: "customer", // 'customer' | 'owner'
    pendingCheckoutAfterLogin: false,
    lastStorefrontSyncAt: 0,
  };

  async function refreshStorefrontData(force = false, showNotice = false) {
    const now = Date.now();
    if (!force && now - state.lastStorefrontSyncAt < 5000) return;
    state.lastStorefrontSyncAt = now;
    try {
      const prevShowcaseAt = state.showcase?.updated_at || "";
      await Promise.all([loadShopSettings(), loadShowcase(), loadProducts()]);
      applyShopBranding();
      renderShowcase();
      renderProducts();
      if (showNotice) {
        U.showToast("✓ Đã cập nhật ảnh & thực đơn mới nhất của cửa hàng!");
      } else if (prevShowcaseAt && state.showcase?.updated_at && state.showcase.updated_at !== prevShowcaseAt) {
        U.showToast("📸 Cửa hàng vừa cập nhật ảnh thịt tươi mới hôm nay!");
      }
    } catch (_) {}
  }

  // ==========================================================================
  // KHỞI TẠO ỨNG DỤNG
  // ==========================================================================
  async function init() {
    await Promise.all([loadShopSettings(), loadShowcase()]);
    applyShopBranding();
    if (window.BeefPWA) {
      window.BeefPWA.init({ appType: "customer", buttonSelector: "#btn-install-app" });
    }
    bindEvents();
    await loadProducts();
    renderShowcase();
    renderCategoryTabs();
    renderProducts();
    syncCustomerUI();

    const customer = Store.getCurrentCustomer();
    if (customer) {
      await loadMyOrdersBadge();
    }

    // Hỗ trợ mở thẳng hộp thoại đăng nhập nếu điều hướng có ?auth=customer hoặc ?auth=owner
    const params = new URLSearchParams(window.location.search);
    const authParam = params.get("auth");
    if (authParam === "owner") {
      openAuthModal({ role: "owner" });
    } else if (authParam === "customer" && !customer) {
      openAuthModal({ role: "customer", mode: "login" });
    }

    // Tự động cập nhật ngay khi chủ shop đăng ảnh mới mỗi ngày / đổi giá / cập nhật đơn
    Store.subscribeOrders(async () => {
      if (state.activeTab === "orders") {
        await renderMyOrders();
      }
      await loadMyOrdersBadge();
    });

    Store.subscribeStorefront(async () => {
      await refreshStorefrontData(true, false);
    });

    // Mỗi khi khách mở lại App từ màn hình chính (sang ngày mới hoặc quay lại tab) -> tự tải ảnh & giá mới nhất
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        refreshStorefrontData(false, false);
      }
    });
    window.addEventListener("online", () => {
      refreshStorefrontData(true, false);
    });
  }

  async function loadShopSettings() {
    state.shopSettings = await Store.getShopSettings();
    window.LIVE_SHOP_NAME = state.shopSettings.shop_name;
  }

  async function loadShowcase() {
    try {
      state.showcase = await Store.getShowcase();
    } catch (_) {
      state.showcase = Store.getDefaultShowcase();
    }
  }

  function renderShowcase() {
    const container = document.getElementById("home-showcase");
    if (!container) return;
    const sc = state.showcase;
    if (!sc || sc.enabled === false) {
      container.classList.add("hidden");
      container.innerHTML = "";
      return;
    }

    container.classList.remove("hidden");
    const hero = sc.hero || {};
    const heroImg = hero.image_url || "assets/images/showcase-hero.svg";
    const items = Array.isArray(sc.items) ? sc.items : [];

    const itemsHtml = items.length
      ? `
        <div class="space-y-2">
          <div class="flex items-center justify-between px-0.5">
            <h2 class="text-xs font-extrabold uppercase tracking-wide text-stone-700 flex items-center gap-1.5">
              <span>📸</span><span>Ảnh thịt tươi tại quầy</span>
            </h2>
            <span class="text-[11px] text-stone-400">Chạm ảnh để xem lớn</span>
          </div>
          <div class="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x">
            ${items
              .map(
                (it, idx) => `
              <article
                data-showcase-zoom-idx="${idx}"
                class="w-[72%] sm:w-56 shrink-0 snap-start bg-white rounded-2xl overflow-hidden border border-stone-200/90 shadow-xs cursor-zoom-in group transition hover:border-brand-300"
              >
                <div class="relative h-32 bg-stone-100 overflow-hidden">
                  <img
                    src="${U.escapeHtml(it.image_url || "assets/images/placeholder-beef.svg")}"
                    alt="${U.escapeHtml(it.title)}"
                    class="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                  />
                  ${
                    it.tag
                      ? `<span class="absolute top-2 left-2 bg-black/65 backdrop-blur-xs text-white text-[10px] font-bold px-2 py-0.5 rounded-full">${U.escapeHtml(it.tag)}</span>`
                      : ""
                  }
                  <span class="absolute bottom-2 right-2 bg-black/55 text-white text-[10px] px-1.5 py-0.5 rounded-md">🔍</span>
                </div>
                <div class="p-2.5 space-y-0.5">
                  <h3 class="font-bold text-xs text-stone-900 truncate">${U.escapeHtml(it.title)}</h3>
                  <p class="text-[11px] text-stone-500 line-clamp-2 leading-relaxed">${U.escapeHtml(it.caption || "")}</p>
                </div>
              </article>
            `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    const todayISO = U.getTodayISO();
    const isUpdatedToday = Boolean(sc.updated_date && sc.updated_date === todayISO);
    const timeSuffix = sc.updated_at ? ` • ${U.formatTimeVN(sc.updated_at)}` : "";
    let dateBadgeHtml = "";
    if (isUpdatedToday) {
      dateBadgeHtml = `
        <span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
          <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Ảnh thật hôm nay (${U.escapeHtml(U.formatDateShort(sc.updated_date))}${U.escapeHtml(timeSuffix)})</span>
        </span>
      `;
    } else if (sc.updated_date) {
      dateBadgeHtml = `
        <span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-700 bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-full">
          <span>📅</span>
          <span>Cập nhật ngày ${U.escapeHtml(U.formatDateVN(sc.updated_date))}${U.escapeHtml(timeSuffix)}</span>
        </span>
      `;
    } else {
      dateBadgeHtml = `
        <span class="inline-flex items-center gap-1.5 text-[11px] font-bold text-stone-700 bg-white border border-stone-200 px-2.5 py-1 rounded-full">
          <span>📅</span>
          <span>Trưng bày hôm nay (${U.escapeHtml(U.formatDateVN(todayISO))})</span>
        </span>
      `;
    }

    container.innerHTML = `
      <!-- Thanh ngày cập nhật ảnh mới nhất -->
      <div class="flex items-center justify-between gap-2">
        ${dateBadgeHtml}
        <button type="button" data-refresh-storefront="1" class="shrink-0 text-[11px] font-bold text-brand-700 bg-white hover:bg-brand-50 border border-stone-200 px-2.5 py-1 rounded-full transition">
          ↻ Xem ảnh mới
        </button>
      </div>

      <!-- Banner trưng bày chính -->
      <div
        data-showcase-hero-zoom="1"
        class="relative rounded-3xl overflow-hidden shadow-md border border-stone-200/80 bg-stone-900 cursor-zoom-in group"
      >
        <img
          src="${U.escapeHtml(heroImg)}"
          alt="${U.escapeHtml(hero.title || "Trưng bày thịt bò tươi")}"
          class="w-full h-48 sm:h-56 object-cover group-hover:scale-[1.02] transition duration-500"
        />
        <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/10"></div>
        ${
          hero.badge
            ? `<div class="absolute top-3 left-3 max-w-[78%] truncate bg-amber-400 text-stone-950 text-[10px] font-extrabold px-2.5 py-1 rounded-full shadow-sm">${U.escapeHtml(hero.badge)}</div>`
            : ""
        }
        <span class="absolute top-3 right-3 bg-black/55 backdrop-blur-xs text-white text-[10px] font-semibold px-2 py-1 rounded-lg">🔍 Xem ảnh</span>
        <div class="absolute inset-x-0 bottom-0 p-4 text-white space-y-1">
          <h2 class="text-base sm:text-lg font-extrabold leading-snug drop-shadow-xs">${U.escapeHtml(hero.title || "")}</h2>
          ${
            hero.subtitle
              ? `<p class="text-[11px] sm:text-xs text-white/90 line-clamp-2 leading-relaxed">${U.escapeHtml(hero.subtitle)}</p>`
              : ""
          }
        </div>
      </div>

      ${itemsHtml}
    `;
  }

  function applyShopBranding() {
    const s = state.shopSettings || {};
    const name = s.shop_name || CFG.shopName;
    const tagline = s.tagline || CFG.tagline;
    const phone = s.phone || CFG.phone;
    const zalo = s.zalo_url || `https://zalo.me/${phone}`;
    const address = s.address || CFG.address;
    const hours = s.open_hours || CFG.openHours;

    document.title = `${name} - Quét QR Đặt Thịt Bò`;
    document.getElementById("shop-name-header").textContent = name;
    document.getElementById("shop-tagline-header").textContent = tagline;
    document.getElementById("auth-shop-name").textContent = name;

    const callBtn = document.getElementById("header-call-btn");
    if (phone) {
      callBtn.href = `tel:${phone}`;
      callBtn.classList.remove("hidden");
    } else {
      callBtn.classList.add("hidden");
    }

    document.getElementById("shop-info-address").textContent = address || "Đang cập nhật";
    document.getElementById("shop-info-hours").textContent = hours || "Đang cập nhật";
    const phoneEl = document.getElementById("shop-info-phone");
    phoneEl.textContent = phone || "Chưa cập nhật";
    phoneEl.href = phone ? `tel:${phone}` : "#";

    const barAddr = document.getElementById("bar-shop-address");
    const barPhone = document.getElementById("bar-shop-phone");
    const barPhoneText = document.getElementById("bar-shop-phone-text");
    const barZalo = document.getElementById("bar-shop-zalo");
    if (barAddr) barAddr.textContent = address || "Đang cập nhật";
    if (barPhone && barPhoneText) {
      barPhone.href = phone ? `tel:${phone}` : "#";
      barPhoneText.textContent = phone || "";
      barPhone.classList.toggle("hidden", !phone);
    }
    if (barZalo) {
      barZalo.href = zalo;
      barZalo.classList.toggle("hidden", !phone);
    }

    const contactRow = document.getElementById("success-contact-row");
    const sCall = document.getElementById("success-call-link");
    const sZalo = document.getElementById("success-zalo-link");
    if (contactRow && phone) {
      contactRow.classList.remove("hidden");
      if (sCall) sCall.href = `tel:${phone}`;
      if (sZalo) sZalo.href = zalo;
    } else if (contactRow) {
      contactRow.classList.add("hidden");
    }

    // Khung giờ giao hàng
    const slotSelect = document.getElementById("co-slot");
    slotSelect.innerHTML = CFG.deliverySlots
      .map((slot) => `<option value="${U.escapeHtml(slot)}">${U.escapeHtml(slot)}</option>`)
      .join("");
  }

  async function loadProducts() {
    try {
      state.products = await Store.getProducts();
    } catch (err) {
      U.showToast("Không tải được thực đơn: " + err.message, "error");
    }
  }

  // ==========================================================================
  // TÀI KHOẢN 2 CHẾ ĐỘ (KHÁCH HÀNG / CHỦ CỬA HÀNG)
  // ==========================================================================
  async function openAuthModal(options = {}) {
    const role = typeof options === "string" ? "customer" : options.role || "customer";
    const mode = typeof options === "string" ? options : options.mode || "register";
    const forCheckout = typeof options === "object" && Boolean(options.forCheckout);

    const notice = document.getElementById("auth-checkout-notice");
    if (notice) {
      if (forCheckout && state.cart.length > 0) {
        notice.textContent = `🛒 Bạn đang chọn ${state.cart.length} món thịt — Đăng nhập hoặc tạo tài khoản Khách hàng để xác nhận đặt hàng nhé!`;
        notice.classList.remove("hidden");
      } else {
        notice.classList.add("hidden");
      }
    }

    const modal = document.getElementById("auth-modal");
    modal.classList.remove("hidden");
    await switchAuthRole(role);
    if (role === "customer") {
      switchAuthTab(mode);
    }
  }

  function closeAuthModal(clearPending = true) {
    document.getElementById("auth-modal").classList.add("hidden");
    if (clearPending) {
      state.pendingCheckoutAfterLogin = false;
    }
  }

  async function switchAuthRole(role) {
    state.authRole = role === "owner" ? "owner" : "customer";
    const isOwner = state.authRole === "owner";

    document.getElementById("auth-customer-panel").classList.toggle("hidden", isOwner);
    document.getElementById("auth-owner-panel").classList.toggle("hidden", !isOwner);

    const custBtn = document.getElementById("auth-role-customer");
    const ownerBtn = document.getElementById("auth-role-owner");

    custBtn.className = !isOwner
      ? "p-2.5 rounded-2xl border-2 border-brand-700 bg-brand-50 text-brand-700 text-left transition"
      : "p-2.5 rounded-2xl border-2 border-stone-200 bg-white text-stone-600 hover:border-stone-300 text-left transition";
    ownerBtn.className = isOwner
      ? "p-2.5 rounded-2xl border-2 border-stone-900 bg-stone-900 text-white text-left transition"
      : "p-2.5 rounded-2xl border-2 border-stone-200 bg-white text-stone-600 hover:border-stone-300 text-left transition";

    if (isOwner) {
      await syncOwnerModalState();
    }
  }

  async function syncOwnerModalState() {
    const alreadyBox = document.getElementById("owner-already-logged-box");
    const setupForm = document.getElementById("owner-modal-setup-form");
    const loginForm = document.getElementById("owner-modal-login-form");

    if (Store.isSupabaseMode()) {
      document.getElementById("om-login-id-label").textContent = "Email Chủ cửa hàng";
      const inp = document.getElementById("om-login-username");
      inp.type = "email";
      inp.placeholder = "chu-shop@email.com";
    }

    const session = await Store.getAdminSession();
    if (session) {
      document.getElementById("owner-active-name").textContent = `${session.displayName} (${session.username})`;
      alreadyBox.classList.remove("hidden");
      setupForm.classList.add("hidden");
      loginForm.classList.add("hidden");
      return;
    }

    alreadyBox.classList.add("hidden");
    if (!Store.isSupabaseMode() && !Store.hasLocalOwnerAccount()) {
      setupForm.classList.remove("hidden");
      loginForm.classList.add("hidden");
    } else {
      setupForm.classList.add("hidden");
      loginForm.classList.remove("hidden");
    }
  }

  function switchAuthTab(mode) {
    const isReg = mode === "register";
    document.getElementById("register-form").classList.toggle("hidden", !isReg);
    document.getElementById("login-form").classList.toggle("hidden", isReg);

    const regBtn = document.getElementById("auth-tab-register");
    const logBtn = document.getElementById("auth-tab-login");

    regBtn.className = isReg
      ? "py-2 rounded-lg text-xs font-bold bg-white text-brand-700 shadow-xs transition"
      : "py-2 rounded-lg text-xs font-semibold text-stone-600 transition";
    logBtn.className = !isReg
      ? "py-2 rounded-lg text-xs font-bold bg-white text-brand-700 shadow-xs transition"
      : "py-2 rounded-lg text-xs font-semibold text-stone-600 transition";
  }

  function syncCustomerUI() {
    const customer = Store.getCurrentCustomer();
    const banner = document.getElementById("customer-banner");
    const headerLoginBtn = document.getElementById("header-login-btn");
    const guestCard = document.getElementById("profile-guest-card");
    const loggedInCard = document.getElementById("profile-logged-in-card");

    if (!customer) {
      banner.classList.add("hidden");
      headerLoginBtn?.classList.remove("hidden");
      guestCard?.classList.remove("hidden");
      loggedInCard?.classList.add("hidden");
      return;
    }

    banner.classList.remove("hidden");
    headerLoginBtn?.classList.add("hidden");
    guestCard?.classList.add("hidden");
    loggedInCard?.classList.remove("hidden");
    document.getElementById("banner-customer-name").textContent = customer.full_name;
    document.getElementById("banner-customer-address").textContent = customer.address;

    // Trang Hồ sơ cá nhân
    document.getElementById("profile-avatar").textContent = (customer.full_name || "K")
      .trim()
      .charAt(0)
      .toUpperCase();
    document.getElementById("profile-display-name").textContent = customer.full_name;
    document.getElementById("profile-display-phone").textContent = `SĐT: ${customer.phone}`;
    document.getElementById("profile-input-name").value = customer.full_name || "";
    document.getElementById("profile-input-address").value = customer.address || "";
    document.getElementById("profile-input-pin").value = "";
  }

  // ==========================================================================
  // HIỂN THỊ MENU THỊT BÒ & BỘ LỌC
  // ==========================================================================
  function renderCategoryTabs() {
    const container = document.getElementById("category-tabs");
    container.innerHTML = CFG.categories
      .map((cat) => {
        const active = cat === state.activeCategory;
        return `
          <button
            type="button"
            data-cat="${U.escapeHtml(cat)}"
            class="shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
              active
                ? "bg-brand-700 text-white border-brand-700 shadow-sm"
                : "bg-white text-stone-600 border-stone-200 hover:border-brand-300"
            }"
          >
            ${U.escapeHtml(cat)}
          </button>
        `;
      })
      .join("");
  }

  function renderProducts() {
    const grid = document.getElementById("product-grid");
    const q = state.searchQuery.trim().toLowerCase();

    const filtered = state.products.filter((p) => {
      const matchCat =
        state.activeCategory === "Tất cả" || p.category === state.activeCategory;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q);
      return matchCat && matchSearch;
    });

    if (filtered.length === 0) {
      grid.innerHTML =
        state.products.length === 0
          ? `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200 space-y-2">
          <div class="text-3xl">🥩</div>
          <p class="text-sm font-bold text-stone-800">Thực đơn thịt bò đang được cập nhật</p>
          <p class="text-xs text-stone-500">Chủ cửa hàng chưa đăng các phần thịt hôm nay. Vui lòng quay lại sau ít phút!</p>
        </div>
      `
          : `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200 text-stone-500 text-sm">
          Không tìm thấy loại thịt bò phù hợp.
        </div>
      `;
      return;
    }

    grid.innerHTML = filtered
      .map((p) => {
        const imgSrc = p.image_url || "assets/images/placeholder-beef.svg";
        const inCartKg = state.cart
          .filter((c) => c.product.id === p.id)
          .reduce((s, c) => s + c.ordered_kg, 0);

        return `
          <article class="bg-white rounded-2xl overflow-hidden shadow-xs border border-stone-200/90 flex gap-3 p-3 transition ${
            p.is_available ? "" : "opacity-65"
          }">
            <div class="relative w-28 h-28 shrink-0 rounded-xl overflow-hidden bg-stone-100 cursor-zoom-in" data-zoom-id="${U.escapeHtml(p.id)}">
              <img
                src="${U.escapeHtml(imgSrc)}"
                alt="${U.escapeHtml(p.name)}"
                onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22><rect width=%22100%25%22 height=%22100%25%22 fill=%22%23f5ebe6%22/><text x=%2250%25%22 y=%2252%25%22 dominant-baseline=%22middle%22 text-anchor=%22middle%22 font-size=%2244%22>🥩</text></svg>'"
                class="w-full h-full object-cover"
              />
              <span class="absolute bottom-1 right-1 bg-black/55 text-white text-[10px] px-1.5 py-0.5 rounded-md">🔍 Ảnh thật</span>
              ${
                !p.is_available
                  ? `<div class="absolute inset-0 bg-black/50 flex items-center justify-center"><span class="bg-stone-900 text-white text-[11px] font-bold px-2 py-1 rounded-lg">Tạm hết</span></div>`
                  : ""
              }
            </div>

            <div class="flex-1 min-w-0 flex flex-col justify-between">
              <div>
                <div class="flex items-start justify-between gap-2">
                  <h3 class="font-bold text-stone-900 text-sm leading-snug">${U.escapeHtml(p.name)}</h3>
                  ${
                    inCartKg > 0
                      ? `<span class="shrink-0 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded-md">Đã chọn ${U.formatKg(inCartKg, p.unit_label)}</span>`
                      : ""
                  }
                </div>
                <p class="text-[11px] text-stone-500 line-clamp-2 mt-0.5">${U.escapeHtml(p.description || "")}</p>
              </div>

              <div class="flex items-end justify-between gap-2 mt-2">
                <div>
                  <div class="text-base font-extrabold text-brand-700 leading-none">${U.formatVND(p.price_per_kg)}</div>
                  <div class="text-[11px] text-stone-400 mt-0.5">/ ${U.escapeHtml(p.unit_label || "kg")}</div>
                </div>
                <button
                  type="button"
                  data-select-product="${U.escapeHtml(p.id)}"
                  ${!p.is_available ? "disabled" : ""}
                  class="px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                    p.is_available
                      ? "bg-brand-700 hover:bg-brand-800 text-white shadow-xs active:scale-95"
                      : "bg-stone-200 text-stone-400 cursor-not-allowed"
                  }"
                >
                  ${p.is_available ? "+ Chọn kg" : "Hết hàng"}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // ==========================================================================
  // MODAL CHỌN SỐ KG & KIỂU THÁI
  // ==========================================================================
  function openProductModal(productId) {
    const product = state.products.find((p) => p.id === productId);
    if (!product || !product.is_available) return;

    state.selectedProduct = product;
    state.selectedKg = Math.max(product.min_kg || 0.5, 1);
    state.selectedPrep = CFG.prepStyles[0] || "Để nguyên tảng";

    document.getElementById("pm-img").src = product.image_url || "assets/images/placeholder-beef.svg";
    document.getElementById("pm-name").textContent = product.name;
    document.getElementById("pm-price").textContent = `${U.formatVND(product.price_per_kg)} / ${product.unit_label || "kg"}`;
    document.getElementById("pm-desc").textContent = product.description || "";
    document.getElementById("pm-unit-label").textContent = product.unit_label || "kg";
    document.getElementById("pm-unit-inline").textContent = product.unit_label || "kg";

    const kgInput = document.getElementById("pm-kg-input");
    kgInput.step = String(product.step_kg || 0.1);
    kgInput.min = String(product.min_kg || 0.1);
    kgInput.value = String(state.selectedKg);

    renderProductModalControls();
    document.getElementById("product-modal").classList.remove("hidden");
  }

  function renderProductModalControls() {
    const product = state.selectedProduct;
    if (!product) return;

    const unit = product.unit_label || "kg";
    document.getElementById("pm-quick-weights").innerHTML = CFG.quickWeights
      .map((w) => {
        const active = Math.abs(state.selectedKg - w) < 0.001;
        return `
          <button
            type="button"
            data-quick-kg="${w}"
            class="py-2 rounded-xl text-xs font-bold border transition ${
              active
                ? "bg-brand-700 text-white border-brand-700"
                : "bg-white text-stone-700 border-stone-200 hover:border-brand-300"
            }"
          >
            ${w} ${U.escapeHtml(unit)}
          </button>
        `;
      })
      .join("");

    document.getElementById("pm-prep-styles").innerHTML = CFG.prepStyles
      .map((style) => {
        const active = state.selectedPrep === style;
        return `
          <button
            type="button"
            data-prep-style="${U.escapeHtml(style)}"
            class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
              active
                ? "bg-brand-50 text-brand-700 border-brand-700 font-bold"
                : "bg-white text-stone-600 border-stone-200"
            }"
          >
            ${U.escapeHtml(style)}
          </button>
        `;
      })
      .join("");

    document.getElementById("pm-kg-input").value = String(state.selectedKg);
    const subtotal = Math.round(state.selectedKg * product.price_per_kg);
    document.getElementById("pm-subtotal").textContent = U.formatVND(subtotal);
  }

  function closeProductModal() {
    document.getElementById("product-modal").classList.add("hidden");
  }

  // ==========================================================================
  // GIỎ HÀNG & ĐẶT HÀNG
  // ==========================================================================
  function addToCart() {
    const product = state.selectedProduct;
    if (!product) return;

    const kg = Math.max(0.1, Math.round(Number(state.selectedKg) * 100) / 100);
    const existing = state.cart.find(
      (c) => c.product.id === product.id && c.prep_style === state.selectedPrep
    );

    if (existing) {
      existing.ordered_kg = Math.round((existing.ordered_kg + kg) * 100) / 100;
    } else {
      state.cart.push({
        product,
        ordered_kg: kg,
        prep_style: state.selectedPrep,
      });
    }

    closeProductModal();
    updateCartBar();
    renderProducts();
    U.showToast(`Đã thêm ${U.formatKg(kg, product.unit_label)} ${product.name}`);
  }

  function updateCartBar() {
    const bar = document.getElementById("floating-cart-bar");
    if (state.cart.length === 0 || state.activeTab !== "menu") {
      bar.classList.add("hidden");
      return;
    }

    const totalKg =
      Math.round(state.cart.reduce((s, c) => s + c.ordered_kg, 0) * 100) / 100;
    const totalAmount = state.cart.reduce(
      (s, c) => s + Math.round(c.ordered_kg * c.product.price_per_kg),
      0
    );

    document.getElementById("cart-bar-count").textContent = `${state.cart.length} món`;
    document.getElementById("cart-bar-kg").textContent = `Tổng ${totalKg} kg`;
    document.getElementById("cart-bar-total").textContent = U.formatVND(totalAmount);
    bar.classList.remove("hidden");
  }

  function openCartModal() {
    const customer = Store.getCurrentCustomer();
    if (!customer) {
      state.pendingCheckoutAfterLogin = true;
      openAuthModal({ role: "customer", mode: "register", forCheckout: true });
      return;
    }

    document.getElementById("co-name").value = customer.full_name || "";
    document.getElementById("co-phone").value = customer.phone || "";
    document.getElementById("co-address").value = customer.address || "";

    const dateInput = document.getElementById("co-date-input");
    const today = U.getTodayISO();
    dateInput.min = today;
    if (!dateInput.value || dateInput.value < today) {
      dateInput.value = today;
    }
    syncDeliveryDateButtons();
    renderCartItems();
    document.getElementById("cart-modal").classList.remove("hidden");
  }

  function closeCartModal() {
    document.getElementById("cart-modal").classList.add("hidden");
  }

  function syncDeliveryDateButtons() {
    const val = document.getElementById("co-date-input").value;
    const todayBtn = document.getElementById("co-date-today");
    const tmrBtn = document.getElementById("co-date-tomorrow");
    const isToday = val === U.getTodayISO();
    const isTmr = val === U.getTomorrowISO();

    todayBtn.className = isToday
      ? "py-2 rounded-xl border text-xs font-bold border-brand-700 bg-brand-50 text-brand-700"
      : "py-2 rounded-xl border text-xs font-semibold border-stone-200 text-stone-600";
    tmrBtn.className = isTmr
      ? "py-2 rounded-xl border text-xs font-bold border-brand-700 bg-brand-50 text-brand-700"
      : "py-2 rounded-xl border text-xs font-semibold border-stone-200 text-stone-600";
  }

  function renderCartItems() {
    const list = document.getElementById("cart-items-list");
    if (state.cart.length === 0) {
      closeCartModal();
      updateCartBar();
      return;
    }

    list.innerHTML = state.cart
      .map((item, idx) => {
        const sub = Math.round(item.ordered_kg * item.product.price_per_kg);
        return `
          <div class="flex items-center justify-between gap-2 bg-stone-50 rounded-xl p-3 border border-stone-200">
            <div class="min-w-0">
              <div class="font-bold text-sm text-stone-900 truncate">${U.escapeHtml(item.product.name)}</div>
              <div class="text-xs text-stone-500">
                <strong class="text-brand-700">${U.formatKg(item.ordered_kg, item.product.unit_label)}</strong>
                • ${U.escapeHtml(item.prep_style)}
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <div class="text-right">
                <div class="text-sm font-extrabold text-stone-900">${U.formatVND(sub)}</div>
                <div class="flex items-center gap-1 justify-end mt-0.5">
                  <button type="button" data-cart-dec="${idx}" class="w-6 h-6 rounded bg-white border border-stone-300 text-xs font-bold">−</button>
                  <button type="button" data-cart-inc="${idx}" class="w-6 h-6 rounded bg-white border border-stone-300 text-xs font-bold">+</button>
                  <button type="button" data-cart-del="${idx}" class="w-6 h-6 rounded bg-red-50 text-red-600 text-xs font-bold ml-1">✕</button>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    const totalKg =
      Math.round(state.cart.reduce((s, c) => s + c.ordered_kg, 0) * 100) / 100;
    const totalAmount = state.cart.reduce(
      (s, c) => s + Math.round(c.ordered_kg * c.product.price_per_kg),
      0
    );
    document.getElementById("co-total-kg").textContent = `${totalKg} kg`;
    document.getElementById("co-total-amount").textContent = U.formatVND(totalAmount);
  }

  async function submitCheckout(e) {
    e.preventDefault();
    const customer = Store.getCurrentCustomer();
    const deliveryType =
      document.querySelector('input[name="delivery_type"]:checked')?.value || "delivery";
    const paymentMethod =
      document.querySelector('input[name="payment_method"]:checked')?.value || "cod";

    const submitBtn = document.getElementById("co-submit-btn");
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang gửi đơn hàng...";

    try {
      const order = await Store.createOrder({
        customer_id: customer?.id || null,
        customer_name: document.getElementById("co-name").value,
        customer_phone: document.getElementById("co-phone").value,
        delivery_address: document.getElementById("co-address").value,
        delivery_type: deliveryType,
        delivery_date: document.getElementById("co-date-input").value,
        delivery_slot: document.getElementById("co-slot").value,
        payment_method: paymentMethod,
        note: document.getElementById("co-note").value,
        items: state.cart.map((c) => ({
          product_id: c.product.id,
          product_name: c.product.name,
          price_per_kg: c.product.price_per_kg,
          ordered_kg: c.ordered_kg,
          prep_style: c.prep_style,
        })),
      });

      state.cart = [];
      closeCartModal();
      updateCartBar();
      renderProducts();
      await loadMyOrdersBadge();
      showSuccessModal(order);
    } catch (err) {
      U.showToast(err.message || "Không thể đặt hàng", "error");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Xác nhận đặt hàng ngay";
    }
  }

  function showSuccessModal(order) {
    document.getElementById("success-order-code").textContent = `#${order.order_code}`;

    const itemsHtml = (order.items || [])
      .map(
        (it) =>
          `<div class="flex justify-between gap-2">
            <span>• ${U.escapeHtml(it.product_name)} <strong>(${U.formatKg(it.ordered_kg)})</strong> - ${U.escapeHtml(it.prep_style)}</span>
            <span class="font-semibold shrink-0">${U.formatVND(it.subtotal)}</span>
          </div>`
      )
      .join("");

    document.getElementById("success-order-summary").innerHTML = `
      <div class="font-bold text-stone-800 pb-1 border-b border-stone-200">
        📅 Giao: ${U.escapeHtml(U.formatDateVN(order.delivery_date))} • ${U.escapeHtml(order.delivery_slot)}
      </div>
      <div class="space-y-1 py-1">${itemsHtml}</div>
      <div class="pt-1.5 border-t border-stone-200 flex justify-between font-extrabold text-sm text-brand-700">
        <span>Tổng cộng (${order.total_kg} kg):</span>
        <span>${U.formatVND(order.total_amount)}</span>
      </div>
      <div class="text-[11px] text-stone-500 pt-1">📍 ${U.escapeHtml(order.delivery_address)}</div>
    `;

    const qrBox = document.getElementById("success-vietqr-box");
    const s = state.shopSettings || {};
    if (order.payment_method === "transfer" && s.bank_account_no) {
      const qrUrl = U.buildVietQrUrl(order.total_amount, order.order_code, s);
      document.getElementById("success-vietqr-img").src = qrUrl;
      document.getElementById("success-bank-info").textContent = `${s.bank_id} • STK: ${s.bank_account_no} • ${s.bank_account_name}`;
      qrBox.classList.remove("hidden");
    } else {
      qrBox.classList.add("hidden");
    }

    document.getElementById("success-modal").classList.remove("hidden");
  }

  // ==========================================================================
  // TAB ĐƠN HÀNG CỦA TÔI
  // ==========================================================================
  async function loadMyOrdersBadge() {
    const customer = Store.getCurrentCustomer();
    const badge = document.getElementById("nav-orders-badge");
    if (!customer) {
      badge.classList.add("hidden");
      return;
    }
    try {
      const orders = await Store.getCustomerOrders(customer);
      const activeCount = orders.filter(
        (o) => o.status !== "completed" && o.status !== "cancelled"
      ).length;
      if (activeCount > 0) {
        badge.textContent = String(activeCount);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    } catch (_) {
      badge.classList.add("hidden");
    }
  }

  async function renderMyOrders() {
    const container = document.getElementById("my-orders-list");
    const customer = Store.getCurrentCustomer();
    if (!customer) {
      container.innerHTML = `
        <div class="bg-white rounded-2xl p-7 text-center border border-stone-200 space-y-3">
          <div class="text-3xl">📋</div>
          <p class="text-sm font-bold text-stone-800">Đăng nhập để xem đơn hàng của bạn</p>
          <p class="text-xs text-stone-500">Bạn có thể xem thực đơn thoải mái trước, chỉ cần đăng nhập bằng SĐT khi đặt mua hoặc theo dõi đơn.</p>
          <button type="button" data-open-customer-auth="login" class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold shadow-xs transition">
            <span>👤</span><span>Đăng nhập / Tạo tài khoản</span>
          </button>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="bg-white rounded-2xl p-6 text-center border border-stone-200 text-xs text-stone-500">
        Đang tải danh sách đơn hàng của bạn...
      </div>
    `;

    let orders = [];
    try {
      orders = await Store.getCustomerOrders(customer);
    } catch (err) {
      container.innerHTML = `
        <div class="bg-white rounded-2xl p-6 text-center border border-red-200 space-y-3">
          <div class="text-2xl">⚠️</div>
          <p class="text-sm font-bold text-red-700">Không tải được đơn hàng</p>
          <p class="text-xs text-stone-600">${U.escapeHtml(err.message || "Vui lòng đăng nhập lại hoặc thử làm mới.")}</p>
          <div class="flex items-center justify-center gap-2">
            <button type="button" data-open-customer-auth="login" class="px-4 py-2 rounded-xl bg-brand-700 text-white text-xs font-bold">
              Đăng nhập lại
            </button>
          </div>
        </div>
      `;
      return;
    }
    state.myOrders = orders;
    if (orders.length === 0) {
      container.innerHTML = `
        <div class="bg-white rounded-2xl p-8 text-center border border-stone-200 space-y-2">
          <div class="text-3xl">🥩</div>
          <p class="text-sm font-semibold text-stone-700">Chưa có đơn đặt thịt nào cho SĐT ${U.escapeHtml(customer.phone || "")}</p>
          <p class="text-xs text-stone-400">Hãy chọn các phần thịt tươi ngon ở mục Đặt thịt nhé! (Nếu bạn đặt bằng SĐT khác, hãy đổi tài khoản để xem.)</p>
        </div>
      `;
      return;
    }

    container.innerHTML = orders
      .map((o) => {
        const meta = U.STATUS_META[o.status] || U.STATUS_META.new;
        const itemsHtml = (o.items || [])
          .map((it) => {
            const kgDisplay =
              it.actual_kg && it.actual_kg !== it.ordered_kg
                ? `${U.formatKg(it.actual_kg)} <span class="text-[10px] text-amber-700">(đặt ${it.ordered_kg}kg)</span>`
                : U.formatKg(it.ordered_kg);
            return `<div class="flex justify-between text-xs text-stone-700">
              <span>• ${U.escapeHtml(it.product_name)} <strong>${kgDisplay}</strong> <span class="text-stone-400">(${U.escapeHtml(it.prep_style)})</span></span>
              <span class="font-semibold shrink-0">${U.formatVND(it.subtotal)}</span>
            </div>`;
          })
          .join("");

        return `
          <div class="bg-white rounded-2xl p-4 shadow-xs border border-stone-200 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div>
                <span class="font-extrabold text-sm text-stone-900">#${U.escapeHtml(o.order_code)}</span>
                <span class="text-[11px] text-stone-400 ml-1.5">${U.formatTimeVN(o.created_at)}</span>
              </div>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}">
                ${U.escapeHtml(meta.label)}
              </span>
            </div>

            <div class="text-xs text-stone-600 bg-stone-50 rounded-xl px-3 py-2 space-y-0.5">
              <div>📅 <strong>${U.escapeHtml(U.formatDateVN(o.delivery_date))}</strong> • ${U.escapeHtml(o.delivery_slot)}</div>
              <div>📍 ${U.escapeHtml(o.delivery_address)}</div>
            </div>

            <div class="space-y-1">${itemsHtml}</div>

            <div class="pt-2 border-t border-stone-100 flex items-center justify-between">
              <span class="text-xs text-stone-500">
                ${o.payment_method === "transfer" ? "🏦 Chuyển khoản" : "💵 Tiền mặt"} •
                <strong class="${o.is_paid ? "text-emerald-700" : "text-amber-700"}">${o.is_paid ? "Đã thanh toán" : "Chưa thanh toán"}</strong>
              </span>
              <span class="text-base font-extrabold text-brand-700">${U.formatVND(o.total_amount)}</span>
            </div>

            <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
              ${
                o.payment_method === "transfer" && !o.is_paid && o.status !== "cancelled"
                  ? `<button type="button" data-show-order-qr="${U.escapeHtml(o.id)}" class="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold">🏦 Hiện mã VietQR</button>`
                  : ""
              }
              <button type="button" data-reorder="${U.escapeHtml(o.id)}" class="px-3 py-1.5 rounded-xl bg-brand-50 text-brand-700 border border-brand-200 text-xs font-bold">↻ Đặt lại đơn này</button>
              ${
                o.status === "new"
                  ? `<button type="button" data-cancel-my-order="${U.escapeHtml(o.id)}" class="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-red-50 hover:text-red-700 text-stone-600 text-xs font-bold">Hủy đơn</button>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ==========================================================================
  // CHUYỂN TAB ĐIỀU HƯỚNG
  // ==========================================================================
  async function switchTab(tab) {
    state.activeTab = tab;
    document.getElementById("view-menu").classList.toggle("hidden", tab !== "menu");
    document.getElementById("view-orders").classList.toggle("hidden", tab !== "orders");
    document.getElementById("view-profile").classList.toggle("hidden", tab !== "profile");

    document.querySelectorAll(".nav-tab").forEach((btn) => {
      const active = btn.dataset.nav === tab;
      btn.classList.toggle("text-brand-700", active);
      btn.classList.toggle("font-bold", active);
      btn.classList.toggle("text-stone-500", !active);
      btn.classList.toggle("font-medium", !active);
    });

    updateCartBar();
    if (tab === "orders") {
      await renderMyOrders();
    } else if (tab === "profile") {
      syncCustomerUI();
    }
  }

  // ==========================================================================
  // GẮN SỰ KIỆN
  // ==========================================================================
  function bindEvents() {
    // Nav tabs
    document.querySelectorAll(".nav-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.nav));
    });

    document.getElementById("banner-edit-profile").addEventListener("click", () => {
      switchTab("profile");
    });

    // Header login & guest profile buttons
    document.getElementById("header-login-btn")?.addEventListener("click", () => {
      openAuthModal({ role: "customer", mode: "login" });
    });
    document.getElementById("guest-btn-customer-login")?.addEventListener("click", () => {
      openAuthModal({ role: "customer", mode: "register" });
    });
    document.getElementById("guest-btn-owner-login")?.addEventListener("click", () => {
      openAuthModal({ role: "owner" });
    });
    document.getElementById("profile-switch-owner-btn")?.addEventListener("click", () => {
      openAuthModal({ role: "owner" });
    });

    // Click phóng to ảnh trưng bày trang chủ hoặc bấm làm mới ảnh mới nhất
    document.getElementById("home-showcase")?.addEventListener("click", (e) => {
      const refreshBtn = e.target.closest("[data-refresh-storefront]");
      if (refreshBtn) {
        refreshStorefrontData(true, true);
        return;
      }
      const heroBox = e.target.closest("[data-showcase-hero-zoom]");
      if (heroBox && state.showcase?.hero) {
        const h = state.showcase.hero;
        document.getElementById("lightbox-img").src =
          h.image_url || "assets/images/showcase-hero.svg";
        document.getElementById("lightbox-caption").textContent = h.title || "";
        document.getElementById("lightbox-modal").classList.remove("hidden");
        return;
      }
      const itemBox = e.target.closest("[data-showcase-zoom-idx]");
      if (itemBox && state.showcase?.items) {
        const it = state.showcase.items[Number(itemBox.dataset.showcaseZoomIdx)];
        if (it) {
          document.getElementById("lightbox-img").src =
            it.image_url || "assets/images/placeholder-beef.svg";
          document.getElementById("lightbox-caption").textContent = `${it.title}${
            it.caption ? ` — ${it.caption}` : ""
          }`;
          document.getElementById("lightbox-modal").classList.remove("hidden");
        }
      }
    });

    // Search & Category filter
    document.getElementById("menu-search").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderProducts();
    });

    document.getElementById("category-tabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cat]");
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      renderCategoryTabs();
      renderProducts();
    });

    // Click product grid (select product or zoom photo)
    document.getElementById("product-grid").addEventListener("click", (e) => {
      const selectBtn = e.target.closest("[data-select-product]");
      if (selectBtn) {
        openProductModal(selectBtn.dataset.selectProduct);
        return;
      }
      const zoomBox = e.target.closest("[data-zoom-id]");
      if (zoomBox) {
        const p = state.products.find((item) => item.id === zoomBox.dataset.zoomId);
        if (p) {
          document.getElementById("lightbox-img").src = p.image_url || "assets/images/placeholder-beef.svg";
          document.getElementById("lightbox-caption").textContent = `${p.name} — ${U.formatVND(p.price_per_kg)}/${p.unit_label || "kg"}`;
          document.getElementById("lightbox-modal").classList.remove("hidden");
        }
      }
    });

    document.getElementById("lightbox-close").addEventListener("click", () => {
      document.getElementById("lightbox-modal").classList.add("hidden");
    });
    document.getElementById("lightbox-modal").addEventListener("click", (e) => {
      if (e.target.id === "lightbox-modal") {
        document.getElementById("lightbox-modal").classList.add("hidden");
      }
    });

    // Product modal controls
    document.getElementById("pm-close").addEventListener("click", closeProductModal);
    document.getElementById("product-modal").addEventListener("click", (e) => {
      if (e.target.id === "product-modal") closeProductModal();
    });

    document.getElementById("pm-quick-weights").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-quick-kg]");
      if (!btn) return;
      state.selectedKg = Number(btn.dataset.quickKg);
      renderProductModalControls();
    });

    document.getElementById("pm-prep-styles").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-prep-style]");
      if (!btn) return;
      state.selectedPrep = btn.dataset.prepStyle;
      renderProductModalControls();
    });

    document.getElementById("pm-dec").addEventListener("click", () => {
      const step = state.selectedProduct?.step_kg || 0.1;
      const min = state.selectedProduct?.min_kg || 0.1;
      state.selectedKg = Math.max(min, Math.round((state.selectedKg - step) * 100) / 100);
      renderProductModalControls();
    });

    document.getElementById("pm-inc").addEventListener("click", () => {
      const step = state.selectedProduct?.step_kg || 0.1;
      state.selectedKg = Math.round((state.selectedKg + step) * 100) / 100;
      renderProductModalControls();
    });

    document.getElementById("pm-kg-input").addEventListener("input", (e) => {
      const val = parseFloat(e.target.value);
      if (!Number.isNaN(val) && val > 0) {
        state.selectedKg = Math.round(val * 100) / 100;
        const subtotal = Math.round(state.selectedKg * (state.selectedProduct?.price_per_kg || 0));
        document.getElementById("pm-subtotal").textContent = U.formatVND(subtotal);
      }
    });

    document.getElementById("pm-add-btn").addEventListener("click", addToCart);

    // Cart modal
    document.getElementById("open-cart-btn").addEventListener("click", openCartModal);
    document.getElementById("cart-close").addEventListener("click", closeCartModal);
    document.getElementById("cart-items-list").addEventListener("click", (e) => {
      const dec = e.target.closest("[data-cart-dec]");
      const inc = e.target.closest("[data-cart-inc]");
      const del = e.target.closest("[data-cart-del]");

      if (dec) {
        const idx = Number(dec.dataset.cartDec);
        const step = state.cart[idx].product.step_kg || 0.1;
        state.cart[idx].ordered_kg = Math.max(
          step,
          Math.round((state.cart[idx].ordered_kg - step) * 100) / 100
        );
        renderCartItems();
        updateCartBar();
        renderProducts();
      } else if (inc) {
        const idx = Number(inc.dataset.cartInc);
        const step = state.cart[idx].product.step_kg || 0.1;
        state.cart[idx].ordered_kg =
          Math.round((state.cart[idx].ordered_kg + step) * 100) / 100;
        renderCartItems();
        updateCartBar();
        renderProducts();
      } else if (del) {
        const idx = Number(del.dataset.cartDel);
        state.cart.splice(idx, 1);
        renderCartItems();
        updateCartBar();
        renderProducts();
      }
    });

    // Delivery type toggle
    document.querySelectorAll('input[name="delivery_type"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        const isPickup = radio.value === "pickup" && radio.checked;
        document.getElementById("co-address-wrap").classList.toggle("hidden", isPickup);
        document.getElementById("co-address").required = !isPickup;
      });
    });

    // Delivery date quick buttons
    document.getElementById("co-date-today").addEventListener("click", () => {
      document.getElementById("co-date-input").value = U.getTodayISO();
      syncDeliveryDateButtons();
    });
    document.getElementById("co-date-tomorrow").addEventListener("click", () => {
      document.getElementById("co-date-input").value = U.getTomorrowISO();
      syncDeliveryDateButtons();
    });
    document.getElementById("co-date-input").addEventListener("change", syncDeliveryDateButtons);

    document.getElementById("checkout-form").addEventListener("submit", submitCheckout);

    // Success modal buttons
    document.getElementById("success-continue").addEventListener("click", () => {
      document.getElementById("success-modal").classList.add("hidden");
      switchTab("menu");
    });
    document.getElementById("success-view-orders").addEventListener("click", () => {
      document.getElementById("success-modal").classList.add("hidden");
      switchTab("orders");
    });

    // Refresh orders & thao tác trên đơn hàng của tôi (Đặt lại / Hủy đơn mới / Hiện mã VietQR)
    document.getElementById("refresh-my-orders").addEventListener("click", async () => {
      await renderMyOrders();
      U.showToast("Đã cập nhật danh sách đơn");
    });

    document.getElementById("my-orders-list").addEventListener("click", async (e) => {
      const openAuthBtn = e.target.closest("[data-open-customer-auth]");
      if (openAuthBtn) {
        openAuthModal({ role: "customer", mode: openAuthBtn.dataset.openCustomerAuth || "login" });
        return;
      }

      const qrBtn = e.target.closest("[data-show-order-qr]");
      if (qrBtn) {
        const order = state.myOrders.find((o) => o.id === qrBtn.dataset.showOrderQr);
        if (order) showSuccessModal(order);
        return;
      }

      const reorderBtn = e.target.closest("[data-reorder]");
      if (reorderBtn) {
        const order = state.myOrders.find((o) => o.id === reorderBtn.dataset.reorder);
        if (!order) return;
        let added = 0;
        (order.items || []).forEach((it) => {
          const prod = state.products.find((p) => p.id === it.product_id && p.is_available);
          if (prod) {
            state.cart.push({
              product: prod,
              ordered_kg: Number(it.ordered_kg) || 1,
              prep_style: it.prep_style || CFG.prepStyles[0],
            });
            added += 1;
          }
        });
        if (added > 0) {
          await switchTab("menu");
          updateCartBar();
          renderProducts();
          openCartModal();
          U.showToast(`Đã đưa ${added} món vào giỏ hàng theo giá hiện tại!`);
        } else {
          U.showToast("Các món trong đơn cũ hiện đang tạm hết hàng.", "warning");
        }
        return;
      }

      const cancelBtn = e.target.closest("[data-cancel-my-order]");
      if (cancelBtn) {
        if (!confirm("Bạn muốn hủy đơn đặt thịt này?")) return;
        const customer = Store.getCurrentCustomer();
        try {
          await Store.cancelCustomerOrder(cancelBtn.dataset.cancelMyOrder, customer);
          await renderMyOrders();
          await loadMyOrdersBadge();
          U.showToast("Đã hủy đơn hàng thành công.");
        } catch (err) {
          U.showToast(err.message, "error");
        }
      }
    });

    // Auth modal close, role switcher (Khách hàng / Chủ cửa hàng) & forms
    document.getElementById("auth-close").addEventListener("click", () => closeAuthModal(true));
    document.getElementById("auth-browse-guest-btn").addEventListener("click", () =>
      closeAuthModal(true)
    );
    document.getElementById("auth-modal").addEventListener("click", (e) => {
      if (e.target.id === "auth-modal") closeAuthModal(true);
    });

    document.getElementById("auth-role-customer").addEventListener("click", () =>
      switchAuthRole("customer")
    );
    document.getElementById("auth-role-owner").addEventListener("click", () =>
      switchAuthRole("owner")
    );

    document.getElementById("auth-tab-register").addEventListener("click", () =>
      switchAuthTab("register")
    );
    document.getElementById("auth-tab-login").addEventListener("click", () =>
      switchAuthTab("login")
    );

    const onCustomerAuthenticated = async (successMsg) => {
      const shouldCheckout = state.pendingCheckoutAfterLogin && state.cart.length > 0;
      closeAuthModal(true);
      syncCustomerUI();
      await loadMyOrdersBadge();
      if (state.activeTab === "orders") {
        await renderMyOrders();
      }
      U.showToast(successMsg);
      if (shouldCheckout) {
        openCartModal();
      }
    };

    document.getElementById("register-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await Store.registerCustomer({
          fullName: document.getElementById("reg-name").value,
          phone: document.getElementById("reg-phone").value,
          address: document.getElementById("reg-address").value,
          pinCode: document.getElementById("reg-pin").value,
        });
        await onCustomerAuthenticated("Tạo tài khoản thành công!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    document.getElementById("login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await Store.loginCustomer({
          phone: document.getElementById("login-phone").value,
          pinCode: document.getElementById("login-pin").value,
        });
        await onCustomerAuthenticated("Đăng nhập thành công!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    // Owner setup & login right inside dual-mode auth modal -> redirects to admin.html
    document.getElementById("owner-modal-setup-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("om-setup-submit");
      btn.disabled = true;
      btn.textContent = "Đang khởi tạo...";
      try {
        await Store.setupLocalOwnerAccount({
          shopName: document.getElementById("om-setup-shop-name").value,
          phone: document.getElementById("om-setup-shop-phone").value,
          displayName: "Chủ cửa hàng",
          username: document.getElementById("om-setup-username").value,
          password: document.getElementById("om-setup-password").value,
        });
        U.showToast("Đã tạo tài khoản Chủ cửa hàng! Đang mở trang quản trị...");
        window.location.href = "admin.html";
      } catch (err) {
        U.showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Tạo tài khoản Chủ cửa hàng & Vào quản lý →";
      }
    });

    document.getElementById("owner-modal-login-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("om-login-submit");
      btn.disabled = true;
      btn.textContent = "Đang xác thực...";
      try {
        const sess = await Store.loginAdmin({
          identifier: document.getElementById("om-login-username").value,
          password: document.getElementById("om-login-password").value,
        });
        U.showToast(`Chào mừng ${sess.displayName}! Đang vào quản trị...`);
        window.location.href = "admin.html";
      } catch (err) {
        U.showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Đăng nhập Chủ cửa hàng →";
      }
    });

    document.getElementById("owner-modal-logout-btn")?.addEventListener("click", async () => {
      await Store.logoutAdmin();
      await syncOwnerModalState();
      U.showToast("Đã đăng xuất phiên Chủ cửa hàng");
    });

    // Profile update & logout
    document.getElementById("profile-edit-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await Store.updateCurrentCustomer({
          fullName: document.getElementById("profile-input-name").value,
          address: document.getElementById("profile-input-address").value,
          newPin: document.getElementById("profile-input-pin").value,
        });
        syncCustomerUI();
        U.showToast("Đã lưu thông tin tài khoản");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    document.getElementById("btn-logout-customer").addEventListener("click", () => {
      Store.logoutCustomer();
      state.cart = [];
      updateCartBar();
      syncCustomerUI();
      loadMyOrdersBadge();
      U.showToast("Đã đăng xuất tài khoản — bạn vẫn có thể tiếp tục xem trang chủ");
    });

    document.getElementById("profile-install-app-btn")?.addEventListener("click", () => {
      window.BeefPWA?.openInstallModal();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
