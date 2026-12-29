// Made-up repositories, built the way the site is, for the checks in a real browser. The files hold what those
// checks need: a page long enough to scroll, pictures with real pixels, tables with many rows, diagrams.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { build } from '../../src/build.mjs';

/** A PNG of one colour. */
function png(width, height, rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const line = Buffer.concat([
    Buffer.from([0]),
    Buffer.concat(Array(width).fill(Buffer.from(rgb))),
  ]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(line)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const prose = Array(12)
  .fill('A paragraph that is only here to take room, so that the page is longer than the window.')
  .join('\n\n');
const SECTIONS = ['First part', 'Second part', 'Third part', 'Fourth part'];
/** The code block of the page, as the copy button has to hand it over. */
export const CODE = 'local depth = 1\nlocal name = "a < b"\n';

const rows = (n, row) => Array.from({ length: n }, (_, i) => row(i + 1)).join('\n');

const ALPHA = {
  'README.md': [
    '# Alpha',
    'A tool that does one thing and says so in a sentence long enough to be a summary.',
    '![first](docs/one.png)',
    '![second](docs/two.png)',
    '![mark](docs/icon.png)',
    `\`\`\`lua\n${CODE}\`\`\``,
    '> [!WARNING]\n> Mind the gap, and see [the guide](docs/guide.md).',
    '```mermaid\nflowchart LR\n  subgraph core\n    a[Read] -->|text| b[Render]\n  end\n  b --> c[Write]\n```',
    '```mermaid\nsequenceDiagram\n  Alice->>Bob: Ask\n  Bob-->>Alice: Answer\n```',
    `| Name | Meaning |\n| --- | --- |\n${rows(16, (i) => `| row ${i} | value ${i % 2 ? 'odd' : 'even'} |`)}`,
    `| A | B | C | D | E | F | G | H |\n| ${Array(8).fill('---').join(' | ')} |\n| ${Array(8).fill('a_very_long_word_without_a_break').join(' | ')} |`,
    ...SECTIONS.map((title) => `## ${title}\n\n${prose}`),
  ].join('\n\n'),
  'docs/guide.md':
    '# Guide\n\nThe walrus is named here and nowhere else.\n\nBack to [the start](../README.md).\n',
  'docs/one.png': png(640, 360, [20, 120, 90]),
  'docs/two.png': png(600, 400, [120, 40, 90]),
  'docs/icon.png': png(64, 64, [200, 160, 20]),
  'docs/BINDINGS.md': `# Bindings\n\n## Keymaps\n\n| lhs | mode | action | desc |\n| --- | --- | --- | --- |\n| \`<leader>a\` | n | open | Open the thing |\n| \`<leader>b\` | n | close | Close the thing |\n| \`<leader>c\` | v | copy | Copy the lines |\n`,
  'docs/GLOSSARY.md':
    '# Glossary\n\n## Terms\n\n| Term | Meaning here |\n| --- | --- |\n| Buffer | The text Neovim holds in memory. |\n',
};

const BETA = {
  'README.md':
    '# Beta\n\nAnother tool; its readme talks about the walrus as well. See [alpha](https://github.com/me/alpha).\n',
};

// an app in four variants; the web one has no icon
const variant = (name, rgb) => {
  const slug = name.replace('.', '-');
  const icon = `assets/icons/${slug}/png/${slug}-128.png`;
  return {
    'README.md': `![${slug}](${icon})\n\n# ${name}\n\nOne of four programs that share a name and a job.\n`,
    [icon]: png(128, 128, rgb),
  };
};
const GAMMA = {
  'gamma-mobile': variant('gamma-mobile', [90, 60, 160]),
  'gamma.nvim': variant('gamma.nvim', [30, 90, 160]),
  'gamma-desktop': variant('gamma-desktop', [160, 60, 60]),
  'gamma-web': {
    'README.md': '# gamma-web\n\nOne of four programs that share a name and a job.\n',
  },
};

function repo(dir, files) {
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
  execFileSync('git', ['-C', dir, 'init', '-q']);
  execFileSync('git', ['-C', dir, 'add', '-A']);
}

/** Builds the site of these repositories below `work` and returns its folder. */
export async function buildFixture(work) {
  repo(join(work, 'repos/alpha'), ALPHA);
  repo(join(work, 'repos/beta'), BETA);
  for (const [name, files] of Object.entries(GAMMA)) repo(join(work, 'repos', name), files);
  const dist = join(work, 'dist');
  await build({
    reposDir: join(work, 'repos'),
    dist,
    allow: {
      owner: 'me',
      groups: ['Tools', 'Libraries'],
      repos: [
        { name: 'alpha', group: 'Tools' },
        { name: 'beta', group: 'Libraries' },
        ...Object.keys(GAMMA).map((name) => ({ name, group: 'Tools' })),
      ],
    },
    deny: ['hush.nvim'],
    baseline: [],
    built: '2026-01-02',
    log: () => {},
  });
  return dist;
}
