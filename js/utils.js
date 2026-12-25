/**
 * Các hàm tiện ích dùng chung cho cả Trang Khách Hàng và Trang Chủ Cửa Hàng
 */
window.BeefUtils = (() => {
  const STATUS_META = {
    new: {
      label: "Đơn mới",
      badgeClass: "status-new",
      nextStatus: "preparing",
      nextLabel: "Nhận & Cắt thịt",
    },
    preparing: {
      label: "Đang chuẩn bị",
      badgeClass: "status-preparing",
      nextStatus: "delivering",
      nextLabel: "Bắt đầu giao",
    },
    delivering: {
      label: "Đang giao",
      badgeClass: "status-delivering",
      nextStatus: "completed",
      nextLabel: "Hoàn thành",
    },
    completed: {
      label: "Hoàn thành",
      badgeClass: "status-completed",
      nextStatus: null,
      nextLabel: null,
    },
    cancelled: {
      label: "Đã hủy",
      badgeClass: "status-cancelled",
      nextStatus: null,
      nextLabel: null,
    },
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatVND(amount) {
    const num = Math.round(Number(amount) || 0);
    return num.toLocaleString("vi-VN") + "đ";
  }

  function formatKg(val, unit = "kg") {
    const num = Number(val) || 0;
    const rounded = Math.round(num * 100) / 100;
    return `${rounded} ${unit}`;
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function toLocalISO(dateObj) {
    return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
  }

  function getTodayISO() {
    return toLocalISO(new Date());
  }

  function getTomorrowISO() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalISO(d);
  }

  function getOffsetDateISO(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return toLocalISO(d);
  }

  function formatDateVN(isoDate) {
    if (!isoDate) return "";
    const parts = isoDate.split("-");
    if (parts.length !== 3) return isoDate;
    const [y, m, d] = parts;
    const today = getTodayISO();
    const tomorrow = getTomorrowISO();
    if (isoDate === today) return `Hôm nay (${d}/${m})`;
    if (isoDate === tomorrow) return `Ngày mai (${d}/${m})`;
    return `${d}/${m}/${y}`;
  }

  function formatDateShort(isoDate) {
    if (!isoDate) return "";
    const [, m, d] = isoDate.split("-");
    return `${d}/${m}`;
  }

  function formatTimeVN(isoTs) {
    if (!isoTs) return "";
    const d = new Date(isoTs);
    if (Number.isNaN(d.getTime())) return "";
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function normalizePhone(phone) {
    return String(phone || "").replace(/[^\d]/g, "");
  }

  function isValidPhone(phone) {
    const cleaned = normalizePhone(phone);
    return cleaned.length >= 9 && cleaned.length <= 11;
  }

  function generateOrderCode() {
    const now = new Date();
    const rand = Math.floor(100 + Math.random() * 900);
    return `BO-${pad2(now.getDate())}${pad2(now.getHours())}${rand}`;
  }

  function generateId() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return "id-" + Date.now() + "-" + Math.random().toString(36).slice(2, 9);
  }

  function buildVietQrUrl(amount, orderCode, bankOverride) {
    const bank = bankOverride || window.SHOP_CONFIG?.bank || {};
    const bankId = bank.bankId || bank.bank_id;
    const accountNo = bank.accountNo || bank.bank_account_no;
    const accountName = bank.accountName || bank.bank_account_name || "";
    if (!bankId || !accountNo) return "";
    const addInfo = encodeURIComponent(`Thanh toan ${orderCode}`);
    const accName = encodeURIComponent(accountName);
    const tpl = bank.template || "compact2";
    const amt = Math.max(0, Math.round(Number(amount) || 0));
    return `https://img.vietqr.io/image/${bankId}-${accountNo}-${tpl}.png?amount=${amt}&addInfo=${addInfo}&accountName=${accName}`;
  }

  async function hashText(text) {
    const raw = String(text || "");
    if (typeof crypto !== "undefined" && crypto.subtle && window.isSecureContext) {
      const buf = new TextEncoder().encode("beef_salt_v1::" + raw);
      const digest = await crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    // Fallback gọn nhẹ khi mở trực tiếp qua file:// (không có WebCrypto)
    let h = 2166136261;
    const salted = "beef_salt_v1::" + raw;
    for (let i = 0; i < salted.length; i++) {
      h ^= salted.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "fnv_" + (h >>> 0).toString(16);
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }

  function buildMapsUrl(address) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address || "")}`;
  }

  function vibrateDevice(pattern = [250, 120, 250, 120, 350]) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(pattern);
      }
    } catch (_) {}
  }

  async function requestNotificationPermission() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }
    if (Notification.permission === "granted") return "granted";
    if (Notification.permission === "denied") return "denied";
    try {
      return await Notification.requestPermission();
    } catch (_) {
      return Notification.permission || "default";
    }
  }

  async function showSystemNotification({ title, body, url = "./admin.html", tag = "beef-new-order" }) {
    if (typeof window === "undefined" || !("Notification" in window)) return false;
    if (Notification.permission !== "granted") return false;

    const options = {
      body: body || "Mở trang quản trị để xem chi tiết đơn hàng.",
      icon: "assets/icons/admin-icon-192.png",
      badge: "assets/icons/admin-icon-192.png",
      vibrate: [250, 120, 250, 120, 350],
      requireInteraction: true,
      renotify: true,
      tag,
      data: { url },
    };

    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === "function") {
          await reg.showNotification(title, options);
          return true;
        }
      }
      const n = new Notification(title, options);
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return true;
    } catch (_) {
      return false;
    }
  }

  function playNewOrderChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [880, 1174.66, 1318.51];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.13;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.22, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.3);
      });
    } catch (_) {
      // Trình duyệt chặn tự phát âm thanh khi chưa tương tác
    }
  }

  function showToast(message, type = "success") {
    let container = document.getElementById("beef-toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "beef-toast-container";
      container.className =
        "fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col gap-2 w-[92vw] max-w-sm pointer-events-none";
      document.body.appendChild(container);
    }

    const palette =
      type === "error"
        ? "bg-red-700 text-white"
        : type === "warning"
        ? "bg-amber-600 text-white"
        : "bg-stone-900 text-white";

    const toast = document.createElement("div");
    toast.className = `${palette} px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-center animate-slide-up pointer-events-auto`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transition = "opacity 0.25s ease";
      setTimeout(() => toast.remove(), 260);
    }, 2600);
  }

  function downloadCsv(filename, rows) {
    const csvContent =
      "\uFEFF" +
      rows
        .map((row) =>
          row
            .map((cell) => {
              const s = String(cell ?? "").replace(/"/g, '""');
              return `"${s}"`;
            })
            .join(",")
        )
        .join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return {
    STATUS_META,
    escapeHtml,
    formatVND,
    formatKg,
    getTodayISO,
    getTomorrowISO,
    getOffsetDateISO,
    formatDateVN,
    formatDateShort,
    formatTimeVN,
    normalizePhone,
    isValidPhone,
    generateOrderCode,
    generateId,
    buildVietQrUrl,
    hashText,
    copyToClipboard,
    buildMapsUrl,
    vibrateDevice,
    requestNotificationPermission,
    showSystemNotification,
    playNewOrderChime,
    showToast,
    downloadCsv,
  };
})();
