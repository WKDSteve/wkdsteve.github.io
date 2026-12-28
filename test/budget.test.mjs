import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkBudgets } from '../src/budget.mjs';

test('a file over its limit and a total over its limit are named, the rest is quiet', (t) => {
  const dist = mkdtempSync(join(tmpdir(), 'docs-budget-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  mkdirSync(join(dist, '_img'));
  writeFileSync(join(dist, '_img', 'a.png'), Buffer.alloc(60));
  writeFileSync(join(dist, '_img', 'b.png'), Buffer.alloc(20));
  writeFileSync(join(dist, 'c.png'), Buffer.alloc(500));
  const rule = { name: 'pictures', dir: '_img', measure: 'bytes' };
  assert.deepEqual(checkBudgets(dist, [{ ...rule, perFile: 60, total: 80 }]), []);
  assert.deepEqual(checkBudgets(dist, [{ ...rule, perFile: 50, total: 70 }]), [
    'pictures: _img/a.png is 60 bytes, the limit is 50',
    'pictures: 2 files add up to 80 bytes, the limit is 70',
  ]);
});
