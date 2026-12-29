// Lighthouse CI over the built site (`pnpm lhci`, after `pnpm build`): the Core Web Vitals as budgets. The result
// goes to a folder (.lighthouseci/), no service and no token.
//
// One page of each kind: the start page, the three gathered pages, a README, a README with the fan of the
// variants of its app, a page with code and diagrams, and the heaviest page of the site. In CI all of them must be in dist/; on a machine without all clones only the
// pages the build has are measured.
const { existsSync } = require('node:fs');
const { join } = require('node:path');

const PAGES = [
  '',
  'keys/',
  'glossary/',
  'workflows/',
  'r/lib.nvim/',
  'r/tasks-desktop/',
  'r/filetree.nvim/docs/api/',
  'r/tasks.nvim/CHANGELOG/',
];
const root = process.env.LHCI_SITE ?? join(__dirname, 'dist');
const missing = PAGES.filter((page) => !existsSync(join(root, page, 'index.html')));
if (missing.length > 0 && process.env.CI) {
  throw new Error(`lighthouserc: not in the build: ${missing.join(', ')}`);
}

module.exports = {
  ci: {
    collect: {
      staticDistDir: root,
      url: PAGES.filter((page) => !missing.includes(page)).map(
        (page) => `http://localhost/${page}`,
      ),
      numberOfRuns: 3,
      settings: {
        onlyCategories: ['performance', 'accessibility'],
        // a hosted runner forbids the sandbox of Chrome
        chromeFlags: '--no-sandbox --headless=new --disable-dev-shm-usage',
      },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': [
          'error',
          { maxNumericValue: 2500, aggregationMethod: 'median' },
        ],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
        'total-blocking-time': ['warn', { maxNumericValue: 300, aggregationMethod: 'median' }],
        'categories:accessibility': ['error', { minScore: 0.95, aggregationMethod: 'median' }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci' },
  },
};
