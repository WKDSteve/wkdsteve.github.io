// What the tests over the built HTML cannot see: widths, focus, keys, scrolling, the search, computed colours.
//
//   pnpm test:browser
//
// Drives the Chrome of this machine (or $CHROME) headless over a build of made-up repositories (fixture.mjs).
// Without a Chrome every check is skipped, unless DOCS_BROWSER_REQUIRED is set (the workflow): then that is a failure.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { chromePath, launch, serve } from './chrome.mjs';
import { buildFixture, CODE } from './fixture.mjs';

const skip = chromePath() ? false : 'no Chrome on this machine';

let work;
let server;
/** @type {Awaited<ReturnType<typeof launch>>} */
let p;

const $ = (selector) => `document.querySelector(${JSON.stringify(selector)})`;
/** Evaluates to a plain value; objects travel as JSON. */
const read = async (expression) => JSON.parse(await p.eval(`JSON.stringify(${expression})`));
const mode = () => p.eval(`getComputedStyle(${$('.shell')}).getPropertyValue('--mode').trim()`);
/** Opens a page of the fixture and waits until the shell script has run. */
const visit = async (path) => {
  await p.goto(`${server.url}${path}`);
  await p.until(`!${$('#ui--rail-fold')}.hidden`, 'the shell script');
};
const tab = () => p.key('Tab', { vk: 9 });

// Where these checks gate a deploy, a skip must not pass for a green run.
test('the browser checks can run here', { skip: !process.env.DOCS_BROWSER_REQUIRED }, () => {
  assert.equal(skip, false);
});

