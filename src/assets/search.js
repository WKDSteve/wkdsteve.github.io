// The search behind the dialog, without the page: `load` returns the Pagefind module, `show` gets each new state.
// Pagefind's own debouncedSearch is not used: the call that starts its worker arrives there last, so on a fast
// first input it kept the first letter as the newest term and dropped the full word without a message.
export function liveSearch({ load, show, delay = 200, limit = 20 }) {
  let engine;
  let latest = 0;
  let timer;

  // one load for all callers; a failed one is forgotten, so the next input tries again
  const ready = () => {
    engine ??= load().catch((error) => {
      engine = undefined;
      throw error;
    });
    return engine;
  };

  async function run(id, term, filters) {
    try {
      const pagefind = await ready();
      if (id !== latest) return;
      const found = await pagefind.search(term, { filters });
      if (id !== latest) return;
      const entries = await Promise.all(found.results.slice(0, limit).map((r) => r.data()));
      if (id !== latest) return;
      const count = found.results.length;
      show({ status: `${count} ${count === 1 ? 'result' : 'results'}`, entries });
    } catch {
      if (id === latest) show({ status: 'Search is not available.', entries: [] });
    }
  }

  return {
    warmUp: () => ready().catch(() => {}),
    /** `filters`: Pagefind filter names with the wanted value; an empty value does not filter. */
    input(value, filters = {}) {
      const id = ++latest;
      const term = value.trim();
      clearTimeout(timer);
      if (!term) {
        show({ status: '', entries: [] });
        return;
      }
      // the old results stay until the new ones are there
      show({ status: 'Searching…' });
      const wanted = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      timer = setTimeout(run, delay, id, term, wanted);
    },
  };
}
