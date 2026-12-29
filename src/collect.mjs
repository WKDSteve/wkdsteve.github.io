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

/** The day each file was last changed, from what `git log --format=%x00%cs --name-only` prints (newest first). */
export function parseChanged(log) {
  const changed = new Map();
  for (const commit of log.split('\0').slice(1)) {
    const [day, ...paths] = commit.split('\n');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    for (const path of paths) if (path && !changed.has(path)) changed.set(path, day);
  }
  return changed;
}

/**
 * The day of the last commit of every file of a clone. A clone without its history (a shallow one, or one
 * without a commit) says nothing: there every file would carry the day of the one commit it has.
 */
export function changedFiles(dir) {
  const git = (args) =>
    execFileSync('git', ['-C', dir, '-c', 'core.quotepath=false', ...args], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  try {
    if (git(['rev-parse', '--is-shallow-repository']).trim() !== 'false') return new Map();
    return parseChanged(git(['log', '--format=%x00%cs', '--name-only']));
  } catch {
    return new Map();
  }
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
