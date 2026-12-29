// Pages that gather what the repositories write in the same form everywhere: glossaries, key and command
// tables, workflows. They read the rendered pages, so every link in them is already one of the site.
import { esc } from './render.mjs';

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#34': '"', '#38': '&' };

/** The text of a piece of rendered HTML. */
export const textOf = (html) =>
  html
    .replace(/<[^>]*>/g, '')
    .replace(/&(#?\w+);/g, (all, name) => ENTITY[name] ?? all)
    .replace(/\s+/g, ' ')
    .trim();

/** Every table of a rendered page as { head: [text], rows: [[html]] }; links to the page itself made absolute. */
export function tablesOf(html, url = '') {
  const cells = (row, tag) =>
    [...row.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) =>
      m[1].replaceAll('href="#', `href="${url}#`).trim(),
    );
  return [...html.matchAll(/<table>([\s\S]*?)<\/table>/g)].map(([, table]) => {
    const [, head = '', body = table] = /<thead>([\s\S]*?)<\/thead>([\s\S]*)/.exec(table) ?? [];
    return {
      head: cells(head, 'th').map(textOf),
      rows: [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
        .map((m) => cells(m[1], 'td'))
        .filter((row) => row.length),
    };
  });
}

const base = (page) => page.path.split('/').pop().replace(/\.md$/i, '').toLowerCase();
const chip = (page) => `<a class="chip" href="${page.url}">${esc(page.repo.name)}</a>`;
const column = (head, pattern) => head.findIndex((h) => pattern.test(h));

const filter = (id, label) =>
  `<p class="filter" hidden><label for="${id}-q">${label}</label><input id="${id}-q" type="search" data-filter="${id}" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"><span role="status"></span></p>`;

const table = (id, label, head, rows) =>
  `${filter(id, `Filter ${label}`)}<div class="scroll" role="region" aria-label="${esc(label)}" tabindex="0"><table id="${id}" class="grid"><thead><tr>${head
    .map((h) => `<th scope="col">${h}</th>`)
    .join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;

/** Terms of every glossary, one entry per term; the same meaning in several repositories is written once. */
export function glossary(pages) {
  const terms = new Map();
  for (const page of pages) {
    if (base(page) !== 'glossary') continue;
    for (const { head, rows } of tablesOf(page.html, page.url)) {
      if (!/^term$/i.test(head[0] ?? '')) continue;
      for (const [term = '', meaning = '', more = ''] of rows) {
        const name = textOf(term);
        if (!name || !textOf(meaning)) continue;
        const key = name.toLowerCase();
        if (!terms.has(key)) terms.set(key, { name, term, meanings: new Map() });
        const entry = terms.get(key);
        const said = textOf(meaning).toLowerCase();
        if (!entry.meanings.has(said)) entry.meanings.set(said, { meaning, more, pages: [] });
        entry.meanings.get(said).pages.push(page);
      }
    }
  }
  const sorted = [...terms.values()].sort((a, b) =>
    a.name
      .replace(/^[^a-z0-9]+/i, '')
      .localeCompare(b.name.replace(/^[^a-z0-9]+/i, ''), 'en', { sensitivity: 'base' }),
  );
  const letters = new Map();
  for (const entry of sorted) {
    const first = entry.name.replace(/^[^a-z0-9]+/i, '')[0]?.toUpperCase() ?? '#';
    const letter = /[A-Z]/.test(first) ? first : '#';
    if (!letters.has(letter)) letters.set(letter, []);
    letters.get(letter).push(entry);
  }
  const keys = [...letters.keys()].sort();
  const body = keys
    .map(
      (k) =>
        `<h2 class="group" id="l-${k === '#' ? 'other' : k}">${k}</h2><dl class="terms">${letters
          .get(k)
          .map(
            (e) =>
              `<div><dt>${e.term}</dt>${[...e.meanings.values()]
                .map(
                  (m) =>
                    `<dd>${m.meaning}${textOf(m.more) ? ` <span class="more">${m.more}</span>` : ''} <span class="where">${m.pages.map(chip).join(' ')}</span></dd>`,
                )
                .join('')}</div>`,
          )
          .join('')}</dl>`,
    )
    .join('');
  return {
    count: sorted.length,
    tabs: keys.map((k) => ({
      href: `#l-${k === '#' ? 'other' : k}`,
      label: k,
      count: letters.get(k).length,
    })),
    body,
  };
}

/**
 * The tables every repository writes alike, one kind a page. `files`: the names of the pages that hold them,
 * `first`: what the first column is called, `needs`: a column the table must have besides, `extras`: columns that
 * keep their own place; what is left of a row is joined into "Does".
 */
