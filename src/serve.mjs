// Local preview of dist/, on the loopback address only.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const port = Number(process.env.PORT) || 4329;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (request, response) => {
  let path;
  try {
    path = normalize(join(dist, decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  } catch {
    path = '';
  }
  const inside = path === dist || path.startsWith(dist + sep);
  if (inside && (path.endsWith(sep) || !extname(path))) path = join(path, 'index.html');
  try {
    if (!inside) throw new Error('outside');
    const body = await readFile(path);
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    const body = await readFile(join(dist, '404.html')).catch(() => 'not found');
    response.writeHead(404, { 'content-type': TYPES['.html'] });
    response.end(body);
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
