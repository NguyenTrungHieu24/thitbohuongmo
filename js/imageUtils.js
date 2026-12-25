/**
 * Tự động nén ảnh thịt bò chụp từ điện thoại trước khi lưu
 * Giúp ảnh chụp 5MB - 10MB giảm xuống còn ~60KB - 120KB, tải cực nhanh trên 4G
 */
window.BeefImageUtils = (() => {
  function compressImageFile(file, maxWidth = 800, quality = 0.76) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith("image/")) {
        reject(new Error("Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP)."));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
      reader.onload = (event) => {
        const img = new Image();
        img.onerror = () => reject(new Error("Ảnh bị lỗi hoặc không được hỗ trợ."));
        img.onload = () => {
          let width = img.width;
          let height = img.height;

          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }

          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          canvas.toBlob(
            (blob) => {
              const sizeKB = blob
                ? Math.round(blob.size / 1024)
                : Math.round((dataUrl.length * 3) / 4 / 1024);
              resolve({ dataUrl, blob, sizeKB, width, height });
            },
            "image/jpeg",
            quality
          );
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  return { compressImageFile };
})();