describe('the site in a browser', { skip }, () => {
  before(async () => {
    work = mkdtempSync(join(tmpdir(), 'docs-browser-'));
    server = await serve(await buildFixture(work));
    p = await launch();
    await p.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        // every width the rail is drawn with, frame by frame from the first one
        window.__rail = [];
        const watch = () => {
          const width = document.querySelector('.rail')?.getBoundingClientRect().width;
          if (width && window.__rail.at(-1) !== width) window.__rail.push(width);
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
        // a stand-in: the clipboard of the machine belongs to whoever sits at it
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: async (text) => { window.__copied = text; } },
        });`,
    });
  });

  // each check starts as a first visit
  beforeEach(async () => {
    await p.viewport(1280, 900);
    await p.goto(`${server.url}/about/`);
    await p.eval('localStorage.clear()');
    p.logs.length = 0;
  });

  after(async () => {
    await p?.close();
    await server?.close();
    if (work) rmSync(work, { recursive: true, force: true });
  });

  for (const [width, name] of [
    [1280, 'wide'],
    [900, 'medium'],
    [375, 'compact'],
  ])
    test(`${width} px are the ${name} layout, and no page is wider than the window`, async () => {
      await p.viewport(width, 900);
      for (const path of ['/', '/r/alpha/', '/keys/', '/glossary/', '/map/']) {
        await visit(path);
        assert.equal(await mode(), name, path);
        const page = await read(
          '{ wide: document.documentElement.scrollWidth, window: innerWidth }',
        );
        assert.ok(page.wide <= page.window, `${path}: ${page.wide} px in ${page.window} px`);
      }
      assert.deepEqual(p.logs, [], 'nothing on the console, no blocked resource');
    });

  test('the way to the workshop: a banner on the start page, a link in the header of every page', async () => {
    const url = 'https://wkdsteve.github.io/wkd/';
    for (const width of [1280, 375]) {
      await p.viewport(width, 900);
      for (const [path, banners] of [
        ['/', 1],
        ['/r/alpha/', 0],
      ]) {
        await visit(path);
        const seen = await read(`{
          banner: [...document.querySelectorAll('main a.wkd')].map((a) => a.href),
          header: [...document.querySelectorAll('.bar a.to-wkd')].map((a) => a.href),
          size: ${$('.bar a.to-wkd')}.getBoundingClientRect().toJSON(),
        }`);
        assert.deepEqual(seen.banner, Array(banners).fill(url), `${path} at ${width}`);
        assert.deepEqual(seen.header, [url], `${path} at ${width}`);
        assert.ok(seen.size.width >= 24 && seen.size.height >= 24, 'a target of 24 px');
      }
    }
  });

  for (const panel of ['side', 'insp'])
    test(`the drawer of the ${panel} panel holds the focus and gives it back`, async () => {
      await p.viewport(375, 800);
      await visit('/r/alpha/');
      const open = `${$(`#ui--${panel}`)}.matches(':popover-open')`;
      const blocked = `[...${$('.shell')}.children].filter((e) => e.id !== 'ui--${panel}').every((e) => e.inert)`;
      assert.equal(await p.eval(open), false);

      await p.click(`#ui--${panel}-open`);
      await p.until(open, 'the open drawer');
      assert.equal(await p.eval(blocked), true, 'the rest is inert');
      const role = `${$(`#ui--${panel}`)}.getAttribute('role')`;
      assert.equal(await p.eval(role), 'dialog');
      await tab();
      const inside = `${$(`#ui--${panel}`)}.contains(document.activeElement)`;
      assert.equal(await p.eval(inside), true, 'the focus is in the drawer');

      await p.escape();
      assert.equal(await p.eval(open), false, 'Escape closes it');
      const inert = `[...${$('.shell')}.children].some((e) => e.inert)`;
      assert.equal(await p.eval(inert), false, 'the page is reachable again');
      assert.equal(await p.eval('document.activeElement.id'), `ui--${panel}-open`);

      await p.key('Enter', { vk: 13, text: '\r' });
      await p.until(open, 'the drawer opened with the keyboard');
      await p.click(`#ui--${panel} [data-close]`);
      assert.equal(await p.eval(open), false, 'its button closes it');
    });

  test('the folded rail stays folded, from the first frame of the next page on', async () => {
    await visit('/r/alpha/');
    const width = `${$('.rail')}.getBoundingClientRect().width`;
    const whole = await p.eval(width);
    await p.click('#ui--rail-fold');
    const folded = await p.eval(width);
    assert.ok(folded < whole, `${folded} px instead of ${whole} px`);
    assert.equal(await p.eval(`${$('#ui--rail-fold')}.getAttribute('aria-pressed')`), 'true');

    await visit('/r/alpha/');
    assert.deepEqual(await read('window.__rail'), [folded], 'the widths the rail was drawn with');
    assert.equal(await p.eval(`${$('#ui--rail-fold')}.getAttribute('aria-pressed')`), 'true');

    await p.click('#ui--rail-fold');
    await visit('/r/alpha/');
    assert.deepEqual(await read('window.__rail'), [whole]);
  });

  test('the outline marks the section that is being read', async () => {
    await visit('/r/alpha/');
    const marked = `[...document.querySelectorAll('.toc a[aria-current]')].map((a) => a.textContent)`;
    for (const [id, title] of [
      ['third-part', 'Third part'],
      ['second-part', 'Second part'],
    ]) {
      await p.eval(
        `document.getElementById('${id}').scrollIntoView({ block: 'start', behavior: 'instant' })`,
      );
      await p.until(`${marked}.join() === '${title}'`, `${title} marked alone`);
    }
  });

  test('a picture opens in the viewer, the arrow keys go on, Escape closes it', async () => {
    await visit('/r/alpha/');
    await p.until(`!!${$('.shot')}`, 'the pictures as links');
    await p.click('.shot');
    await p.until(`${$('.viewer')}?.open`, 'the viewer');
    const at = `${$('.viewer-caption')}.textContent`;
    const file = `${$('.viewer-stage img')}.src.split('/').at(-1)`;
    assert.equal(await p.eval(at), '1 of 3 · first');
    const steps = [
      ['ArrowRight', 39, '2 of 3 · second', 'two.png'],
      ['ArrowRight', 39, '3 of 3 · mark', 'icon.png'],
      ['ArrowRight', 39, '1 of 3 · first', 'one.png'],
      ['ArrowLeft', 37, '3 of 3 · mark', 'icon.png'],
    ];
    for (const [key, vk, text, name] of steps) {
      await p.key(key, { vk });
      assert.equal(await p.eval(at), text);
      assert.equal(await p.eval(file), name);
    }
    await p.escape();
    assert.equal(await p.eval(`${$('.viewer')}.open`), false);
  });

  test('a picture of up to 256 px has no frame, a larger one has', async () => {
    await visit('/r/alpha/');
    await p.until(`!!${$('.shot')}`, 'the pictures as links');
    const frames = await read(
      `Object.fromEntries([...document.querySelectorAll('.shot img')].map((i) => [i.alt, getComputedStyle(i).borderTopWidth + ' ' + getComputedStyle(i).borderTopLeftRadius]))`,
    );
    assert.equal(frames.mark, '0px 0px');
    assert.equal(frames.first, '1px 6px');
  });

  // the links of the variants beside an icon: seen or not, and whether the mouse meets each in its middle
  const variants = (fan) =>
    read(`[...document.querySelectorAll('${fan} li a')].map((a) => {
      const { x, y, width, height } = a.firstElementChild.getBoundingClientRect();
      return {
        name: a.getAttribute('aria-label'),
        seen: getComputedStyle(a.closest('li')).opacity === '1',
        hit: document.elementFromPoint(x + width / 2, y + height / 2)?.closest('li a') === a,
        inside: x >= 0 && x + width <= innerWidth,
      };
    })`);
  const point = (x, y) => p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  /** Moves the mouse onto the element (or away without one) and waits for the end of the motion. */
  const pointAt = async (selector) => {
    if (selector) {
      const at = await read(`(() => {
        const e = ${$(selector)};
        e.scrollIntoView({ block: 'center', behavior: 'instant' });
        const { x, y, width, height } = e.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      })()`);
      await point(at.x, at.y);
    } else await point(3, 3);
    await p.sleep(50);
    await p.until(
      `document.getAnimations().every((a) => a.playState === 'finished')`,
      'the end of the motion',
    );
  };
  const every = (list, key, value) =>
    assert.ok(list.length === 3 && list.every((v) => v[key] === value), JSON.stringify(list));

  test('the variants of an app come out for the pointer and for the focus, and nothing else moves', async () => {
    await pointAt();
    await visit('/r/gamma.nvim/');
    const place = `${$('main h1')}.getBoundingClientRect().y`;
    const before = await p.eval(place);
    let list = await variants('.family');
    assert.deepEqual(
      list.map((v) => v.name),
      ['gamma-desktop', 'gamma-mobile', 'gamma-web'],
    );
    every(list, 'seen', false);
    every(list, 'hit', false);

    await pointAt('.family-own');
    list = await variants('.family');
    every(list, 'seen', true);
    every(list, 'hit', true);
    // on the way to an icon they stay
    await pointAt('.family li:nth-child(3) a');
    every(await variants('.family'), 'hit', true);
    assert.equal(await p.eval(place), before);

    await pointAt();
    every(await variants('.family'), 'seen', false);
    await p.eval(`${$('.family li a')}.focus()`);
    await pointAt();
    every(await variants('.family'), 'seen', true);
    await p.key('Enter', { vk: 13, text: '\r' });
    await p.until(`location.pathname === '/r/gamma-desktop/'`, 'the page of the variant');
  });

  test('the tile of an app holds its variants back until the pointer is on it; a click on one leads to it, not to the tile', async () => {
    await pointAt();
    await visit('/');
    const tile = '.cards > li:has(> .card-head > a[href="/r/gamma.nvim/"])';
    // held back, not hidden: each is there to be clicked before the pointer is on the tile
    every(await variants(tile), 'seen', false);
    every(await variants(tile), 'hit', true);
    await pointAt(`${tile} > .card-head > a`);
    every(await variants(tile), 'seen', true);
    every(await variants(tile), 'hit', true);
    await p.click(`${tile} .family li:nth-child(2) a`);
    await p.until(`location.pathname === '/r/gamma-mobile/'`, 'the page of the variant');
  });

  test('without motion the variants stand there at once, and on a phone they are always open', async () => {
    const prefers = (value) =>
      p.send('Emulation.setEmulatedMedia', {
        features: value ? [{ name: 'prefers-reduced-motion', value }] : [],
      });
    const time = `getComputedStyle(${$('.family li')}).transitionDuration`;
    await visit('/r/gamma-web/');
    assert.equal(await p.eval(`${$('.family-own .family-tile')}.textContent`), 'G');
    assert.notEqual(await p.eval(time), '0s');
    await prefers('reduce');
    assert.equal(await p.eval(time), '0s');
    await prefers('');

    const touch = (enabled) => p.send('Emulation.setTouchEmulationEnabled', { enabled });
    await touch(true);
    await p.viewport(375, 800, true);
    await visit('/r/gamma-web/');
    const list = await variants('.family');
    await touch(false);
    for (const key of ['seen', 'hit', 'inside']) every(list, key, true);
  });

  test('the search opens with a slash, finds a page, narrows by area and kind, and Enter leads there', async () => {
    await visit('/about/');
    await p.key('/', { code: 'Slash', vk: 191, text: '/' });
    await p.until(`${$('#ui--search')}.open`, 'the search');
    assert.equal(await p.eval('document.activeElement.id'), 'ui--q');
    await p.type('walrus');
    assert.equal(await p.eval(`${$('#ui--q')}.value`), 'walrus', 'the slash itself is not typed');
    const found = `[...document.querySelectorAll('#ui--results a')].map((a) => new URL(a.href).pathname).sort()`;
    const results = async (count) => {
      const text = `${count} ${count === 1 ? 'result' : 'results'}`;
      await p.until(`${$('#ui--status')}.textContent === '${text}'`, text, 15000);
      return read(found);
    };
    assert.deepEqual(await results(2), ['/r/alpha/docs/guide/', '/r/beta/']);

    const pick = (id, value) =>
      p.eval(
        `(() => { const s = ${$(id)}; s.value = '${value}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
      );
    await pick('#ui--area', 'Libraries');
    assert.deepEqual(await results(1), ['/r/beta/']);
    await pick('#ui--area', '');
    assert.equal((await results(2)).length, 2);
    await pick('#ui--kind', 'docs');
    assert.deepEqual(await results(1), ['/r/alpha/docs/guide/']);

    // field, area, kind, first result
    for (let i = 0; i < 3; i++) await tab();
    await p.key('Enter', { vk: 13, text: '\r' });
    await p.until(`location.pathname === '/r/alpha/docs/guide/'`, 'the page of the result');
  });

  test('the filter of a table hides the other rows and says how many are left', async () => {
    const filter = async (field, table, word) => {
      await p.eval(`${$(field)}.focus()`);
      await p.type(word);
      return read(`{
        shown: [...${$(table)}.tBodies[0].rows].filter((r) => r.getClientRects().length).length,
        says: ${$(field)}.closest('.filter').querySelector('[role=status]').textContent,
      }`);
    };
    await visit('/keys/');
    await p.until(`!${$('.filter')}.hidden`, 'the field of the gathered table');
    const keys = `#${await p.eval(`${$('input[data-filter]')}.dataset.filter`)}`;
    assert.deepEqual(await filter('input[data-filter]', keys, 'thing'), {
      shown: 2,
      says: '2 of 3',
    });

    await visit('/r/alpha/');
    await p.until(`!!${$('.doc .filter input')}`, 'the field of the long table');
    assert.deepEqual(await filter('.doc .filter input', '.doc .filter + .scroll > table', 'even'), {
      shown: 8,
      says: '8 of 16',
    });
  });

  test('the button of a code block copies the code as it was written', async () => {
    await visit('/r/alpha/');
    await p.until(`!!${$('.code .copy')}`, 'the button');
    await p.click('.code .copy');
    await p.until(`${$('.code .copy')}.textContent === 'Copied'`, 'the word on the button');
    assert.equal((await p.eval('window.__copied')).trimEnd(), CODE.trimEnd());
  });

  for (const scheme of ['light', 'dark'])
    test(`text and diagrams stand out from their ground in the ${scheme} theme`, async () => {
      await visit('/r/alpha/');
      for (let i = 0; i < 3; i++) {
        if ((await p.eval(`${$('#ui--theme')}.textContent.trim()`)) === `Theme: ${scheme}`) break;
        await p.click('#ui--theme');
      }
      // the switch is kept for the next page
      for (const path of ['/r/alpha/', '/r/gamma-desktop/', '/keys/', '/']) {
        await visit(path);
        assert.equal(await p.eval(`${$('meta[name="color-scheme"]')}.content`), scheme);
        const seen = await read(`(${contrasts})()`);
        assert.equal(seen.dark, scheme === 'dark', `the ground of ${path}`);
        assert.ok(seen.texts > 15, `${seen.texts} texts on ${path}`);
        if (path === '/r/alpha/') assert.ok(seen.drawn >= 6, `${seen.drawn} texts in diagrams`);
        assert.deepEqual(seen.faint, [], path);
      }
    });
});

