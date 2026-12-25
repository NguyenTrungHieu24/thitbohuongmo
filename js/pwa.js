/**
 * Hỗ trợ cài đặt Web thành App trên màn hình chính (PWA) cho cả iPhone (Safari) & Android (Chrome)
 * Hiển thị nút "Cài App" và hộp thoại hướng dẫn thân thiện giống các app đặt đồ ăn hiện đại.
 */
window.BeefPWA = (() => {
  let deferredPrompt = null;
  let swRegistration = null;
  let lastUpdateCheckAt = 0;
  let isReloadingForUpdate = false;
  let config = {
    appType: "customer", // 'customer' | 'admin'
    buttonSelector: "#btn-install-app",
  };

  function isStandalone() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true
    );
  }

  function detectPlatform() {
    const ua = navigator.userAgent || "";
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isInAppBrowser = /Zalo|FBAN|FBAV|Messenger|Instagram|Line/i.test(ua);
    return { isIOS, isAndroid, isInAppBrowser };
  }

  function isUserBusyInModal() {
    const busyIds = [
      "cart-modal",
      "auth-modal",
      "product-edit-modal",
      "showcase-item-modal",
      "weigh-modal",
    ];
    return busyIds.some((id) => {
      const el = document.getElementById(id);
      return el && !el.classList.contains("hidden");
    });
  }

  function showUpdateBanner() {
    let banner = document.getElementById("pwa-update-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "pwa-update-banner";
      banner.className =
        "fixed top-3 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-24px)] max-w-md bg-stone-900 text-white rounded-2xl px-4 py-3 shadow-2xl border border-white/15 flex items-center justify-between gap-3 animate-slide-up";
      banner.innerHTML = `
        <div class="text-xs leading-snug">
          <div class="font-extrabold text-amber-300">✨ Có phiên bản mới</div>
          <div class="text-white/80 text-[11px]">Bấm cập nhật để tải giao diện & tính năng mới nhất.</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="pwa-reload-now-btn" class="px-3 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-600 text-white text-xs font-bold">
            Cập nhật ngay
          </button>
          <button type="button" id="pwa-update-close-btn" class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold">✕</button>
        </div>
      `;
      document.body.appendChild(banner);
      banner.querySelector("#pwa-reload-now-btn")?.addEventListener("click", () => {
        if (swRegistration?.waiting) {
          swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
        }
        window.location.reload();
      });
      banner.querySelector("#pwa-update-close-btn")?.addEventListener("click", () => {
        banner.remove();
      });
    }
  }

  function handleActivatedUpdate() {
    if (isReloadingForUpdate) return;
    if (isUserBusyInModal()) {
      showUpdateBanner();
      return;
    }
    isReloadingForUpdate = true;
    window.BeefUtils?.showToast("✨ Đã có bản cập nhật mới — đang làm mới ứng dụng...");
    setTimeout(() => {
      window.location.reload();
    }, 900);
  }

  async function checkForUpdates(manual = false) {
    if (!swRegistration) {
      if (manual) {
        window.BeefUtils?.showToast("Đang dùng bản mới nhất trực tiếp từ mạng!");
      }
      return false;
    }
    const now = Date.now();
    if (!manual && now - lastUpdateCheckAt < 60 * 1000) return false;
    lastUpdateCheckAt = now;

    try {
      await swRegistration.update();
      if (swRegistration.waiting) {
        swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
        showUpdateBanner();
        return true;
      }
      if (manual) {
        window.BeefUtils?.showToast("✓ Ứng dụng đang ở phiên bản mới nhất!");
      }
      return false;
    } catch (_) {
      if (manual) {
        window.BeefUtils?.showToast("Không kiểm tra được cập nhật (kiểm tra kết nối mạng).", "warning");
      }
      return false;
    }
  }

  function registerServiceWorker() {
    if (
      !("serviceWorker" in navigator) ||
      !(
        window.location.protocol === "https:" ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1"
      )
    ) {
      return;
    }

    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // Chỉ tự làm mới khi nâng cấp từ bản cũ sang bản mới (không reload ở lần cài đầu tiên)
      if (hadController) {
        handleActivatedUpdate();
      }
    });

    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        swRegistration = reg;

        if (reg.waiting && hadController) {
          showUpdateBanner();
        }

        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              newWorker.postMessage({ type: "SKIP_WAITING" });
            }
          });
        });

        // Tự kiểm tra cập nhật khi khách quay lại app hoặc có mạng lại
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            checkForUpdates(false);
          }
        });
        window.addEventListener("online", () => {
          checkForUpdates(false);
        });
        // Kiểm tra định kỳ mỗi 30 phút (hữu ích khi Chủ shop mở /admin cả buổi sáng)
        setInterval(() => checkForUpdates(false), 30 * 60 * 1000);
      })
      .catch(() => {
        // Bỏ qua nếu mở trực tiếp qua file://
      });
  }

  function getModalMarkup() {
    const shopName = window.LIVE_SHOP_NAME || window.SHOP_CONFIG?.shopName || "Thịt Bò Tươi Sạch";
    const isAdmin = config.appType === "admin";
    const appTitle = isAdmin ? `Cài đặt Quản Lý ${shopName}` : `Cài đặt ${shopName}`;
    const appSubtitle = isAdmin
      ? "Thêm vào màn hình chính để xem đơn giờ cao điểm & doanh thu ngay không cần mở trình duyệt."
      : "Thêm vào màn hình chính để đặt thịt bò nhanh không cần mở trình duyệt hay quét lại mã QR.";
    const iconPath = isAdmin ? "assets/icons/admin-icon-192.png" : "assets/icons/icon-192.png";
    const { isIOS, isInAppBrowser } = detectPlatform();
    const canNativeInstall = Boolean(deferredPrompt);

    let stepsHtml = "";
    if (canNativeInstall) {
      stepsHtml = `
        <div class="bg-brand-50/80 border border-brand-200/80 rounded-2xl p-3.5 text-xs text-stone-700 space-y-2">
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">1</span>
            <span>Bấm nút <strong>"Cài đặt ngay"</strong> màu đỏ bên dưới.</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">2</span>
            <span>Xác nhận <strong>"Cài đặt" (Install)</strong> để biểu tượng xuất hiện trên màn hình chính.</span>
          </div>
        </div>
      `;
    } else if (isInAppBrowser) {
      stepsHtml = `
        <div class="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-stone-800 space-y-2.5">
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">1</span>
            <span>Bấm vào <strong>dấu 3 chấm (⋯)</strong> ở góc trên bên phải màn hình Zalo/Facebook.</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">2</span>
            <span>Chọn <strong>"Mở bằng Safari"</strong> (iPhone) hoặc <strong>"Mở bằng Chrome"</strong> (Android).</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">3</span>
            <span>Bấm lại nút <strong>"Cài App"</strong> và chọn <strong>"Thêm vào màn hình chính"</strong>.</span>
          </div>
        </div>
      `;
    } else if (isIOS) {
      stepsHtml = `
        <div class="bg-brand-50/80 border border-brand-200/80 rounded-2xl p-3.5 text-xs text-stone-800 space-y-2.5">
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">1</span>
            <span>Bấm vào <strong>nút Chia sẻ (biểu tượng mũi tên lên ⬆️)</strong> ở thanh dưới trình duyệt Safari.</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">2</span>
            <span>Kéo xuống tìm và chọn <strong>"Thêm vào màn hình chính" (Add to Home Screen)</strong>.</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">3</span>
            <span>Bấm <strong>"Thêm" (Add)</strong> ở góc phải trên để hoàn tất cài đặt.</span>
          </div>
        </div>
      `;
    } else {
      stepsHtml = `
        <div class="bg-brand-50/80 border border-brand-200/80 rounded-2xl p-3.5 text-xs text-stone-800 space-y-2.5">
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">1</span>
            <span>Bấm vào <strong>dấu 3 chấm (⋮)</strong> trên trình duyệt (hoặc nút <strong>Chia sẻ</strong> trên Safari).</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">2</span>
            <span>Chọn mục <strong>Chia sẻ... (Share)</strong> hoặc <strong>Cài đặt ứng dụng</strong>.</span>
          </div>
          <div class="flex items-start gap-2.5">
            <span class="w-5 h-5 rounded-full bg-brand-700 text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">3</span>
            <span>Chọn <strong>"Thêm vào màn hình chính" (Add to Home Screen)</strong> để tạo biểu tượng App.</span>
          </div>
        </div>
      `;
    }

    const primaryLabel = canNativeInstall ? "⬇ Cài đặt ngay" : "✓ Đã hiểu";

    return `
      <div class="bg-white w-full max-w-sm rounded-3xl p-5 shadow-2xl space-y-4 animate-slide-up border border-stone-200">
        <div class="flex items-start gap-3">
          <img src="${iconPath}" alt="App Icon" class="w-14 h-14 rounded-2xl shadow-md shrink-0 border border-stone-100" />
          <div class="flex-1 min-w-0">
            <div class="flex items-start justify-between gap-2">
              <h3 class="font-extrabold text-base text-stone-900 leading-snug">${window.BeefUtils.escapeHtml(appTitle)}</h3>
              <button type="button" id="pwa-close-x" class="text-stone-400 hover:text-stone-700 font-bold text-base leading-none p-1">✕</button>
            </div>
            <p class="text-xs text-stone-500 mt-1 leading-relaxed">${window.BeefUtils.escapeHtml(appSubtitle)}</p>
          </div>
        </div>

        ${stepsHtml}

        <div class="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            id="pwa-primary-action"
            class="flex-1 py-3 px-4 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-1.5"
          >
            ${primaryLabel}
          </button>
          <button
            type="button"
            id="pwa-dismiss-btn"
            class="px-4 py-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm transition shrink-0"
          >
            Để sau
          </button>
        </div>
      </div>
    `;
  }

  function ensureModalElement() {
    let overlay = document.getElementById("pwa-install-modal");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "pwa-install-modal";
      overlay.className =
        "hidden fixed inset-0 z-[60] bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-4 animate-fade-in";
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) closeInstallModal(false);
      });
      document.body.appendChild(overlay);
    }
    return overlay;
  }

  function openInstallModal() {
    if (isStandalone()) {
      window.BeefUtils.showToast("Bạn đang mở ứng dụng đã cài trên màn hình chính rồi!");
      return;
    }
    const overlay = ensureModalElement();
    overlay.innerHTML = getModalMarkup();
    overlay.classList.remove("hidden");

    overlay.querySelector("#pwa-close-x")?.addEventListener("click", () => closeInstallModal(false));
    overlay.querySelector("#pwa-dismiss-btn")?.addEventListener("click", () => closeInstallModal(true));
    overlay.querySelector("#pwa-primary-action")?.addEventListener("click", async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          window.BeefUtils.showToast("Đang cài đặt ứng dụng lên màn hình chính!");
          deferredPrompt = null;
          updateInstallButtonVisibility();
        }
        closeInstallModal(false);
      } else {
        closeInstallModal(false);
      }
    });
  }

  function closeInstallModal(rememberDismiss) {
    const overlay = document.getElementById("pwa-install-modal");
    if (overlay) overlay.classList.add("hidden");
    if (rememberDismiss) {
      const key = `beef_pwa_dismissed_${config.appType}`;
      localStorage.setItem(key, String(Date.now()));
    }
  }

  function updateInstallButtonVisibility() {
    const btn = document.querySelector(config.buttonSelector);
    if (!btn) return;
    if (isStandalone()) {
      btn.classList.add("hidden");
    } else {
      btn.classList.remove("hidden");
    }
  }

  function maybeAutoShowPrompt() {
    if (isStandalone()) return;
    const key = `beef_pwa_dismissed_${config.appType}`;
    const lastDismiss = Number(localStorage.getItem(key) || 0);
    const threeDaysMs = 3 * 24 * 60 * 60 * 1000;
    if (Date.now() - lastDismiss < threeDaysMs) return;

    // Không tự bật đè lên màn hình đăng nhập/tạo tài khoản
    const authModal = document.getElementById("auth-modal");
    const adminLogin = document.getElementById("admin-login-screen");
    if (authModal && !authModal.classList.contains("hidden")) return;
    if (adminLogin && !adminLogin.classList.contains("hidden")) return;

    openInstallModal();
  }

  function init(options = {}) {
    config = { ...config, ...options };
    registerServiceWorker();
    updateInstallButtonVisibility();

    const btn = document.querySelector(config.buttonSelector);
    if (btn) {
      btn.addEventListener("click", openInstallModal);
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      updateInstallButtonVisibility();
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      updateInstallButtonVisibility();
      closeInstallModal(false);
      window.BeefUtils.showToast("🎉 Đã cài App lên màn hình chính thành công!");
    });
  }

  return {
    init,
    openInstallModal,
    maybeAutoShowPrompt,
    checkForUpdates,
    isStandalone,
  };
})();
