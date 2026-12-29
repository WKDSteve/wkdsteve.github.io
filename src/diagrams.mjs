// Mermaid diagrams, drawn at build time by beautiful-mermaid (no browser) to an inline SVG and to box-drawing
// text. Taken over from the site generator of the wkd repository (src/lib/diagrams.ts there), with its cleaning
// and its guards; not taken over: the cache on disk (a build draws a few dozen diagrams) and the page profile.
//
// The SVG is cleaned for the page and its CSP: no <style>, no style attribute, no outside font, no script, no
// event handler, no link out; ids prefixed so two diagrams on one page do not collide. The colours are the
// page's: the cleaned SVG keeps only var(--_…) references, which the stylesheet sets. A source that cannot be
// drawn costs its diagram, never the build: it comes from another repository.
import { renderMermaidASCII, renderMermaidSVG } from 'beautiful-mermaid';

// its own copy: the renderer of the pages imports this module
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A larger source is a generated graph nobody reads as a picture; it stays text. */
export const DIAGRAM_MAX_BYTES = 32 * 1024;

/**
 * Makes the renderer's SVG fit the page and returns it with the size of its viewBox. The renderer's own --bg and
 * --fg become --_bg and --_text: a diagram reads only the --_… variables, never a page variable of the same name.
 */
export function cleanSvg(raw, prefix) {
  let svg = raw
    .replace(/<\?xml[\s\S]*?\?>/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<style[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<script[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject\s*>/gi, '')
    .replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\s(xlink:)?href\s*=\s*("(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    // the renderer's own notes (data-from, data-style, …): nothing on the page reads them
    .replace(/\sdata-[\w-]+="[^"]*"/g, '')
    .replace(/var\(--bg(?=[,)])/g, 'var(--_bg')
    .replace(/var\(--fg(?=[,)])/g, 'var(--_text');
  svg = svg
    .replace(/\sid="([^"]+)"/g, (_m, id) => ` id="${prefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_m, id) => `url(#${prefix}-${id})`)
    .replace(/\s(xlink:)?href="#([^"]+)"/g, (_m, x, id) => ` ${x ?? ''}href="#${prefix}-${id}"`);
  // SVG allows commas between the numbers as well as blanks
  const box = /viewBox="([\d.\s,eE+-]+)"/
    .exec(svg)?.[1]
    ?.trim()
    .split(/[\s,]+/)
    .map(Number) ?? [0, 0, 0, 0];
  const width = Math.ceil(box[2] ?? 0);
  const height = Math.ceil(box[3] ?? 0);
  // the attributes stay (they keep the room before layout), rounded
  svg = svg
    .replace(/(<svg\b[^>]*?)\swidth="[^"]*"/, `$1 width="${width}"`)
    .replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, `$1 height="${height}"`)
    .trim();
  return { svg, width, height };
}

/** The box-drawing text of a diagram without trailing blanks and without a run of empty lines. */
export function tidyText(ascii) {
  return ascii
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l, i, all) => l !== '' || (i > 0 && all[i - 1] !== ''))
    .join('\n')
    .trim();
}

/**
 * What a cleaned SVG must not have, as a word for the warning, or null: the last guard before the page. It reads
 * the markup only: the text of a label is escaped by the renderer, and a label that says `onclick=` is just
 * words. The opening tag is read attribute by attribute, so a `>` inside a quoted value cannot end it early.
 */
export function unsafePart(svg) {
  const markup = svg.replace(
    /(<(?:text|tspan|title|desc)\b(?:[^>"']|"[^"]*"|'[^']*')*>)[^<]*/gi,
    '$1',
  );
  const m =
    /<(script|style|foreignobject|iframe|object|embed)\b|\s(on\w+|style)\s*=|javascript:/i.exec(
      markup,
    );
  return m ? m[0].trim() : null;
}

/** Draws a Mermaid source as { svg, text, width, height }, or returns null with a warning. */
export function renderMermaid(source, prefix, warn = console.warn) {
  try {
    if (Buffer.byteLength(source) > DIAGRAM_MAX_BYTES)
      throw new Error(`the source has more than ${DIAGRAM_MAX_BYTES} bytes`);
    const cleaned = cleanSvg(renderMermaidSVG(source, { transparent: true, padding: 8 }), prefix);
    const text = tidyText(
      renderMermaidASCII(source, {
        colorMode: 'none',
        paddingX: 3,
        paddingY: 1,
        boxBorderPadding: 0,
      }),
    );
    if (!/^<svg\b/.test(cleaned.svg) || cleaned.width === 0 || text === '')
      throw new Error('the renderer drew nothing');
    const unsafe = unsafePart(cleaned.svg);
    if (unsafe) throw new Error(`the cleaned picture still has ${unsafe}`);
    return { svg: cleaned.svg, text, width: cleaned.width, height: cleaned.height };
  } catch (error) {
    warn(`diagrams: ${prefix} not drawn (${String(error.message).split('\n')[0]})`);
    return null;
  }
}

/** A code block as the renderer of the pages writes it. */
const code = (source) => `<pre tabindex="0" data-lang="mermaid"><code>${esc(source)}</code></pre>`;

/**
 * The diagram as it stands on a page: the picture in a box that scrolls where it is wider than the text, the
 * same as text, and its source. A source that cannot be drawn is shown as the code it is.
 */
export function diagramFigure(source, prefix, warn) {
  const drawn = renderMermaid(source, prefix, warn);
  if (!drawn) return code(source);
  const svg = drawn.svg.replace(
    /^<svg\b/,
    '<svg role="img" aria-label="Diagram; the same as text follows"',
  );
  return `<figure class="mermaid"><div class="scroll" role="region" aria-label="Diagram" tabindex="0">${svg}</div><details><summary>As text</summary><pre tabindex="0">${esc(drawn.text)}</pre></details><details><summary>Mermaid source</summary>${code(source)}</details></figure>`;
}
