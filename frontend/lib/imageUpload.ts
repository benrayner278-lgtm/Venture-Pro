// Largest photo the site will store, as a base64 string. Keep in step with PHOTO_PATTERN in the backend.
const MAX_PHOTO_CHARS = 400000;
const MAX_WIDTH = 1600;

// Resizes a photo to at most 1600 pixels wide. Page photos are WebP. Shop photos stay JPEG.
export const compressPhoto = (file: File, maxChars = MAX_PHOTO_CHARS, type: 'image/jpeg' | 'image/webp' = 'image/jpeg'): Promise<string> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_WIDTH / Math.max(img.width, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('Could not process that photo'));
        return;
      }
      // JPEG has no transparency, so paint a white background first.
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);

      let quality = 0.8;
      let data = canvas.toDataURL(type, quality);
      while (data.length > maxChars && quality > 0.4) {
        quality -= 0.1;
        data = canvas.toDataURL(type, quality);
      }
      if (data.length > maxChars) {
        reject(new Error('That photo is too detailed. Try a smaller version.'));
        return;
      }
      resolve(data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that file. Use a JPEG, PNG or WebP photo.'));
    };
    img.src = url;
  });
