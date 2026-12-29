// Clones the repositories of repos.allow.json into .repos/ without any credentials: a private repository
// cannot get in, whatever the list says. Usage: node src/fetch.mjs [name ...]
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('..', import.meta.url));
const { owner, repos } = JSON.parse(readFileSync(join(root, 'repos.allow.json'), 'utf8'));
const dir = join(root, '.repos');
mkdirSync(dir, { recursive: true });

const anonymous = {
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
};

async function clone(name) {
  const target = join(dir, name);
  if (existsSync(target)) rmSync(target, { recursive: true, force: true });
  await run(
    'git',
    [
      '-c',
      'credential.helper=',
      '-c',
      'core.symlinks=false',
      '-c',
      'core.longpaths=true',
      'clone',
      '--quiet',
      // the whole history without the old file contents: the build reads from it when a page last changed
      '--filter=blob:none',
      `https://github.com/${owner}/${name}.git`,
      target,
    ],
    { env: anonymous },
  );
}

const only = process.argv.slice(2);
const queue = repos.map((r) => r.name).filter((n) => only.length === 0 || only.includes(n));
const failed = [];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      for (let attempt = 1; ; attempt++) {
        try {
          await clone(name);
          break;
        } catch (error) {
          // a timeout of the host must not leave a partial site behind, a second one stops the run
          if (attempt < 3) continue;
          failed.push(`${name}: ${String(error.stderr || error.message).trim()}`);
          break;
        }
      }
    }
  }),
);
if (failed.length) {
  console.error(`fetch: ${failed.length} failed\n${failed.join('\n')}`);
  process.exit(1);
}
console.log('fetch: done');
