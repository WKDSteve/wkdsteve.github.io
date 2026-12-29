// Which files of a clone become pages, and which address each of them gets.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const SKIP = /(^|\/)(\.[^/]+|TESTS?|tests?|node_modules|fixtures|vendor|target|dist)\//;

/** All tracked regular files of a clone (symlinks and submodules left out). */
export function trackedFiles(dir) {
  return execFileSync('git', ['-C', dir, 'ls-files', '-s', '-z'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter((line) => line.startsWith('100'))
    .map((line) => line.slice(line.indexOf('\t') + 1));
}

export function isDoc(path) {
  if (SKIP.test(path) || /(^|\/)(CLAUDE|AGENTS)\.md$/i.test(path)) return false;
  if (/^doc\/[^/]+\.txt$/.test(path)) return true;
  // a diagram kept as a file of its own is a page of its own
  if (/^docs?\/.+\.mmd$/i.test(path)) return true;
  return (
    /\.md$/i.test(path) &&
    (/^README\.md$/i.test(path) ||
      /^docs?\//.test(path) ||
      /(^|\/)README\.md$/i.test(path) ||
      !path.includes('/'))
  );
}

/** Address of a page below the site root, with a trailing slash. */
export function pageUrl(repo, path) {
  let rest = path.replace(/\.(md|mmd)$/i, '').replace(/(^|\/)(README|index)$/i, '$1');
  if (rest.endsWith('.txt')) rest = `help/${rest.slice(4, -4)}`;
  rest = rest.replace(/\/$/, '');
  return `/r/${repo}/${rest ? `${rest}/` : ''}`;
}

export function collectRepo(root, name, pattern) {
  const dir = join(root, name);
  const files = trackedFiles(dir);
  const pages = new Map();
  const taken = new Set();
  // a README wins the address of its folder against an index.md
  for (const path of files
    .filter(isDoc)
    .sort((a, b) => /README\.md$/i.test(b) - /README\.md$/i.test(a))) {
    pattern.lastIndex = 0;
    if (pattern.test(path)) continue;
    let url = pageUrl(name, path);
    if (taken.has(url.toLowerCase())) url = `${url.slice(0, -1)}.${path.split('.').pop()}/`;
    taken.add(url.toLowerCase());
    pages.set(path, url);
  }
  pattern.lastIndex = 0;
  const dirs = new Set();
  for (const file of files) {
    const parts = file.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
  }
  return { name, dir, files: new Set(files), dirs, pages };
}
