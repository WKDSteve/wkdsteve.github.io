#!/usr/bin/env node
// `pnpm lhci`: Lighthouse CI over the built dist/ (budgets in lighthouserc.cjs). Chrome: $CHROME_PATH, else the
// first one this machine has.
//
//   pnpm build && pnpm lhci
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
if (!existsSync(`${root}dist/index.html`)) {
  console.error('no dist/index.html: run pnpm build first');
  process.exit(1);
}
const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((path) => path && existsSync(path));
if (!chrome) {
  console.error('no Chrome on this machine: set CHROME_PATH');
  process.exit(1);
}
rmSync(`${root}.lighthouseci`, { recursive: true, force: true });
const bin = `${root}node_modules/.bin/lhci${process.platform === 'win32' ? '.cmd' : ''}`;
const run = spawnSync(bin, ['autorun', `--config=${root}lighthouserc.cjs`], {
  stdio: 'inherit',
  cwd: root,
  shell: process.platform === 'win32',
  env: { ...process.env, CHROME_PATH: chrome },
});
process.exit(run.status ?? 1);
