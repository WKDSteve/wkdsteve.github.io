// Long tables get a filter, code blocks a button that copies them. Both are additions: without this file
// the table is whole and the code can be selected.

const LONG = 14;

function filterFor(table, input, status) {
  const rows = [...table.tBodies[0].rows];
  const texts = rows.map((row) => row.textContent.toLowerCase());
  const apply = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    rows.forEach((row, i) => {
      const hit = words.every((word) => texts[i].includes(word));
      row.hidden = !hit;
      if (hit) shown++;
    });
    status.textContent = words.length ? `${shown} of ${rows.length}` : `${rows.length} rows`;
  };
  input.addEventListener('input', apply);
  apply();
}

// the tables of the gathered pages bring their own field
for (const input of document.querySelectorAll('input[data-filter]')) {
  const box = input.closest('.filter');
  box.hidden = false;
  filterFor(
    document.getElementById(input.dataset.filter),
    input,
    box.querySelector('[role=status]'),
  );
}

// a long table of a repository gets one in front of it
let serial = 0;
for (const table of document.querySelectorAll('.doc .scroll > table')) {
  if (!table.tBodies[0] || table.tBodies[0].rows.length < LONG) continue;
  const id = `ui--filter-${++serial}`;
  const label = Object.assign(document.createElement('label'), {
    textContent: 'Filter this table',
  });
  label.htmlFor = id;
  const input = Object.assign(document.createElement('input'), { id, type: 'search' });
  input.autocomplete = 'off';
  input.spellcheck = false;
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const box = Object.assign(document.createElement('p'), { className: 'filter' });
  box.append(label, input, status);
  table.parentElement.before(box);
  filterFor(table, input, status);
}

if (navigator.clipboard) {
  for (const pre of document.querySelectorAll('.doc pre:not(.help)')) {
    const box = Object.assign(document.createElement('div'), { className: 'code' });
    const button = Object.assign(document.createElement('button'), {
      type: 'button',
      className: 'btn copy',
      textContent: 'Copy',
    });
    pre.replaceWith(box);
    box.append(pre, button);
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(
          pre.querySelector('code')?.textContent ?? pre.textContent,
        );
        button.textContent = 'Copied';
      } catch {
        button.textContent = 'Not copied';
      }
      setTimeout(() => {
        button.textContent = 'Copy';
      }, 1600);
    });
  }
}