export const REFERENCE = [
  {
    id: 'keys',
    url: '/keys/',
    label: 'Keys',
    one: 'key',
    files: /^(bindings|keymaps|keys)$/,
    first: /^(lhs|keys?|keymap|mapping|default key)$/i,
    extras: [['Mode', /^modes?$/i]],
  },
  {
    id: 'commands',
    url: '/keys/commands/',
    label: 'Commands',
    one: 'command',
    files: /^(bindings|commands)$/,
    first: /^(sub)?command$/i,
    extras: [['Arguments', /^arg(s|uments?)?$/i]],
  },
  {
    id: 'options',
    url: '/keys/options/',
    label: 'Options',
    one: 'option',
    files: /^(config(uration)?|options|settings)$/,
    first: /^(key|option|field|setting|name)$/i,
    needs: /^default/i,
    extras: [
      ['Type', /^type$/i],
      ['Default', /^default/i],
    ],
  },
  {
    id: 'health',
    url: '/keys/health/',
    label: 'Health',
    one: 'health line',
    files: /^health$/,
    first: /^(line|report|check)$/i,
    extras: [],
  },
];

/** The rows of every kind of REFERENCE as { id: { count, body } }. */
export function reference(pages) {
  const out = {};
  for (const kind of REFERENCE) {
    const rows = [];
    const seen = new Set();
    for (const page of pages) {
      if (!kind.files.test(base(page))) continue;
      for (const { head, rows: found } of tablesOf(page.html, page.url)) {
        if (!kind.first.test(head[0] ?? '')) continue;
        if (kind.needs && column(head, kind.needs) < 0) continue;
        const at = kind.extras.map(([, pattern]) => column(head, pattern));
        for (const row of found) {
          const name = textOf(row[0] ?? '');
          const id = `${page.repo.name} ${name.toLowerCase()}`;
          if (!name || seen.has(id)) continue;
          seen.add(id);
          const rest = row
            .filter((cell, i) => i > 0 && !at.includes(i) && textOf(cell))
            .join(' <span class="sep">·</span> ');
          rows.push(
            `<tr><td class="key">${row[0]}</td>${at.map((i) => `<td>${i < 0 ? '' : (row[i] ?? '')}</td>`).join('')}<td>${rest}</td><td>${chip(page)}</td></tr>`,
          );
        }
      }
    }
    out[kind.id] = {
      count: rows.length,
      body: table(
        kind.id,
        kind.label.toLowerCase(),
        [kind.label.replace(/s$/, ''), ...kind.extras.map(([name]) => name), 'Does', 'Repository'],
        rows,
      ),
    };
  }
  return out;
}

const WORKFLOW = /^(workflows?|usage|use-?cases?|scenarios|recipes|examples)$/;

export const isWorkflow = (page) => !page.help && WORKFLOW.test(base(page));

/** One tile per workflow page: what it is about and its sections as the steps of a path. */
export function workflows(pages, groups) {
  const list = pages.filter(isWorkflow);
  const lead = (page) => {
    const text = [...page.html.matchAll(/<p>([\s\S]*?)<\/p>/g)]
      .map((m) => textOf(m[1]))
      .find((t) => t.length > 40);
    if (!text) return '';
    return esc(text.length > 220 ? `${text.slice(0, 217).replace(/\s+\S*$/, '')}…` : text);
  };
  const tile = (page) => {
    const steps = page.headings.filter((h) => h.level === 2);
    const shown = steps.slice(0, 7);
    return `<li><h3><a href="${page.url}">${esc(page.repo.name)}</a></h3><p>${lead(page)}</p>${
      shown.length
        ? `<ol class="path">${shown.map((h) => `<li><a href="${page.url}#${esc(h.id)}">${esc(h.text)}</a></li>`).join('')}${steps.length > shown.length ? `<li class="rest"><a href="${page.url}">${steps.length - shown.length} more</a></li>` : ''}</ol>`
        : ''
    }</li>`;
  };
  const used = groups.filter((g) => list.some((p) => p.repo.group === g));
  return {
    count: list.length,
    tabs: used.map((g, i) => ({
      href: `#g-${i}`,
      label: g,
      count: list.filter((p) => p.repo.group === g).length,
    })),
    body: used
      .map(
        (g, i) =>
          `<h2 class="group" id="g-${i}">${esc(g)}</h2><ul class="flows">${list
            .filter((p) => p.repo.group === g)
            .map(tile)
            .join('')}</ul>`,
      )
      .join(''),
  };
}
