const sharp = require('sharp');

const MAX_WIDTH = 1600;

// Shrinks a photo to at most 1600 pixels wide and stores it as WebP, so a page stays small.
const fitPhoto = async (buffer) => {
  let quality = 80;
  let out = await sharp(buffer, { failOn: 'none' }).rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality }).toBuffer();
  while (out.length > 220000 && quality > 50) {
    quality -= 10;
    out = await sharp(buffer, { failOn: 'none' }).rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality }).toBuffer();
  }
  return `data:image/webp;base64,${out.toString('base64')}`;
};

module.exports = { fitPhoto, MAX_WIDTH };
