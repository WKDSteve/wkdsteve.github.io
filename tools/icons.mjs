// Draws the icon of the site in every form a browser asks for: `node tools/icons.mjs`.
// The written files are committed; the build only copies them. No dependency: the shapes are few enough
// to rasterize here, and a PNG is a header, one deflate stream and three checksums.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const out = (path) => fileURLToPath(new URL(`../src/${path}`, import.meta.url));

// A prompt and three lines of text on the green of the site, in a box of 100 units.
const GREEN = [0x0f, 0x6e, 0x56];
const PAPER = [0xff, 0xff, 0xff];
const RADIUS = 22;
const STROKE = 4.6;
const LINES = [
  [24, 33, 39, 50],
  [39, 50, 24, 67],
  [52, 34, 77, 34],
  [52, 50, 70, 50],
  [52, 66, 77, 66],
];

const toSegment = (x, y, [ax, ay, bx, by]) => {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
};

const inBox = (x, y, radius) => {
  const qx = Math.abs(x - 50) - (50 - radius);
  const qy = Math.abs(y - 50) - (50 - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) <= radius;
};

/** `maskable`: no rounded corners and the drawing inside the safe zone, the launcher cuts the shape itself. */
function raster(size, { maskable = false, scale = maskable ? 0.72 : 1 } = {}) {
  const pixels = Buffer.alloc(size * size * 4);
  const SUB = 4;
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let box = 0;
      let ink = 0;
      for (let sy = 0; sy < SUB; sy++)
        for (let sx = 0; sx < SUB; sx++) {
          const x = ((px + (sx + 0.5) / SUB) / size) * 100;
          const y = ((py + (sy + 0.5) / SUB) / size) * 100;
          if (!maskable && !inBox(x, y, RADIUS)) continue;
          box++;
          const gx = (x - 50) / scale + 50;
          const gy = (y - 50) / scale + 50;
          if (LINES.some((line) => toSegment(gx, gy, line) <= STROKE)) ink++;
        }
      const at = (py * size + px) * 4;
      const mix = box ? ink / box : 0;
      for (let c = 0; c < 3; c++)
        pixels[at + c] = Math.round(GREEN[c] + (PAPER[c] - GREEN[c]) * mix);
      pixels[at + 3] = Math.round((box / (SUB * SUB)) * 255);
    }
  return pixels;
}

function png(size, options) {
  const pixels = raster(size, options);
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++)
    pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An .ico that holds PNG pictures, which every browser of the target reads. */
function ico(sizes) {
  const files = sizes.map((size) => png(size));
  const head = Buffer.alloc(6 + 16 * files.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(files.length, 4);
  let offset = head.length;
  files.forEach((file, i) => {
    const at = 6 + 16 * i;
    head.set([sizes[i], sizes[i], 0, 0], at);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(file.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += file.length;
  });
  return Buffer.concat([head, ...files]);
}

const hex = (c) => `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${RADIUS}" fill="${hex(GREEN)}"/><path d="${LINES.map(([a, b, c, d]) => `M${a} ${b}L${c} ${d}`).join('')}" fill="none" stroke="${hex(PAPER)}" stroke-width="${STROKE * 2}" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;

const manifest = {
  name: 'wkd docs',
  short_name: 'wkd docs',
  description: 'Documentation of the public wkd repositories, linked and searchable.',
  start_url: '/',
  scope: '/',
  display: 'minimal-ui',
  background_color: '#f4f8f6',
  theme_color: hex(GREEN),
  icons: [
    { src: '/_assets/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/_assets/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    {
      src: '/_assets/icons/icon-maskable-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
    { src: '/_assets/icons/icon.svg', sizes: 'any', type: 'image/svg+xml' },
  ],
};

mkdirSync(out('assets/icons'), { recursive: true });
mkdirSync(out('static'), { recursive: true });
writeFileSync(out('assets/icons/icon.svg'), svg);
writeFileSync(out('assets/icons/icon-192.png'), png(192));
writeFileSync(out('assets/icons/icon-512.png'), png(512));
writeFileSync(out('assets/icons/icon-maskable-512.png'), png(512, { maskable: true }));
// iOS puts the icon on its own background: no transparent corners there
writeFileSync(out('assets/icons/apple-touch-icon.png'), png(180, { maskable: true, scale: 0.88 }));
writeFileSync(out('static/favicon.ico'), ico([16, 32, 48]));
writeFileSync(out('static/site.webmanifest'), `${JSON.stringify(manifest, null, 2)}\n`);
console.log('icons: written');