/**
 * Runs in the page: every visible text whose contrast with what lies under it is below WCAG AA (4.5, large text 3).
 * In a diagram the ground is the last filled shape drawn before the text that holds its middle.
 */
function contrasts() {
  const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  // whatever notation the browser computes (rgb, oklab, color-mix): one pixel of it
  const rgba = (color) => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return { rgb: [r, g, b], a: a / 255 };
  };
  const over = (top, under) => top.rgb.map((c, i) => c * top.a + under[i] * (1 - top.a));
  const light = (rgb) => {
    const [r, g, b] = rgb.map((c) =>
      c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const ground = (element) => {
    if (!element) return rgba('Canvas').rgb;
    const own = rgba(getComputedStyle(element).backgroundColor);
    return own.a === 1 ? own.rgb : over(own, ground(element.parentElement));
  };
  const faint = [];
  let texts = 0;
  let drawn = 0;
  const check = (text, color, under, style) => {
    const size = Number.parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const got = ratio(over(rgba(color), under), under);
    if (got < (large ? 3 : 4.5)) faint.push(`${text.trim().slice(0, 40)}: ${got.toFixed(2)}`);
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const element = node.parentElement;
    // `.anchor`: the mark behind a heading is quiet by design until it is pointed at or focused
    if (!node.data.trim() || element.closest('svg, script, style, .anchor')) continue;
    if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    texts++;
    const style = getComputedStyle(element);
    check(node.data, style.color, ground(element), style);
  }
  for (const text of document.querySelectorAll('main svg text')) {
    const svg = text.ownerSVGElement;
    const box = text.getBoundingClientRect();
    if (!box.width) continue;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    let under = ground(svg.parentElement);
    for (const shape of svg.querySelectorAll('rect, polygon, circle, ellipse, path, polyline')) {
      if (!(shape.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
      if (shape.closest('defs, marker')) continue;
      const style = getComputedStyle(shape);
      if (style.fill === 'none') continue;
      const at = shape.getBoundingClientRect();
      if (x < at.left || x > at.right || y < at.top || y > at.bottom) continue;
      const fill = rgba(style.fill);
      fill.a *= Number(style.fillOpacity) * Number(style.opacity);
      under = over(fill, under);
    }
    drawn++;
    const style = getComputedStyle(text);
    check(text.textContent, style.fill, under, style);
  }
  return { dark: light(ground(document.body)) < 0.2, texts, drawn, faint };
}
