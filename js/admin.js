/**
 * Logic giao diện Chủ cửa hàng:
 * - Danh sách đơn hàng tối ưu lúc cao điểm + Tổng số kg cần chuẩn bị
 * - Cân thực tế tính lại tiền + Đổi trạng thái 1 chạm
 * - Thống kê doanh thu & Xuất Excel (.CSV)
 * - Chỉnh giá nhanh & Chụp/Tải ảnh thịt bò thực tế
 * - Tạo Poster Mã QR đặt hàng
 */
(() => {
  const U = window.BeefUtils;
  const Store = window.BeefStore;
  const CFG = window.SHOP_CONFIG;

  const state = {
    activeTab: "orders",
    prodSubTab: "menu", // 'menu' | 'showcase'
    ownerSession: null,
    shopSettings: null,
    showcase: null,
    orders: [],
    products: [],
    customers: [],
    dateFilter: "today", // 'today' | 'tomorrow' | 'all' | 'custom'
    customDate: U.getTodayISO(),
    statusFilter: "all",
    searchQuery: "",
    revPeriod: "all", // 'today' | '7days' | 'month' | 'all' | 'custom'
    soundEnabled: true,
    weighOrder: null,
    titleFlashTimer: null,
    lastKnownOrderIds: new Set(),
    hasAutoAdjustedDateFilter: false,
  };

  function syncDateFilterButtonsUI() {
    document.querySelectorAll(".date-filter-btn").forEach((b) => {
      const active = b.dataset.dateFilter === state.dateFilter;
      b.className = active
        ? "date-filter-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-700 text-white"
        : "date-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700 hover:bg-stone-200";
    });
  }

  function stopTitleFlash() {
    if (state.titleFlashTimer) {
      clearInterval(state.titleFlashTimer);
      state.titleFlashTimer = null;
    }
    const name = state.shopSettings?.shop_name || CFG.shopName;
    const newCount = state.orders.filter((o) => o.status === "new").length;
    document.title = newCount > 0 ? `(${newCount}) Quản Lý - ${name}` : `Quản Lý - ${name}`;
  }

  function startTitleFlash(newCount) {
    stopTitleFlash();
    const baseName = state.shopSettings?.shop_name || CFG.shopName;
    const normalTitle = `(${newCount}) Quản Lý - ${baseName}`;
    const alertTitle = `🔔 (${newCount}) ĐƠN MỚI! — ${baseName}`;
    let tick = false;
    document.title = alertTitle;
    state.titleFlashTimer = setInterval(() => {
      tick = !tick;
      document.title = tick ? normalTitle : alertTitle;
    }, 1100);
  }

  function syncNotifBanner() {
    const banner = document.getElementById("notif-permission-banner");
    if (!banner) return;
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      Notification.permission !== "default" ||
      sessionStorage.getItem("beef_admin_notif_dismissed") === "1"
    ) {
      banner.classList.add("hidden");
    } else {
      banner.classList.remove("hidden");
    }
  }

  async function triggerNewOrderAlert(newestOrder) {
    const newCount = state.orders.filter((o) => o.status === "new").length || 1;
    if (state.soundEnabled) {
      U.playNewOrderChime();
      U.vibrateDevice([250, 120, 250, 120, 350]);
    }

    startTitleFlash(newCount);

    const shopName = state.shopSettings?.shop_name || CFG.shopName;
    const toastMsg = newestOrder
      ? `🔔 Đơn mới #${newestOrder.order_code}: ${newestOrder.customer_name} (${newestOrder.total_kg}kg • ${U.formatVND(newestOrder.total_amount)})`
      : "🔔 Có đơn đặt thịt bò mới!";
    U.showToast(toastMsg, "warning");

    if (state.soundEnabled) {
      const notifTitle = newestOrder
        ? `🔔 Đơn mới #${newestOrder.order_code} — ${shopName}`
        : `🔔 Có đơn thịt bò mới — ${shopName}`;
      const notifBody = newestOrder
        ? `👤 ${newestOrder.customer_name} (${newestOrder.customer_phone}) • ${newestOrder.total_kg} kg • ${U.formatVND(newestOrder.total_amount)} • Giao: ${U.formatDateVN(newestOrder.delivery_date)}`
        : "Bấm để xem và xử lý đơn hàng ngay!";
      await U.showSystemNotification({
        title: notifTitle,
        body: notifBody,
        url: "./admin.html",
        tag: newestOrder ? `order-${newestOrder.id}` : "beef-new-order",
      });
    }
  }

  async function init() {
    state.shopSettings = await Store.getShopSettings();
    applyShopSettingsUI();

    const modeBadge = document.getElementById("admin-mode-badge");
    if (Store.isSupabaseMode()) {
      modeBadge.textContent = "● Online Realtime (Supabase)";
      modeBadge.className = "inline-flex items-center gap-1 text-emerald-400 font-semibold";
      document.getElementById("admin-id-label").textContent = "Email Chủ cửa hàng";
      document.getElementById("admin-username-input").type = "email";
      document.getElementById("admin-username-input").placeholder = "chu-shop@email.com";
    } else {
      modeBadge.textContent = "● Lưu trên máy này (Chưa gắn Supabase)";
      modeBadge.className = "inline-flex items-center gap-1 text-amber-300 font-semibold";
    }

    // Đổ danh mục nhóm thịt vào modal thêm/sửa món
    const catSelect = document.getElementById("pem-category");
    catSelect.innerHTML = CFG.categories
      .filter((c) => c !== "Tất cả")
      .map((c) => `<option value="${U.escapeHtml(c)}">${U.escapeHtml(c)}</option>`)
      .join("");

    bindEvents();
    if (window.BeefPWA) {
      window.BeefPWA.init({ appType: "admin", buttonSelector: "#btn-install-admin-app" });
    }

    const session = await Store.getAdminSession();
    if (session) {
      state.ownerSession = session;
      showAdminApp();
      await loadAllData();
    } else if (!Store.isSupabaseMode() && !Store.hasLocalOwnerAccount()) {
      // Lần đầu khởi chạy: Chủ cửa hàng tự đặt tài khoản & mật khẩu riêng (không có mật khẩu mẫu)
      document.getElementById("admin-auth-heading").textContent = "Thiết Lập Chủ Cửa Hàng";
      document.getElementById("admin-login-form").classList.add("hidden");
      document.getElementById("admin-setup-form").classList.remove("hidden");
    }
  }

  function applyShopSettingsUI() {
    const s = state.shopSettings || {};
    const name = s.shop_name || CFG.shopName;
    window.LIVE_SHOP_NAME = name;
    document.title = `Quản Lý - ${name}`;
    document.getElementById("login-shop-name").textContent = `${name} • Tài khoản tách biệt với khách hàng`;
    document.getElementById("admin-shop-title").textContent = name;
  }

  function showAdminApp() {
    document.getElementById("admin-login-screen").classList.add("hidden");
    document.getElementById("admin-app").classList.remove("hidden");
    syncNotifBanner();
  }

  async function loadAllData() {
    try {
      const [shopSettings, showcase, orders, products, customers] = await Promise.all([
        Store.getShopSettings(),
        Store.getShowcase(),
        Store.getOrders(),
        Store.getProducts(),
        Store.getAllCustomers(),
      ]);
      const prevIds = state.lastKnownOrderIds;
      const hadLoadedBefore = prevIds.size > 0;
      state.shopSettings = shopSettings;
      state.showcase = showcase;
      state.orders = orders;
      state.products = products;
      state.customers = customers;
      const addedOrders = hadLoadedBefore
        ? orders.filter((o) => !prevIds.has(o.id) && o.status === "new")
        : [];
      state.lastKnownOrderIds = new Set(orders.map((o) => o.id));

      // Nếu lần đầu vào quản trị mà hôm nay chưa có đơn nhưng ngày khác (VD: Ngày mai) có đơn -> tự chuyển sang "Tất cả ngày" để thấy ngay
      if (!state.hasAutoAdjustedDateFilter && state.dateFilter === "today" && orders.length > 0) {
        const today = U.getTodayISO();
        const hasToday = orders.some((o) => o.delivery_date === today);
        if (!hasToday) {
          state.dateFilter = "all";
          syncDateFilterButtonsUI();
        }
        state.hasAutoAdjustedDateFilter = true;
      }

      applyShopSettingsUI();

      updateNewOrderBadge();
      renderOrdersPanel();
      if (state.activeTab === "revenue") renderRevenuePanel();
      if (state.activeTab === "products") {
        renderProductsPanel();
        renderShowcasePanel();
      }
      if (state.activeTab === "qr") renderQrPanel();
      if (state.activeTab === "settings") renderSettingsPanel();
      return addedOrders;
    } catch (err) {
      U.showToast("Lỗi tải dữ liệu: " + err.message, "error");
      return [];
    }
  }

  function updateNewOrderBadge() {
    const newCount = state.orders.filter((o) => o.status === "new").length;
    const badge = document.getElementById("tab-new-count");
    if (newCount > 0) {
      badge.textContent = String(newCount);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  // ==========================================================================
  // TAB 1: DANH SÁCH ĐƠN HÀNG GIỜ CAO ĐIỂM & TỔNG HỢP SỐ KG
  // ==========================================================================
  function getOrdersBySelectedDate() {
    const today = U.getTodayISO();
    const tomorrow = U.getTomorrowISO();
    return state.orders.filter((o) => {
      if (state.dateFilter === "today") return o.delivery_date === today;
      if (state.dateFilter === "tomorrow") return o.delivery_date === tomorrow;
      if (state.dateFilter === "custom") return o.delivery_date === state.customDate;
      return true;
    });
  }

  function renderOrdersPanel() {
    const byDate = getOrdersBySelectedDate();

    // 1. Nhãn bảng tổng hợp kg
    const labelEl = document.getElementById("kg-summary-label");
    if (state.dateFilter === "today") labelEl.textContent = `Hôm nay (${U.formatDateShort(U.getTodayISO())})`;
    else if (state.dateFilter === "tomorrow") labelEl.textContent = `Ngày mai (${U.formatDateShort(U.getTomorrowISO())})`;
    else if (state.dateFilter === "custom") labelEl.textContent = U.formatDateVN(state.customDate);
    else labelEl.textContent = "Tất cả các ngày";

    // 2. Bảng tổng hợp số KG theo từng loại thịt (chỉ tính đơn chưa hủy)
    const activeOrders = byDate.filter((o) => o.status !== "cancelled");
    const kgByProduct = {};
    let totalKgAll = 0;

    activeOrders.forEach((o) => {
      (o.items || []).forEach((it) => {
        const kg = Number(it.actual_kg ?? it.ordered_kg) || 0;
        totalKgAll += kg;
        if (!kgByProduct[it.product_name]) {
          kgByProduct[it.product_name] = { kg: 0, count: 0 };
        }
        kgByProduct[it.product_name].kg += kg;
        kgByProduct[it.product_name].count += 1;
      });
    });

    document.getElementById("kg-summary-total").textContent = `${Math.round(totalKgAll * 100) / 100} kg`;
    document.getElementById("kg-summary-orders").textContent = `${activeOrders.length} đơn hợp lệ`;

    const summaryEntries = Object.entries(kgByProduct).sort((a, b) => b[1].kg - a[1].kg);
    document.getElementById("kg-summary-chips").innerHTML =
      summaryEntries.length === 0
        ? `<span class="text-xs text-amber-800/75 italic">Chưa có đơn hàng nào trong ngày này.</span>`
        : summaryEntries
            .map(
              ([name, info]) => `
            <div class="bg-white border border-amber-200 rounded-xl px-3 py-1.5 shadow-2xs flex items-center gap-2 text-xs">
              <span class="font-semibold text-stone-700">${U.escapeHtml(name)}</span>
              <span class="font-extrabold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-lg">${Math.round(info.kg * 100) / 100} kg</span>
              <span class="text-[10px] text-stone-400">(${info.count} phần)</span>
            </div>
          `
            )
            .join("");

    // 3. Thanh lọc trạng thái kèm số lượng
    const counts = { all: byDate.length, new: 0, preparing: 0, delivering: 0, completed: 0, cancelled: 0 };
    byDate.forEach((o) => {
      if (counts[o.status] !== undefined) counts[o.status] += 1;
    });

    const statuses = [
      { key: "all", label: "Tất cả" },
      { key: "new", label: "Đơn mới" },
      { key: "preparing", label: "Đang chuẩn bị" },
      { key: "delivering", label: "Đang giao" },
      { key: "completed", label: "Hoàn thành" },
      { key: "cancelled", label: "Đã hủy" },
    ];

    document.getElementById("status-filter-bar").innerHTML = statuses
      .map((s) => {
        const active = state.statusFilter === s.key;
        return `
          <button
            type="button"
            data-status-filter="${s.key}"
            class="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
              active
                ? "bg-stone-900 text-white border-stone-900"
                : "bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100"
            }"
          >
            <span>${s.label}</span>
            <span class="text-[10px] px-1.5 py-0.2 rounded-full ${active ? "bg-white/20 text-white" : "bg-stone-200 text-stone-700"}">${counts[s.key]}</span>
          </button>
        `;
      })
      .join("");

    // 4. Lọc theo trạng thái & từ khóa tìm kiếm
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = byDate.filter((o) => {
      const matchStatus = state.statusFilter === "all" || o.status === state.statusFilter;
      const matchSearch =
        !q ||
        (o.customer_name || "").toLowerCase().includes(q) ||
        (o.customer_phone || "").toLowerCase().includes(q) ||
        (o.delivery_address || "").toLowerCase().includes(q) ||
        (o.order_code || "").toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });

    // Ưu tiên sắp xếp đơn mới & đang làm lên trên, đơn hoàn thành/hủy xuống dưới
    const priority = { new: 1, preparing: 2, delivering: 3, completed: 4, cancelled: 5 };
    filtered.sort((a, b) => {
      const pDiff = (priority[a.status] || 9) - (priority[b.status] || 9);
      if (pDiff !== 0) return pDiff;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const listEl = document.getElementById("admin-orders-list");
    if (filtered.length === 0) {
      const otherOrdersCount = state.orders.length;
      if (state.dateFilter !== "all" && otherOrdersCount > 0) {
        listEl.innerHTML = `
          <div class="bg-white rounded-2xl p-8 text-center border border-amber-200 space-y-3">
            <div class="text-2xl">📅</div>
            <p class="text-sm font-bold text-stone-800">Không có đơn giao cho bộ lọc ngày đang chọn</p>
            <p class="text-xs text-stone-500">Hiện đang có <strong>${otherOrdersCount} đơn hàng</strong> ở các ngày khác (VD: Ngày mai).</p>
            <button type="button" data-show-all-dates="1" class="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold shadow-xs">
              Xem tất cả ${otherOrdersCount} đơn hàng →
            </button>
          </div>
        `;
      } else {
        listEl.innerHTML = `
          <div class="bg-white rounded-2xl p-10 text-center border border-stone-200 text-stone-400 text-sm">
            Không có đơn hàng nào khớp bộ lọc hiện tại.
          </div>
        `;
      }
      return;
    }

    listEl.innerHTML = filtered
      .map((o) => {
        const meta = U.STATUS_META[o.status] || U.STATUS_META.new;
        const itemsHtml = (o.items || [])
          .map((it) => {
            const actualNote =
              it.actual_kg && it.actual_kg !== it.ordered_kg
                ? `<span class="text-[11px] font-bold text-amber-700">(cân thực: ${it.actual_kg}kg)</span>`
                : "";
            const shownKg = it.actual_kg ?? it.ordered_kg;
            return `
              <div class="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-dashed border-stone-100 last:border-none text-xs">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-extrabold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md">${U.formatKg(shownKg)}</span>
                  <span class="font-bold text-stone-900">${U.escapeHtml(it.product_name)}</span>
                  <span class="text-[11px] bg-stone-100 text-stone-600 px-2 py-0.5 rounded-md">${U.escapeHtml(it.prep_style)}</span>
                  ${actualNote}
                </div>
                <span class="font-semibold text-stone-700">${U.formatVND(it.subtotal)}</span>
              </div>
            `;
          })
          .join("");

        return `
          <article class="bg-white rounded-2xl p-4 shadow-xs border ${
            o.status === "new" ? "border-red-300 ring-1 ring-red-100" : "border-stone-200"
          } space-y-3">
            <!-- Dòng đầu: Mã đơn + Ngày giao + Trạng thái -->
            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-extrabold text-sm text-stone-900">#${U.escapeHtml(o.order_code)}</span>
                <span class="text-xs font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-lg">
                  📅 ${U.escapeHtml(U.formatDateVN(o.delivery_date))} • ${U.escapeHtml(o.delivery_slot)}
                </span>
                <span class="text-[11px] text-stone-400">Đặt lúc ${U.formatTimeVN(o.created_at)}</span>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  data-toggle-paid="${U.escapeHtml(o.id)}"
                  class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition ${
                    o.is_paid
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100"
                  }"
                  title="Bấm để đánh dấu đã thu tiền / chưa thu"
                >
                  ${o.payment_method === "transfer" ? "🏦 CK" : "💵 COD"} • ${o.is_paid ? "Đã thu ✓" : "Chưa thu"}
                </button>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}">
                  ${U.escapeHtml(meta.label)}
                </span>
              </div>
            </div>

            <!-- Thông tin khách hàng & Địa chỉ (1 chạm gọi / mở bản đồ) -->
            <div class="flex flex-wrap items-start justify-between gap-2 text-xs">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-sm text-stone-900">👤 ${U.escapeHtml(o.customer_name)}</strong>
                  <a href="tel:${U.escapeHtml(o.customer_phone)}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold border border-emerald-200 hover:bg-emerald-100">
                    📞 ${U.escapeHtml(o.customer_phone)}
                  </a>
                </div>
                <div class="flex flex-wrap items-center gap-2 text-stone-600">
                  <span>📍 ${U.escapeHtml(o.delivery_address)}</span>
                  ${
                    o.delivery_type !== "pickup"
                      ? `<a href="${U.buildMapsUrl(o.delivery_address)}" target="_blank" class="text-blue-700 font-semibold hover:underline shrink-0">Mở Maps ↗</a>`
                      : ""
                  }
                </div>
              </div>
            </div>

            <!-- Danh sách thịt & số kg -->
            <div class="bg-stone-50/80 rounded-xl px-3 py-2 border border-stone-200/70">
              ${itemsHtml}
            </div>

            ${
              o.note
                ? `<div class="text-xs bg-amber-50 border border-amber-200 text-amber-950 rounded-xl px-3 py-2">📝 <strong>Ghi chú:</strong> ${U.escapeHtml(o.note)}</div>`
                : ""
            }

            <!-- Chân thẻ: Tổng tiền + Thao tác 1 chạm -->
            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                <span class="text-xs text-stone-500">Tổng (${o.total_kg} kg):</span>
                <span class="text-lg font-extrabold text-brand-700 ml-1">${U.formatVND(o.total_amount)}</span>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <button type="button" data-copy-ship="${U.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold" title="Copy nội dung đơn để gửi Zalo cho Shipper">📋 Copy giao hàng</button>
                ${
                  o.status !== "cancelled"
                    ? `<button type="button" data-open-weigh="${U.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold">⚖️ Cân thực tế</button>`
                    : ""
                }
                ${
                  meta.nextStatus
                    ? `<button type="button" data-set-status="${U.escapeHtml(o.id)}" data-next-status="${meta.nextStatus}" class="px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold shadow-xs">${meta.nextLabel} →</button>`
                    : ""
                }
                ${
                  o.status !== "completed" && o.status !== "cancelled"
                    ? `<button type="button" data-cancel-order="${U.escapeHtml(o.id)}" class="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold">Hủy</button>`
                    : ""
                }
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  // ==========================================================================
  // MODAL CÂN THỰC TẾ TÍNH LẠI TIỀN
  // ==========================================================================
  function openWeighModal(orderId) {
    const order = state.orders.find((o) => o.id === orderId);
    if (!order) return;
    state.weighOrder = order;

    document.getElementById("weigh-order-id").value = order.id;
    document.getElementById("weigh-order-info").textContent = `#${order.order_code} • ${order.customer_name}`;

    const list = document.getElementById("weigh-items-list");
    list.innerHTML = (order.items || [])
      .map((it) => {
        const val = it.actual_kg ?? it.ordered_kg;
        return `
          <div class="flex items-center justify-between gap-3 bg-stone-50 p-3 rounded-xl border border-stone-200">
            <div class="min-w-0">
              <div class="text-xs font-bold text-stone-900 truncate">${U.escapeHtml(it.product_name)}</div>
              <div class="text-[11px] text-stone-500">Khách đặt: ${it.ordered_kg} kg • ${U.formatVND(it.price_per_kg)}/kg</div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                step="0.01"
                min="0.05"
                data-weigh-item="${U.escapeHtml(it.id)}"
                data-unit-price="${it.price_per_kg}"
                value="${val}"
                class="weigh-kg-input w-20 px-2.5 py-1.5 rounded-lg border border-stone-300 text-right font-extrabold text-sm bg-white"
              />
              <span class="text-xs font-bold text-stone-500">kg</span>
            </div>
          </div>
        `;
      })
      .join("");

    recalcWeighPreview();
    document.getElementById("weigh-modal").classList.remove("hidden");
  }

  function recalcWeighPreview() {
    let total = 0;
    document.querySelectorAll(".weigh-kg-input").forEach((inp) => {
      const kg = parseFloat(inp.value) || 0;
      const price = parseFloat(inp.dataset.unitPrice) || 0;
      total += Math.round(kg * price);
    });
    document.getElementById("weigh-new-total").textContent = U.formatVND(total);
  }

  // ==========================================================================
  // TAB 2: BÁO CÁO DOANH THU & XUẤT EXCEL
  // ==========================================================================
  function getRevenueFilteredOrders() {
    const today = U.getTodayISO();
    const weekAgo = U.getOffsetDateISO(-6);
    const monthPrefix = today.slice(0, 7); // YYYY-MM
    const fromVal = document.getElementById("rev-from").value;
    const toVal = document.getElementById("rev-to").value;

    return state.orders.filter((o) => {
      if (o.status === "cancelled") return false;
      const d = o.delivery_date || "";
      if (state.revPeriod === "today") return d === today;
      if (state.revPeriod === "7days") return d >= weekAgo && d <= U.getOffsetDateISO(7);
      if (state.revPeriod === "month") return d.startsWith(monthPrefix);
      if (state.revPeriod === "custom") {
        if (fromVal && d < fromVal) return false;
        if (toVal && d > toVal) return false;
        return true;
      }
      return true;
    });
  }

  function renderRevenuePanel() {
    const orders = getRevenueFilteredOrders();

    const completedRev = orders
      .filter((o) => o.status === "completed" || o.is_paid)
      .reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
    const totalRev = orders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
    const totalKg =
      Math.round(orders.reduce((s, o) => s + (Number(o.total_kg) || 0), 0) * 100) / 100;

    document.getElementById("kpi-completed-rev").textContent = U.formatVND(completedRev);
    document.getElementById("kpi-total-rev").textContent = U.formatVND(totalRev);
    document.getElementById("kpi-order-count").textContent = `${orders.length} đơn`;
    document.getElementById("kpi-total-kg").textContent = `${totalKg} kg`;

    // Biểu đồ doanh thu theo ngày
    const revByDate = {};
    orders.forEach((o) => {
      const d = o.delivery_date || "Khác";
      if (!revByDate[d]) revByDate[d] = { amount: 0, kg: 0, count: 0 };
      revByDate[d].amount += Number(o.total_amount) || 0;
      revByDate[d].kg += Number(o.total_kg) || 0;
      revByDate[d].count += 1;
    });

    const dateEntries = Object.entries(revByDate).sort((a, b) => b[0].localeCompare(a[0]));
    const maxRev = Math.max(1, ...dateEntries.map(([, v]) => v.amount));
    document.getElementById("revenue-daily-chart").innerHTML =
      dateEntries.length === 0
        ? `<p class="text-xs text-stone-400">Chưa có dữ liệu doanh thu trong khoảng thời gian này.</p>`
        : dateEntries
            .map(([dateStr, info]) => {
              const pct = Math.max(4, Math.round((info.amount / maxRev) * 100));
              return `
                <div class="space-y-1">
                  <div class="flex justify-between text-xs">
                    <span class="font-bold text-stone-700">${U.escapeHtml(U.formatDateVN(dateStr))} <span class="font-normal text-stone-400">(${info.count} đơn • ${Math.round(info.kg * 100) / 100} kg)</span></span>
                    <span class="font-extrabold text-brand-700">${U.formatVND(info.amount)}</span>
                  </div>
                  <div class="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden">
                    <div class="h-full bg-brand-700 rounded-full" style="width: ${pct}%"></div>
                  </div>
                </div>
              `;
            })
            .join("");

    // Top loại thịt bán chạy
    const byProd = {};
    orders.forEach((o) => {
      (o.items || []).forEach((it) => {
        const kg = Number(it.actual_kg ?? it.ordered_kg) || 0;
        if (!byProd[it.product_name]) byProd[it.product_name] = { kg: 0, revenue: 0, orders: 0 };
        byProd[it.product_name].kg += kg;
        byProd[it.product_name].revenue += Number(it.subtotal) || 0;
        byProd[it.product_name].orders += 1;
      });
    });

    const topEntries = Object.entries(byProd).sort((a, b) => b[1].revenue - a[1].revenue);
    document.getElementById("revenue-top-products").innerHTML =
      topEntries.length === 0
        ? `<p class="text-xs text-stone-400">Chưa có sản phẩm nào được đặt.</p>`
        : topEntries
            .map(
              ([name, info], idx) => `
              <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-stone-50 border border-stone-200/70 text-xs">
                <div class="flex items-center gap-2.5 min-w-0">
                  <span class="w-6 h-6 rounded-lg bg-brand-50 text-brand-700 font-extrabold flex items-center justify-center shrink-0">${idx + 1}</span>
                  <div class="min-w-0">
                    <div class="font-bold text-stone-900 truncate">${U.escapeHtml(name)}</div>
                    <div class="text-[11px] text-stone-500">${Math.round(info.kg * 100) / 100} kg • ${info.orders} lượt đặt</div>
                  </div>
                </div>
                <div class="font-extrabold text-stone-900 shrink-0">${U.formatVND(info.revenue)}</div>
              </div>
            `
            )
            .join("");
  }

  function exportOrdersCsv() {
    const orders = getRevenueFilteredOrders();
    const header = [
      "Mã đơn",
      "Ngày giao",
      "Khung giờ",
      "Tên khách hàng",
      "Số điện thoại",
      "Địa chỉ giao",
      "Chi tiết thịt & số kg",
      "Tổng kg",
      "Tổng tiền (VNĐ)",
      "Thanh toán",
      "Đã thu tiền",
      "Trạng thái",
      "Ghi chú",
    ];
    const rows = orders.map((o) => {
      const detail = (o.items || [])
        .map((it) => `${it.product_name} ${it.actual_kg ?? it.ordered_kg}kg (${it.prep_style})`)
        .join("; ");
      return [
        o.order_code,
        o.delivery_date,
        o.delivery_slot,
        o.customer_name,
        o.customer_phone,
        o.delivery_address,
        detail,
        o.total_kg,
        o.total_amount,
        o.payment_method === "transfer" ? "Chuyển khoản" : "Tiền mặt",
        o.is_paid ? "Đã thu" : "Chưa thu",
        U.STATUS_META[o.status]?.label || o.status,
        o.note || "",
      ];
    });
    U.downloadCsv(`doanh-thu-thit-bo-${U.getTodayISO()}.csv`, [header, ...rows]);
    U.showToast("Đã tải file Excel (.CSV) thành công!");
  }

  // ==========================================================================
  // TAB 3: QUẢN LÝ GIÁ TIỀN & ẢNH THỊT BÒ CHỤP THỰC TẾ
  // ==========================================================================
  function renderProductsPanel() {
    const container = document.getElementById("admin-products-list");
    if (state.products.length === 0) {
      container.innerHTML = `
        <div class="md:col-span-2 bg-white rounded-2xl p-10 text-center border border-dashed border-stone-300 space-y-2">
          <div class="text-4xl">🥩</div>
          <h3 class="font-extrabold text-base text-stone-800">Chưa có loại thịt bò nào trong thực đơn</h3>
          <p class="text-xs text-stone-500 max-w-md mx-auto">Bấm nút <strong>"+ Thêm loại thịt mới"</strong> ở góc trên để thêm các phần thịt bò của quán, đặt giá theo kg và chụp ảnh thực tế.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = state.products
      .map((p) => {
        const imgSrc = p.image_url || "assets/images/placeholder-beef.svg";
        return `
          <div class="bg-white rounded-2xl p-3.5 border border-stone-200 shadow-xs flex gap-3.5 items-start ${
            p.is_available ? "" : "opacity-70"
          }">
            <div class="relative w-24 h-24 rounded-xl overflow-hidden bg-stone-100 shrink-0 cursor-pointer group" data-edit-product="${U.escapeHtml(p.id)}">
              <img src="${U.escapeHtml(imgSrc)}" alt="${U.escapeHtml(p.name)}" class="w-full h-full object-cover" />
              <div class="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[10px] font-bold text-center py-1">📷 Đổi ảnh</div>
            </div>

            <div class="flex-1 min-w-0 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <h3 class="font-bold text-sm text-stone-900 truncate">${U.escapeHtml(p.name)}</h3>
                  <span class="text-[11px] text-stone-400">${U.escapeHtml(p.category)} • Bước ${p.step_kg} ${U.escapeHtml(p.unit_label || "kg")}</span>
                </div>
                <button
                  type="button"
                  data-toggle-avail="${U.escapeHtml(p.id)}"
                  class="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                    p.is_available
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-stone-100 text-stone-500 border-stone-300"
                  }"
                >
                  ${p.is_available ? "● Còn hàng" : "○ Tạm hết"}
                </button>
              </div>

              <!-- Chỉnh giá nhanh ngay tại danh sách -->
              <div class="flex items-center gap-1.5">
                <input
                  type="number"
                  step="1000"
                  min="1000"
                  value="${p.price_per_kg}"
                  data-quick-price-input="${U.escapeHtml(p.id)}"
                  class="w-28 px-2.5 py-1.5 rounded-xl border border-stone-300 text-sm font-extrabold text-brand-700 bg-stone-50 focus:bg-white focus:outline-none focus:border-brand-700"
                />
                <span class="text-xs text-stone-500">đ/${U.escapeHtml(p.unit_label || "kg")}</span>
                <button
                  type="button"
                  data-save-price="${U.escapeHtml(p.id)}"
                  class="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold transition"
                >
                  Lưu giá
                </button>
                <button
                  type="button"
                  data-edit-product="${U.escapeHtml(p.id)}"
                  class="ml-auto px-2.5 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold"
                >
                  Sửa
                </button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function openProductEditModal(product = null) {
    document.getElementById("pem-title").textContent = product
      ? "Sửa thông tin & Ảnh thịt bò"
      : "Thêm loại thịt bò mới";
    document.getElementById("pem-id").value = product?.id || "";
    document.getElementById("pem-name").value = product?.name || "";
    document.getElementById("pem-category").value = product?.category || "Thịt tươi";
    document.getElementById("pem-price").value = product?.price_per_kg || 280000;
    document.getElementById("pem-unit").value = product?.unit_label || "kg";
    document.getElementById("pem-step").value = String(product?.step_kg || 0.1);
    document.getElementById("pem-desc").value = product?.description || "";
    const imgUrl = product?.image_url || "assets/images/placeholder-beef.svg";
    document.getElementById("pem-image-url").value = imgUrl;
    document.getElementById("pem-img-preview").src = imgUrl;
    document.getElementById("pem-img-status").textContent =
      "Chụp ảnh thịt thực tế hoặc chọn ảnh từ điện thoại — hệ thống tự nén gọn nhẹ.";
    document.getElementById("pem-delete-btn").classList.toggle("hidden", !product);
    document.getElementById("product-edit-modal").classList.remove("hidden");
  }

  async function handleProductPhotoPicked(file) {
    if (!file) return;
    const statusEl = document.getElementById("pem-img-status");
    statusEl.textContent = "Đang xử lý & nén ảnh thực tế...";
    try {
      const { url, sizeKB } = await Store.uploadProductImage(file);
      document.getElementById("pem-image-url").value = url;
      document.getElementById("pem-img-preview").src = url;
      statusEl.textContent = `✓ Đã tải ảnh thành công (nén gọn còn ${sizeKB} KB).`;
      U.showToast("Đã cập nhật ảnh thịt bò thực tế!");
    } catch (err) {
      statusEl.textContent = "Lỗi tải ảnh: " + err.message;
      U.showToast(err.message, "error");
    }
  }

  // ==========================================================================
  // TAB 3B: QUẢN LÝ TRƯNG BÀY TRANG CHỦ (CHỈNH SỬA ẢNH THẬT)
  // ==========================================================================
  function switchProdSubTab(subTab) {
    state.prodSubTab = subTab === "showcase" ? "showcase" : "menu";
    document.getElementById("subpanel-menu").classList.toggle("hidden", state.prodSubTab !== "menu");
    document.getElementById("subpanel-showcase").classList.toggle("hidden", state.prodSubTab !== "showcase");

    document.querySelectorAll(".prod-subtab-btn").forEach((btn) => {
      const active = btn.dataset.prodSubtab === state.prodSubTab;
      btn.className = active
        ? "prod-subtab-btn py-2.5 px-3 rounded-xl text-xs font-bold bg-brand-700 text-white shadow-xs transition"
        : "prod-subtab-btn py-2.5 px-3 rounded-xl text-xs font-semibold text-stone-600 hover:bg-stone-100 transition";
    });

    if (state.prodSubTab === "showcase") {
      renderShowcasePanel();
    } else {
      renderProductsPanel();
    }
  }

  function renderShowcasePanel() {
    const sc = state.showcase || Store.getDefaultShowcase();
    const hero = sc.hero || {};
    const items = Array.isArray(sc.items) ? sc.items : [];

    const statusBanner = document.getElementById("sc-daily-status-banner");
    if (statusBanner) {
      const today = U.getTodayISO();
      const timeSuffix = sc.updated_at ? ` lúc ${U.formatTimeVN(sc.updated_at)}` : "";
      if (sc.updated_date === today) {
        statusBanner.className =
          "rounded-xl px-3.5 py-2.5 text-xs font-semibold border bg-emerald-50 border-emerald-200 text-emerald-900";
        statusBanner.textContent = `✓ Đã cập nhật ảnh thật cho Hôm nay (${U.formatDateShort(today)}${timeSuffix}) — khách mở app sẽ thấy ngay ảnh ngày hôm nay!`;
      } else if (sc.updated_date) {
        statusBanner.className =
          "rounded-xl px-3.5 py-2.5 text-xs font-semibold border bg-amber-50 border-amber-200 text-amber-900";
        statusBanner.textContent = `📅 Lần cập nhật ảnh gần nhất: ${U.formatDateVN(sc.updated_date)}${timeSuffix}. Chụp ảnh mới sáng nay để trang chủ tự chuyển sang ngày hôm nay!`;
      } else {
        statusBanner.className =
          "rounded-xl px-3.5 py-2.5 text-xs font-semibold border bg-stone-50 border-stone-200 text-stone-700";
        statusBanner.textContent = `📸 Đang dùng ảnh demo ban đầu. Bấm "Chụp ảnh bìa thật" hoặc bấm vào từng ảnh bên dưới để cập nhật ảnh thịt tươi hôm nay (${U.formatDateVN(today)}).`;
      }
    }

    document.getElementById("sc-enabled-toggle").checked = sc.enabled !== false;
    document.getElementById("sc-hero-preview").src =
      hero.image_url || "assets/images/showcase-hero.svg";
    document.getElementById("sc-hero-image-url").value =
      hero.image_url || "assets/images/showcase-hero.svg";
    document.getElementById("sc-hero-badge").value = hero.badge || "";
    document.getElementById("sc-hero-title").value = hero.title || "";
    document.getElementById("sc-hero-subtitle").value = hero.subtitle || "";

    const listEl = document.getElementById("admin-showcase-list");
    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="sm:col-span-2 lg:col-span-3 bg-stone-50 rounded-2xl p-8 text-center border border-dashed border-stone-300 space-y-2">
          <div class="text-3xl">🖼️</div>
          <p class="text-xs font-bold text-stone-700">Chưa có ảnh trưng bày nào trong bộ sưu tập</p>
          <p class="text-[11px] text-stone-500">Bấm <strong>"+ Thêm ảnh trưng bày"</strong> để chụp ảnh thịt tươi thực tế hôm nay.</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = items
      .map(
        (it) => `
        <div class="bg-stone-50 rounded-2xl overflow-hidden border border-stone-200 flex flex-col">
          <div class="relative h-36 bg-stone-200 cursor-pointer group" data-edit-showcase-item="${U.escapeHtml(it.id)}">
            <img src="${U.escapeHtml(it.image_url || "assets/images/placeholder-beef.svg")}" alt="${U.escapeHtml(it.title)}" class="w-full h-full object-cover" />
            ${
              it.tag
                ? `<span class="absolute top-2 left-2 bg-black/65 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">${U.escapeHtml(it.tag)}</span>`
                : ""
            }
            <div class="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[11px] font-bold text-center py-1">📷 Bấm để thay ảnh thật</div>
          </div>
          <div class="p-3 flex-1 flex flex-col justify-between gap-2 bg-white">
            <div>
              <h4 class="font-bold text-xs text-stone-900 truncate">${U.escapeHtml(it.title)}</h4>
              <p class="text-[11px] text-stone-500 line-clamp-2 mt-0.5">${U.escapeHtml(it.caption || "")}</p>
            </div>
            <div class="flex items-center gap-1.5 pt-1">
              <button type="button" data-edit-showcase-item="${U.escapeHtml(it.id)}" class="flex-1 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-[11px] font-bold">
                ✏️ Sửa / Đổi ảnh
              </button>
              <button type="button" data-delete-showcase-item="${U.escapeHtml(it.id)}" class="px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold">
                🗑️
              </button>
            </div>
          </div>
        </div>
      `
      )
      .join("");
  }

  async function handleShowcaseHeroPhotoPicked(file) {
    if (!file) return;
    const statusEl = document.getElementById("sc-hero-img-status");
    statusEl.textContent = "Đang xử lý & nén ảnh bìa thực tế...";
    try {
      const { url, sizeKB } = await Store.uploadProductImage(file);
      document.getElementById("sc-hero-image-url").value = url;
      document.getElementById("sc-hero-preview").src = url;
      const current = state.showcase || Store.getDefaultShowcase();
      state.showcase = await Store.saveShowcase({
        ...current,
        hero: {
          ...current.hero,
          badge: document.getElementById("sc-hero-badge").value,
          title: document.getElementById("sc-hero-title").value || current.hero.title,
          subtitle: document.getElementById("sc-hero-subtitle").value,
          image_url: url,
        },
      });
      renderShowcasePanel();
      statusEl.textContent = `✓ Đã lưu ảnh bìa thật lên trang chủ (nén gọn còn ${sizeKB} KB).`;
      U.showToast("Đã cập nhật ảnh bìa trưng bày thật trên trang chủ!");
    } catch (err) {
      statusEl.textContent = "Lỗi tải ảnh: " + err.message;
      U.showToast(err.message, "error");
    }
  }

  function openShowcaseItemModal(item = null) {
    document.getElementById("sim-modal-title").textContent = item
      ? "Chỉnh sửa ảnh trưng bày"
      : "Thêm ảnh trưng bày mới";
    document.getElementById("sim-id").value = item?.id || "";
    const imgUrl = item?.image_url || "assets/images/placeholder-beef.svg";
    document.getElementById("sim-image-url").value = imgUrl;
    document.getElementById("sim-img-preview").src = imgUrl;
    document.getElementById("sim-tag").value = item?.tag || "";
    document.getElementById("sim-title").value = item?.title || "";
    document.getElementById("sim-caption").value = item?.caption || "";
    document.getElementById("sim-img-status").textContent =
      "Chụp ảnh thịt tươi chụp thực tế hoặc chọn từ máy — hệ thống tự nén gọn.";
    document.getElementById("sim-delete-btn").classList.toggle("hidden", !item);
    document.getElementById("showcase-item-modal").classList.remove("hidden");
  }

  async function handleShowcaseItemPhotoPicked(file) {
    if (!file) return;
    const statusEl = document.getElementById("sim-img-status");
    statusEl.textContent = "Đang xử lý & nén ảnh thực tế...";
    try {
      const { url, sizeKB } = await Store.uploadProductImage(file);
      document.getElementById("sim-image-url").value = url;
      document.getElementById("sim-img-preview").src = url;
      statusEl.textContent = `✓ Đã tải ảnh thành công (nén gọn còn ${sizeKB} KB). Bấm "Lưu ảnh trưng bày" để hoàn tất.`;
      U.showToast("Đã chọn ảnh trưng bày thực tế!");
    } catch (err) {
      statusEl.textContent = "Lỗi tải ảnh: " + err.message;
      U.showToast(err.message, "error");
    }
  }

  // ==========================================================================
  // TAB 4: TẠO POSTER MÃ QR & DANH BẠ KHÁCH HÀNG
  // ==========================================================================
  function getDefaultCustomerOrderUrl() {
    const loc = window.location.href;
    if (loc.includes("admin.html")) {
      return loc.replace(/admin\.html.*$/i, "index.html");
    }
    return window.location.origin + "/";
  }

  async function renderQrPanel() {
    const urlInput = document.getElementById("qr-url-input");
    if (!urlInput.value) {
      urlInput.value = getDefaultCustomerOrderUrl();
    }
    await drawQrPoster(urlInput.value.trim());

    // Danh bạ khách hàng
    document.getElementById("customer-count-badge").textContent = `${state.customers.length} khách`;
    const listEl = document.getElementById("admin-customers-list");
    if (state.customers.length === 0) {
      listEl.innerHTML = `<p class="text-xs text-stone-400">Chưa có khách hàng nào đăng ký.</p>`;
      return;
    }

    listEl.innerHTML = state.customers
      .map((c) => {
        const custOrders = state.orders.filter(
          (o) =>
            o.status !== "cancelled" &&
            U.normalizePhone(o.customer_phone) === U.normalizePhone(c.phone)
        );
        const totalSpent = custOrders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0);
        return `
          <div class="p-3 rounded-xl bg-stone-50 border border-stone-200/80 text-xs flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="font-bold text-stone-900">${U.escapeHtml(c.full_name)} • <a href="tel:${U.escapeHtml(c.phone)}" class="text-brand-700">${U.escapeHtml(c.phone)}</a></div>
              <div class="text-stone-500 mt-0.5">📍 ${U.escapeHtml(c.address)}</div>
            </div>
            <div class="text-right shrink-0">
              <div class="bg-white border border-stone-200 px-2 py-0.5 rounded-lg font-bold text-stone-700">${custOrders.length} đơn</div>
              <div class="text-[11px] font-extrabold text-brand-700 mt-0.5">${U.formatVND(totalSpent)}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  async function drawQrPoster(targetUrl) {
    const canvas = document.getElementById("qr-poster-canvas");
    const ctx = canvas.getContext("2d");
    const W = 540;
    const H = 680;
    canvas.width = W;
    canvas.height = H;

    // Nền poster
    ctx.fillStyle = "#faf7f4";
    ctx.fillRect(0, 0, W, H);

    // Header đỏ đô
    ctx.fillStyle = "#9b1c22";
    ctx.fillRect(0, 0, W, 130);

    const s = state.shopSettings || {};
    const shopName = s.shop_name || CFG.shopName;
    const phone = s.phone || CFG.phone;
    const address = s.address || CFG.address;

    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "800 26px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(shopName, W / 2, 58);

    ctx.fillStyle = "#fde8e8";
    ctx.font = "500 15px 'Be Vietnam Pro', sans-serif";
    ctx.fillText("QUÉT MÃ QR ĐỂ ĐẶT THỊT BÒ TƯƠI NGON", W / 2, 95);

    // Khung trắng chứa mã QR
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#e7ddd4";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(70, 160, 400, 400, 24);
    ctx.fill();
    ctx.stroke();

    if (typeof window.QRious !== "undefined") {
      const qr = new window.QRious({
        value: targetUrl || "https://example.com",
        size: 340,
        padding: 12,
        level: "M",
        foreground: "#1f1a17",
        background: "#ffffff",
      });
      ctx.drawImage(qr.canvas, 100, 190, 340, 340);
    } else {
      ctx.fillStyle = "#9b1c22";
      ctx.font = "700 16px sans-serif";
      ctx.fillText("Không tải được bộ tạo mã QR", W / 2, 360);
    }

    // Chân poster
    ctx.fillStyle = "#1f1a17";
    ctx.font = "700 18px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(`Hotline / Zalo: ${phone}`, W / 2, 608);

    ctx.fillStyle = "#6b625c";
    ctx.font = "500 13px 'Be Vietnam Pro', sans-serif";
    ctx.fillText(address, W / 2, 640);
  }

  // ==========================================================================
  // TAB 5: CÀI ĐẶT CỬA HÀNG & TÀI KHOẢN CHỦ SHOP
  // ==========================================================================
  function renderSettingsPanel() {
    const s = state.shopSettings || {};
    document.getElementById("set-shop-name").value = s.shop_name || "";
    document.getElementById("set-tagline").value = s.tagline || "";
    document.getElementById("set-phone").value = s.phone || "";
    document.getElementById("set-hours").value = s.open_hours || "";
    document.getElementById("set-address").value = s.address || "";
    document.getElementById("set-bank-id").value = s.bank_id || "MB";
    document.getElementById("set-bank-acc").value = s.bank_account_no || "";
    document.getElementById("set-bank-name").value = s.bank_account_name || "";

    const sess = state.ownerSession;
    if (sess) {
      document.getElementById("owner-account-badge").textContent = `${sess.displayName} (${sess.username})`;
      document.getElementById("own-display-name").value = sess.displayName || "Chủ cửa hàng";
      const userInp = document.getElementById("own-username");
      userInp.value = sess.username || "";
      userInp.disabled = Store.isSupabaseMode();
      document
        .getElementById("own-current-pw-wrap")
        .classList.toggle("hidden", Store.isSupabaseMode());
      document.getElementById("own-current-pw").required = !Store.isSupabaseMode();
    }
  }

  // ==========================================================================
  // CHUYỂN TAB & SỰ KIỆN
  // ==========================================================================
  function switchAdminTab(tab) {
    state.activeTab = tab;
    ["orders", "revenue", "products", "qr", "settings"].forEach((t) => {
      document.getElementById(`panel-${t}`).classList.toggle("hidden", t !== tab);
    });
    document.querySelectorAll(".admin-tab").forEach((btn) => {
      const active = btn.dataset.adminTab === tab;
      btn.className = active
        ? "admin-tab py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-bold bg-brand-700 text-white flex items-center justify-center gap-1 transition"
        : "admin-tab py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold text-stone-300 hover:bg-white/10 flex items-center justify-center gap-1 transition";
    });

    if (tab === "orders") renderOrdersPanel();
    if (tab === "revenue") renderRevenuePanel();
    if (tab === "products") {
      renderProductsPanel();
      renderShowcasePanel();
    }
    if (tab === "qr") renderQrPanel();
    if (tab === "settings") renderSettingsPanel();
  }

  function bindEvents() {
    // Thiết lập tài khoản Chủ cửa hàng lần đầu (chạy thật, không mật khẩu mặc định)
    document.getElementById("admin-setup-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("admin-setup-submit");
      btn.disabled = true;
      btn.textContent = "Đang khởi tạo...";
      try {
        const sess = await Store.setupLocalOwnerAccount({
          shopName: document.getElementById("setup-shop-name").value,
          phone: document.getElementById("setup-shop-phone").value,
          displayName: "Chủ cửa hàng",
          username: document.getElementById("setup-owner-username").value,
          password: document.getElementById("setup-owner-password").value,
        });
        state.ownerSession = sess;
        showAdminApp();
        await loadAllData();
        U.showToast("Đã thiết lập tài khoản Chủ cửa hàng thành công!");
      } catch (err) {
        U.showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Tạo tài khoản Chủ cửa hàng & Bắt đầu";
      }
    });

    // Đăng nhập Chủ cửa hàng (tách biệt hoàn toàn với tài khoản khách)
    document.getElementById("admin-login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("admin-login-submit");
      btn.disabled = true;
      btn.textContent = "Đang xác thực...";
      try {
        const sess = await Store.loginAdmin({
          identifier: document.getElementById("admin-username-input").value,
          password: document.getElementById("admin-password-input").value,
        });
        state.ownerSession = sess;
        showAdminApp();
        await loadAllData();
        U.showToast(`Chào mừng ${sess.displayName}!`);
      } catch (err) {
        U.showToast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Đăng nhập Chủ cửa hàng";
      }
    });

    document.getElementById("admin-logout-btn").addEventListener("click", async () => {
      await Store.logoutAdmin();
      location.reload();
    });

    // Chuyển tab
    document.querySelectorAll(".admin-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchAdminTab(btn.dataset.adminTab));
    });

    // Âm báo + Thông báo hệ thống + Rung điện thoại
    document.getElementById("toggle-sound-btn").addEventListener("click", async () => {
      state.soundEnabled = !state.soundEnabled;
      document.getElementById("sound-icon").textContent = state.soundEnabled ? "🔔" : "🔕";
      document.getElementById("sound-label").textContent = state.soundEnabled
        ? "Báo đơn: Bật"
        : "Báo đơn: Tắt";
      if (state.soundEnabled) {
        U.playNewOrderChime();
        U.vibrateDevice([150, 80, 150]);
        const perm = await U.requestNotificationPermission();
        syncNotifBanner();
        if (perm === "granted") {
          U.showToast("🔔 Đã bật chuông, rung & thông báo hệ thống khi có đơn mới!");
        } else if (perm === "denied") {
          U.showToast("🔔 Đã bật chuông & rung (trình duyệt đang chặn thông báo nổi).", "warning");
        } else {
          U.showToast("🔔 Đã bật chuông & rung báo đơn mới!");
        }
      } else {
        stopTitleFlash();
        U.showToast("🔕 Đã tạm tắt báo đơn mới");
      }
    });

    document.getElementById("btn-enable-sys-notif")?.addEventListener("click", async () => {
      const perm = await U.requestNotificationPermission();
      syncNotifBanner();
      if (perm === "granted") {
        U.playNewOrderChime();
        U.vibrateDevice([150, 80, 150]);
        await U.showSystemNotification({
          title: `✓ Đã bật báo đơn — ${state.shopSettings?.shop_name || CFG.shopName}`,
          body: "Khi có khách đặt thịt bò, thiết bị sẽ hiện thông báo nổi, đổ chuông và rung ngay!",
          tag: "beef-notif-test",
        });
        U.showToast("✓ Đã bật thông báo hệ thống thành công!");
      } else if (perm === "denied") {
        U.showToast("Bạn đã từ chối quyền thông báo — hãy bật lại trong Cài đặt trình duyệt.", "warning");
      }
    });

    document.getElementById("btn-dismiss-notif-banner")?.addEventListener("click", () => {
      sessionStorage.setItem("beef_admin_notif_dismissed", "1");
      syncNotifBanner();
    });

    // Dừng nhấp nháy tiêu đề khi Chủ shop bấm xem trang
    window.addEventListener("focus", stopTitleFlash);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") stopTitleFlash();
    });

    // Lắng nghe đơn hàng mới realtime / tab khác
    Store.subscribeOrders(async (isNew) => {
      if (!state.ownerSession) return;
      const addedOrders = await loadAllData();
      if (isNew || addedOrders.length > 0) {
        const newestOrder = addedOrders[0] || state.orders.find((o) => o.status === "new") || null;
        await triggerNewOrderAlert(newestOrder);
      }
    });

    // Lọc ngày đơn hàng
    document.querySelectorAll(".date-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.dateFilter = btn.dataset.dateFilter;
        document.getElementById("admin-date-picker").value = "";
        document.querySelectorAll(".date-filter-btn").forEach((b) => {
          const active = b.dataset.dateFilter === state.dateFilter;
          b.className = active
            ? "date-filter-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-700 text-white"
            : "date-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700 hover:bg-stone-200";
        });
        renderOrdersPanel();
      });
    });

    document.getElementById("admin-date-picker").addEventListener("change", (e) => {
      if (!e.target.value) return;
      state.dateFilter = "custom";
      state.customDate = e.target.value;
      document.querySelectorAll(".date-filter-btn").forEach((b) => {
        b.className =
          "date-filter-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700 hover:bg-stone-200";
      });
      renderOrdersPanel();
    });

    document.getElementById("status-filter-bar").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-status-filter]");
      if (!btn) return;
      state.statusFilter = btn.dataset.statusFilter;
      renderOrdersPanel();
    });

    document.getElementById("admin-order-search").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderOrdersPanel();
    });

    document.getElementById("admin-refresh-btn").addEventListener("click", async () => {
      await loadAllData();
      U.showToast("Đã làm mới dữ liệu");
    });

    // Thao tác trên từng dòng đơn hàng
    document.getElementById("admin-orders-list").addEventListener("click", async (e) => {
      const showAllBtn = e.target.closest("[data-show-all-dates]");
      if (showAllBtn) {
        state.dateFilter = "all";
        state.statusFilter = "all";
        document.getElementById("admin-date-picker").value = "";
        syncDateFilterButtonsUI();
        renderOrdersPanel();
        return;
      }

      const copyBtn = e.target.closest("[data-copy-ship]");
      if (copyBtn) {
        const o = state.orders.find((ord) => ord.id === copyBtn.dataset.copyShip);
        if (!o) return;
        const lines = (o.items || [])
          .map((it) => `- ${it.product_name}: ${it.actual_kg ?? it.ordered_kg} kg (${it.prep_style})`)
          .join("\n");
        const payNote = o.is_paid
          ? "Đã thanh toán (KHÔNG thu tiền)"
          : `Thu hộ: ${U.formatVND(o.total_amount)}`;
        const text = `🥩 ĐƠN #${o.order_code} (${U.formatDateVN(o.delivery_date)} - ${o.delivery_slot})\n👤 ${o.customer_name} - ${o.customer_phone}\n📍 ${o.delivery_address}\n${lines}\n💰 Tổng (${o.total_kg} kg): ${U.formatVND(o.total_amount)} — ${payNote}${o.note ? `\n📝 Ghi chú: ${o.note}` : ""}`;
        try {
          await U.copyToClipboard(text);
          U.showToast("Đã copy tóm tắt đơn để dán Zalo gửi giao hàng!");
        } catch (_) {
          U.showToast("Không thể copy tự động trên trình duyệt này.", "warning");
        }
        return;
      }

      const nextBtn = e.target.closest("[data-set-status]");
      if (nextBtn) {
        const id = nextBtn.dataset.setStatus;
        const nextStatus = nextBtn.dataset.nextStatus;
        await Store.updateOrderStatus(id, nextStatus);
        await loadAllData();
        U.showToast(`Đã chuyển trạng thái: ${U.STATUS_META[nextStatus]?.label}`);
        return;
      }

      const cancelBtn = e.target.closest("[data-cancel-order]");
      if (cancelBtn) {
        if (!confirm("Bạn chắc chắn muốn hủy đơn hàng này?")) return;
        await Store.updateOrderStatus(cancelBtn.dataset.cancelOrder, "cancelled");
        await loadAllData();
        U.showToast("Đã hủy đơn hàng");
        return;
      }

      const paidBtn = e.target.closest("[data-toggle-paid]");
      if (paidBtn) {
        const paid = await Store.toggleOrderPaid(paidBtn.dataset.togglePaid);
        await loadAllData();
        U.showToast(paid ? "Đã đánh dấu: Đã thu tiền ✓" : "Đã chuyển về: Chưa thu tiền");
        return;
      }

      const weighBtn = e.target.closest("[data-open-weigh]");
      if (weighBtn) {
        openWeighModal(weighBtn.dataset.openWeigh);
      }
    });

    // Modal cân thực tế
    document.getElementById("weigh-close").addEventListener("click", () => {
      document.getElementById("weigh-modal").classList.add("hidden");
    });
    document.getElementById("weigh-items-list").addEventListener("input", recalcWeighPreview);
    document.getElementById("weigh-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const orderId = document.getElementById("weigh-order-id").value;
      const map = {};
      document.querySelectorAll(".weigh-kg-input").forEach((inp) => {
        map[inp.dataset.weighItem] = inp.value;
      });
      await Store.updateOrderActualWeights(orderId, map);
      document.getElementById("weigh-modal").classList.add("hidden");
      await loadAllData();
      U.showToast("Đã cập nhật trọng lượng cân thực tế & tính lại tiền!");
    });

    // Tab Doanh thu
    document.querySelectorAll(".rev-period-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.revPeriod = btn.dataset.revPeriod;
        document.querySelectorAll(".rev-period-btn").forEach((b) => {
          const active = b.dataset.revPeriod === state.revPeriod;
          b.className = active
            ? "rev-period-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-brand-700 text-white"
            : "rev-period-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700";
        });
        renderRevenuePanel();
      });
    });

    const onCustomRevDate = () => {
      state.revPeriod = "custom";
      document.querySelectorAll(".rev-period-btn").forEach((b) => {
        b.className = "rev-period-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-stone-100 text-stone-700";
      });
      renderRevenuePanel();
    };
    document.getElementById("rev-from").addEventListener("change", onCustomRevDate);
    document.getElementById("rev-to").addEventListener("change", onCustomRevDate);
    document.getElementById("export-csv-btn").addEventListener("click", exportOrdersCsv);

    // Chuyển mục con trong Tab Giá & Ảnh (Thực đơn vs Trưng bày trang chủ)
    document.querySelectorAll(".prod-subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchProdSubTab(btn.dataset.prodSubtab));
    });

    // Trưng bày trang chủ: bật/tắt, khôi phục demo, lưu Banner & chụp ảnh thật
    document.getElementById("sc-enabled-toggle").addEventListener("change", async (e) => {
      const current = state.showcase || Store.getDefaultShowcase();
      try {
        state.showcase = await Store.saveShowcase({
          ...current,
          enabled: e.target.checked,
        });
        U.showToast(
          e.target.checked
            ? "Đã bật hiển thị phần trưng bày trên trang chủ"
            : "Đã tạm ẩn phần trưng bày trên trang chủ"
        );
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    document.getElementById("btn-reset-showcase").addEventListener("click", async () => {
      if (!confirm("Khôi phục phần trưng bày trang chủ về mẫu demo ban đầu?")) return;
      try {
        state.showcase = await Store.resetShowcaseToDemo();
        renderShowcasePanel();
        U.showToast("Đã khôi phục trưng bày mẫu demo!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    document.getElementById("sc-hero-camera").addEventListener("change", (e) => {
      handleShowcaseHeroPhotoPicked(e.target.files?.[0]);
      e.target.value = "";
    });
    document.getElementById("sc-hero-gallery").addEventListener("change", (e) => {
      handleShowcaseHeroPhotoPicked(e.target.files?.[0]);
      e.target.value = "";
    });

    document.getElementById("showcase-hero-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const current = state.showcase || Store.getDefaultShowcase();
      try {
        state.showcase = await Store.saveShowcase({
          ...current,
          hero: {
            badge: document.getElementById("sc-hero-badge").value,
            title: document.getElementById("sc-hero-title").value,
            subtitle: document.getElementById("sc-hero-subtitle").value,
            image_url: document.getElementById("sc-hero-image-url").value,
          },
        });
        renderShowcasePanel();
        U.showToast("Đã lưu Banner trưng bày trang chủ!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    // Bộ sưu tập thẻ trưng bày: thêm / sửa / xóa
    document.getElementById("btn-add-showcase-item").addEventListener("click", () => {
      openShowcaseItemModal(null);
    });

    document.getElementById("admin-showcase-list").addEventListener("click", async (e) => {
      const delBtn = e.target.closest("[data-delete-showcase-item]");
      if (delBtn) {
        if (!confirm("Xóa ảnh này khỏi phần trưng bày trang chủ?")) return;
        const id = delBtn.dataset.deleteShowcaseItem;
        const current = state.showcase || Store.getDefaultShowcase();
        try {
          state.showcase = await Store.saveShowcase({
            ...current,
            items: (current.items || []).filter((it) => it.id !== id),
          });
          renderShowcasePanel();
          U.showToast("Đã xóa ảnh trưng bày");
        } catch (err) {
          U.showToast(err.message, "error");
        }
        return;
      }

      const editBtn = e.target.closest("[data-edit-showcase-item]");
      if (editBtn) {
        const id = editBtn.dataset.editShowcaseItem;
        const item = (state.showcase?.items || []).find((it) => it.id === id);
        if (item) openShowcaseItemModal(item);
      }
    });

    const closeSim = () => document.getElementById("showcase-item-modal").classList.add("hidden");
    document.getElementById("sim-close").addEventListener("click", closeSim);
    document.getElementById("sim-cancel-btn").addEventListener("click", closeSim);
    document.getElementById("sim-camera-input").addEventListener("change", (e) => {
      handleShowcaseItemPhotoPicked(e.target.files?.[0]);
      e.target.value = "";
    });
    document.getElementById("sim-gallery-input").addEventListener("change", (e) => {
      handleShowcaseItemPhotoPicked(e.target.files?.[0]);
      e.target.value = "";
    });

    document.getElementById("showcase-item-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const current = state.showcase || Store.getDefaultShowcase();
      const items = [...(current.items || [])];
      const existingId = document.getElementById("sim-id").value;
      const entry = {
        id: existingId || `sc-${U.generateId()}`,
        tag: document.getElementById("sim-tag").value,
        title: document.getElementById("sim-title").value,
        caption: document.getElementById("sim-caption").value,
        image_url: document.getElementById("sim-image-url").value,
      };
      const idx = existingId ? items.findIndex((it) => it.id === existingId) : -1;
      if (idx !== -1) {
        items[idx] = entry;
      } else {
        items.push(entry);
      }
      try {
        state.showcase = await Store.saveShowcase({ ...current, items });
        closeSim();
        renderShowcasePanel();
        U.showToast("Đã lưu ảnh trưng bày lên trang chủ!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    document.getElementById("sim-delete-btn").addEventListener("click", async () => {
      const id = document.getElementById("sim-id").value;
      if (!id || !confirm("Xóa ảnh này khỏi phần trưng bày trang chủ?")) return;
      const current = state.showcase || Store.getDefaultShowcase();
      try {
        state.showcase = await Store.saveShowcase({
          ...current,
          items: (current.items || []).filter((it) => it.id !== id),
        });
        closeSim();
        renderShowcasePanel();
        U.showToast("Đã xóa ảnh trưng bày");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    // Tab Giá & Ảnh sản phẩm
    document.getElementById("btn-add-product").addEventListener("click", () =>
      openProductEditModal(null)
    );

    document.getElementById("admin-products-list").addEventListener("click", async (e) => {
      const savePriceBtn = e.target.closest("[data-save-price]");
      if (savePriceBtn) {
        const id = savePriceBtn.dataset.savePrice;
        const input = document.querySelector(`[data-quick-price-input="${id}"]`);
        try {
          await Store.quickUpdatePrice(id, input.value);
          await loadAllData();
          U.showToast("Đã cập nhật giá thịt bò mới!");
        } catch (err) {
          U.showToast(err.message, "error");
        }
        return;
      }

      const toggleBtn = e.target.closest("[data-toggle-avail]");
      if (toggleBtn) {
        const avail = await Store.toggleProductAvailability(toggleBtn.dataset.toggleAvail);
        await loadAllData();
        U.showToast(avail ? "Đã bật: Còn hàng" : "Đã chuyển: Tạm hết hàng");
        return;
      }

      const editBtn = e.target.closest("[data-edit-product]");
      if (editBtn) {
        const prod = state.products.find((p) => p.id === editBtn.dataset.editProduct);
        if (prod) openProductEditModal(prod);
      }
    });

    // Modal thêm / sửa sản phẩm + chụp ảnh thực tế
    const closePem = () => document.getElementById("product-edit-modal").classList.add("hidden");
    document.getElementById("pem-close").addEventListener("click", closePem);
    document.getElementById("pem-cancel-btn").addEventListener("click", closePem);

    document.getElementById("pem-camera-input").addEventListener("change", (e) => {
      handleProductPhotoPicked(e.target.files?.[0]);
      e.target.value = "";
    });
    document.getElementById("pem-gallery-input").addEventListener("change", (e) => {
      handleProductPhotoPicked(e.target.files?.[0]);
      e.target.value = "";
    });

    document.getElementById("product-edit-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await Store.saveProduct({
          id: document.getElementById("pem-id").value || undefined,
          name: document.getElementById("pem-name").value,
          category: document.getElementById("pem-category").value,
          price_per_kg: document.getElementById("pem-price").value,
          unit_label: document.getElementById("pem-unit").value,
          step_kg: document.getElementById("pem-step").value,
          description: document.getElementById("pem-desc").value,
          image_url: document.getElementById("pem-image-url").value,
        });
        closePem();
        await loadAllData();
        U.showToast("Đã lưu thông tin loại thịt!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    document.getElementById("pem-delete-btn").addEventListener("click", async () => {
      const id = document.getElementById("pem-id").value;
      if (!id || !confirm("Bạn có chắc muốn xóa loại thịt này khỏi thực đơn?")) return;
      await Store.deleteProduct(id);
      closePem();
      await loadAllData();
      U.showToast("Đã xóa loại thịt khỏi thực đơn");
    });

    // Tab Mã QR & Sao lưu
    document.getElementById("qr-regenerate-btn").addEventListener("click", async () => {
      const url = document.getElementById("qr-url-input").value.trim();
      await drawQrPoster(url);
      U.showToast("Đã tạo lại Poster mã QR!");
    });

    document.getElementById("qr-download-btn").addEventListener("click", () => {
      const canvas = document.getElementById("qr-poster-canvas");
      const a = document.createElement("a");
      a.download = `ma-qr-dat-thit-bo.png`;
      a.href = canvas.toDataURL("image/png");
      a.click();
      U.showToast("Đã tải ảnh Poster QR về máy!");
    });

    document.getElementById("btn-check-app-update")?.addEventListener("click", () => {
      window.BeefPWA?.checkForUpdates(true);
    });

    document.getElementById("btn-export-backup").addEventListener("click", () => {
      const json = Store.exportBackupJson();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sao-luu-tiem-thit-bo-${U.getTodayISO()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      U.showToast("Đã xuất file sao lưu!");
    });

    document.getElementById("input-import-backup").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        try {
          Store.importBackupJson(ev.target.result);
          await loadAllData();
          U.showToast("Khôi phục dữ liệu thành công!");
        } catch (err) {
          U.showToast("File sao lưu không hợp lệ!", "error");
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

    // Tab Cài đặt: Lưu thông tin cửa hàng & VietQR
    document.getElementById("shop-settings-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        state.shopSettings = await Store.saveShopSettings({
          shop_name: document.getElementById("set-shop-name").value,
          tagline: document.getElementById("set-tagline").value,
          phone: document.getElementById("set-phone").value,
          open_hours: document.getElementById("set-hours").value,
          address: document.getElementById("set-address").value,
          bank_id: document.getElementById("set-bank-id").value,
          bank_account_no: document.getElementById("set-bank-acc").value,
          bank_account_name: document.getElementById("set-bank-name").value,
        });
        applyShopSettingsUI();
        U.showToast("Đã lưu thông tin cửa hàng & cập nhật cho khách!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });

    // Tab Cài đặt: Đổi tài khoản / mật khẩu Chủ cửa hàng
    document.getElementById("owner-credentials-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const updatedSess = await Store.changeOwnerCredentials({
          currentPassword: document.getElementById("own-current-pw").value,
          newUsername: document.getElementById("own-username").value,
          newPassword: document.getElementById("own-new-pw").value,
          displayName: document.getElementById("own-display-name").value,
        });
        state.ownerSession = updatedSess;
        document.getElementById("own-current-pw").value = "";
        document.getElementById("own-new-pw").value = "";
        renderSettingsPanel();
        U.showToast("Đã cập nhật tài khoản Chủ cửa hàng thành công!");
      } catch (err) {
        U.showToast(err.message, "error");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
