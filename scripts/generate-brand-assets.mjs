/**
 * Reproducible brand + favicon assets for docstream.live.
 *
 * The homepage brand mark is the official artwork supplied by the owner
 * (a white "list + play" mark on black, 189x100, white glyph at 148,32..167,47).
 * It is re-drawn at vector precision so it stays crisp at 512px and in the
 * 1200x630 social card; the proportions are taken from the supplied pixels.
 *
 * The favicon set is generated from the existing browser-tab icon
 * (images/logo/docstream-mark.svg) so Google shows the same mark as the tab.
 *
 * Run: node scripts/generate-brand-assets.mjs
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = (...parts) => path.join(root, ...parts);
mkdirSync(out('images/brand'), { recursive: true });
mkdirSync(out('images/og'), { recursive: true });


/* ------------------------------------------------ official brand mark ---- */
/* Geometry measured from the supplied 189x100 artwork. viewBox 200x160. */
const MARK = `
  <g fill="#FFFFFF">
    <rect x="0" y="0" width="200" height="30" rx="15"/>
    <rect x="0" y="60" width="90" height="30" rx="15"/>
    <rect x="0" y="126" width="106" height="30" rx="15"/>
    <path d="M128 55 L196 105 L128 155 Z"/>
  </g>`;

const brandSquareSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="#07080B"/>
  <g transform="translate(272 392) scale(2.4)">${MARK}</g>
</svg>`;

const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0C10"/><stop offset="1" stop-color="#050608"/>
    </linearGradient>
    <linearGradient id="glow" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.10"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <circle cx="1180" cy="40" r="340" fill="url(#glow)"/>
  <g transform="translate(72 96) scale(1.55)">${MARK}</g>
  <text x="432" y="232" font-family="Space Grotesk, Noto Sans Georgian, DejaVu Sans, sans-serif" font-size="108" font-weight="700" fill="#FFFFFF" letter-spacing="-2">DocStream</text>
  <text x="436" y="312" font-family="Noto Sans Georgian, DejaVu Sans, sans-serif" font-size="52" font-weight="600" fill="#C9CDD6">დოკსტრიმი</text>
  <text x="436" y="382" font-family="Noto Sans Georgian, DejaVu Sans, sans-serif" font-size="27" font-weight="400" fill="#8E94A0">ფილმები, სერიალები და ვიდეოები ქართულად</text>
  <rect x="72" y="488" width="336" height="66" rx="33" fill="none" stroke="#FFFFFF" stroke-opacity="0.28"/>
  <text x="104" y="532" font-family="Space Grotesk, DejaVu Sans, sans-serif" font-size="26" font-weight="600" fill="#FFFFFF">www.docstream.live</text>
  <text x="72" y="600" font-family="Noto Sans Georgian, DejaVu Sans, sans-serif" font-size="19" fill="#6F7480">DocStream — დოკსტრიმი · ქართული სტრიმინგ პლატფორმა</text>
</svg>`;

await sharp(Buffer.from(brandSquareSvg)).png().toFile(out('images/brand/docstream-logo-1024.png'));
await sharp(Buffer.from(brandSquareSvg)).resize(512, 512).png().toFile(out('images/brand/docstream-logo.png'));
/* The owner's homepage sharing artwork (portrait paper card) is cropped to the
 * 1200x630 sharing frame around the wordmark, so social previews show it whole.
 * If the artwork file is absent, the drawn vector card is used instead. */
const brandArt = out('images/brand/docstream-brand-art.webp');
if (existsSync(brandArt)) {
  await sharp(brandArt)
    .extract({ left: 0, top: 432, width: 1086, height: 570 })
    .resize(1200, 630, { fit: 'cover' })
    .png({ compressionLevel: 9, palette: true, quality: 90, colours: 256 })
    .toFile(out('images/og/docstream-home-1200x630.png'));
} else {
  await sharp(Buffer.from(ogSvg)).png({ compressionLevel: 9 }).toFile(out('images/og/docstream-home-1200x630.png'));
}
writeFileSync(out('images/brand/docstream-logo.svg'), brandSquareSvg);

/* ------------------------------------------------------- favicon set ---- */
const faviconSvg = readFileSync(out('images/logo/docstream-mark.svg'));
writeFileSync(out('favicon.svg'), faviconSvg);

const sizes = [16, 32, 48, 96, 180, 192, 512];
const png = {};
for (const size of sizes) {
  const buffer = await sharp(faviconSvg, { density: Math.max(72, Math.round(72 * size / 32)) })
    .resize(size, size, { fit: 'contain', background: '#09090b' })
    .png({ compressionLevel: 9 })
    .toBuffer();
  png[size] = buffer;
  if (size === 180) writeFileSync(out('apple-touch-icon.png'), buffer);
  if ([48, 96, 192, 512].includes(size)) writeFileSync(out(`favicon-${size}x${size}.png`), buffer);
}

/** ICO container with PNG payloads (valid since Windows Vista / all browsers). */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, data } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8); entry.writeUInt32LE(offset, 12);
    entries.push(entry); offset += data.length;
  }
  return Buffer.concat([header, ...entries, ...images.map(image => image.data)]);
}
writeFileSync(out('favicon.ico'), ico([16, 32, 48].map(size => ({ size, data: png[size] }))));

console.log('brand + favicon assets written');
