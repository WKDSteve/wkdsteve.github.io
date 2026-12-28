import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { liveSearch } from '../src/assets/search.js';

const answer = (term, n = 1) => ({
  results: Array.from({ length: n }, () => ({ data: async () => ({ url: `/${term}/` }) })),
});

// Like Pagefind 1.6: the first call starts the worker and reaches it after the calls that follow.
function fakePagefind() {
  let calls = 0;
  let newest = 0;
  const arrive = () => sleep(calls++ === 0 ? 30 : 5);
  return {
    async search(term) {
      await arrive();
      return answer(term, 2);
    },
    async debouncedSearch(term) {
      await arrive();
      const id = ++newest;
      await sleep(40);
      return id === newest ? answer(term, 2) : null;
    },
  };
}

test('a word typed fast into the fresh dialog ends with its results', async () => {
  const states = [];
  const engine = fakePagefind();
  const search = liveSearch({
    load: async () => engine,
    show: (state) => states.push(state),
    delay: 10,
  });
  for (const value of ['d', 'dr', 'dri', 'drif', 'drift']) search.input(value);
  await sleep(200);
  assert.deepEqual(states.at(-1), {
    status: '2 results',
    entries: [{ url: '/drift/' }, { url: '/drift/' }],
  });
});

test('a slow answer to an older term does not replace the newer one', async () => {
  const states = [];
  const search = liveSearch({
    load: async () => ({
      search: async (term) => {
        await sleep(term === 'old' ? 80 : 5);
        return answer(term);
      },
    }),
    show: (state) => states.push(state),
    delay: 1,
  });
  search.input('old');
  await sleep(20);
  search.input('new');
  await sleep(150);
  assert.deepEqual(states.at(-1), { status: '1 result', entries: [{ url: '/new/' }] });
});

test('only the chosen filters reach the engine', async () => {
  const asked = [];
  const search = liveSearch({
    load: async () => ({
      search: async (term, options) => {
        asked.push([term, options]);
        return answer(term);
      },
    }),
    show: () => {},
    delay: 1,
  });
  search.input('x', { area: '', kind: 'help' });
  await sleep(30);
  assert.deepEqual(asked, [['x', { filters: { kind: 'help' } }]]);
});

test('a failed load is reported and tried again', async () => {
  const states = [];
  let loads = 0;
  const search = liveSearch({
    load: async () => {
      if (++loads === 1) throw new Error('offline');
      return { search: async (term) => answer(term) };
    },
    show: (state) => states.push(state),
    delay: 1,
  });
  search.input('x');
  await sleep(30);
  assert.equal(states.at(-1).status, 'Search is not available.');
  search.input('x');
  await sleep(30);
  assert.equal(states.at(-1).status, '1 result');
});
