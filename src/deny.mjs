// The words that must never reach the site. The list is not part of this public repository: CI takes it
// from the secret DOCS_DENY, a local build from the gitignored file deny.local. No list, no build.
import { existsSync, readFileSync } from 'node:fs';

export const HIDDEN = '(not public)';

export function loadDeny(env = process.env, file = new URL('../deny.local', import.meta.url)) {
  const text = env.DOCS_DENY || (existsSync(file) ? readFileSync(file, 'utf8') : '');
  const terms = text
    .split(/[\n,]/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (terms.length === 0)
    throw new Error('no deny list: set DOCS_DENY or write deny.local (one term per line)');
  return terms;
}

// `a.tool` also finds `a-tool`, `a_tool` and the anchor slug `atool`.
export function denyPattern(terms) {
  const parts = terms.map((term) =>
    term
      .split(/[.\-_]/)
      .map((p) => p.replace(/[*+?^${}()|[\]\\]/g, '\\$&'))
      .join('[.\\-_]?'),
  );
  return new RegExp(`(?<![a-z0-9])(?:${parts.join('|')})`, 'gi');
}

export function hasDenied(text, pattern) {
  pattern.lastIndex = 0;
  const found = pattern.test(text);
  pattern.lastIndex = 0;
  return found;
}

export const redact = (text, pattern) => text.replace(pattern, HIDDEN);
