// The icon font, trimmed to the icons Ekho uses: the full Material Symbols Rounded font is 5.4 MB.
// Usage: node scripts/icons.mjs   (needs the internet) after using an icon that isn't in the font yet; the *.check.ts
// run fails when a template shows one. Google Fonts builds the font (icon_names): only the listed icons, with their
// ligatures, at the one weight, grade and optical size the app uses (styles.scss .icon) and both FILL values.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONT = path.join(root, 'src/fonts/material-symbols-rounded.woff2');
/** The words the font was built from (sorted). */
export const LIST = path.join(root, 'src/fonts/material-symbols-rounded.json');

function sources(dir = path.join(root, 'src')) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.(ts|html)$/.test(e.name) && !e.name.endsWith('.check.ts') ? [fs.readFileSync(p, 'utf8')] : [];
  });
}

const WORD = /^[a-z][a-z0-9_]*$/;
const quoted = (s) => [...s.matchAll(/['"]([a-z][a-z0-9_]*)['"]/g)].map((m) => m[1]);

/**
 * Icon names as templates use them: the text of an element with the `icon` class, the quoted names in its {{ }}
 * (`open() ? 'expand_more' : 'chevron_right'`) and `icon: '...'` properties.
 * ponytail: an icon that only a method returns (`caret()`, `volIcon()`) isn't seen here, so the check can't flag it
 * missing; fontWords() still bundles it, being quoted. Scan method bodies too if such an icon ever goes missing.
 */
export function iconNames(texts = sources()) {
  const out = new Set();
  for (const s of texts) {
    for (const [, body] of s.matchAll(/class="(?:[^"]*\s)?icon(?:\s[^"]*)?"[^>]*>([^<]*)</g)) {
      const t = body.trim();
      if (WORD.test(t)) out.add(t);
      for (const [, expr] of t.matchAll(/\{\{([\s\S]*?)\}\}/g)) quoted(expr).forEach((w) => out.add(w));
    }
    for (const [, w] of s.matchAll(/\bicon:\s*'([a-z][a-z0-9_]*)'/g)) out.add(w);
  }
  return [...out].sort();
}

/** What the font is built from: every quoted word in src/ too (a superset; Google Fonts drops the words that aren't icons). */
function fontWords() {
  const texts = sources();
  return [...new Set([...iconNames(texts), ...texts.flatMap(quoted)])].sort();
}

async function fetchOk(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const words = fontWords();
  const css = await (
    await fetchOk(
      `https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@24,400,0..1,0&icon_names=${words.join(',')}`,
      // A browser's user agent: other clients get TrueType instead of woff2.
      {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
        },
      },
    )
  ).text();
  const url = css.match(/url\((https:[^)]+)\)\s*format\('woff2'\)/)?.[1];
  if (!url) throw new Error(`No woff2 in the Google Fonts response:\n${css}`);
  const font = Buffer.from(await (await fetchOk(url)).arrayBuffer());
  fs.writeFileSync(FONT, font);
  fs.writeFileSync(LIST, JSON.stringify(words) + '\n');
  console.log(`${path.relative(root, FONT)}: ${(font.length / 1024).toFixed(0)} KB from ${words.length} words`);
}
