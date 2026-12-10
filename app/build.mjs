// Copies the game into app/www for the store app. Everything is bundled: no code is loaded from the network (only when an instrument's sound pack fails to load does the page fall back to the network for it).
// The website's security headers (vercel.json) do not apply inside the app, so the CSP is added as a meta tag here.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = dirname(fileURLToPath(import.meta.url)), ROOT = join(APP, '..'), WWW = join(APP, 'www');
const FILES = ['index.html', 'lang-en.js', 'lang-ja.js', 'i18n.js', 'i18n-dom.js', 'cosmetics.js', 'ai_bg.js', ...['stars', 'aurora', 'sea', 'sakura', 'lava', 'snow', 'candy', 'nebula', 'paper', 'mysky', 'hall', 'starhall'].map(id => 'ai_' + id + '.webp'), 'meteor_1.webp', 'meteor_2.webp', 'meteor_3.webp', ...['good', 'fire', 'love', 'wow', 'clap', 'cry', 'gg', 'encore', 'strong', 'huff', 'zap', 'oops', 'party', 'tea', 'piano', 'drum', 'score', 'bow', 'sparkle', 'wave', 'wait', 'rocket', 'lol', 'stunned', 'melt', 'smirk', 'cool', 'boba', 'peek', 'please', 'game', 'coffee', 'galaxy'].map(k => 'emo_' + k + '.webp'), 'game.js', 'shop.js', 'iap.js', 'ach-data.js', 'ach.js', 'songs.js', 'credits.html', 'privacy.html', 'credits.en.html', 'privacy.en.html', 'credits.ja.html', 'privacy.ja.html', 'terms.html', 'terms.en.html', 'terms.ja.html', 'doc-jp.js', 'tokushoho.html', 'tokushoho.en.html', 'tokushoho.ja.html', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
// instrument samples go in as one script per instrument (inst/<name>.js: base64 mp3 by midi number), loaded with a
// <script> tag: the app web view loads bundled scripts for sure, while fetching the bundled mp3 files left the app on synth sound
const INST_DIR = join(ROOT, 'inst');
const DUEL = 'https://pingponglight-duel.nick760930.workers.dev';
const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' data: blob:", "font-src 'self'", `connect-src 'self' ${DUEL} ${DUEL.replace('https:', 'wss:')} https://pingponglight.vercel.app`,
  "object-src 'none'", "base-uri 'none'", "form-action 'none'"
].join('; ');

rmSync(WWW, { recursive: true, force: true });
mkdirSync(WWW, { recursive: true });
for (const f of FILES) cpSync(join(ROOT, f), join(WWW, f));

mkdirSync(join(WWW, 'inst'));
const insts = readdirSync(INST_DIR, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);
for (const name of insts) {
  const pk = {};
  for (const f of readdirSync(join(INST_DIR, name)).filter(f => /^\d+\.mp3$/.test(f)))
    pk[f.slice(0, -4)] = readFileSync(join(INST_DIR, name, f)).toString('base64');
  if (Object.keys(pk).length < 5) throw new Error('inst/' + name + ': too few samples');
  writeFileSync(join(WWW, 'inst', name + '.js'), '(window.PPLI=window.PPLI||{})[' + JSON.stringify(name) + ']=' + JSON.stringify(pk) + ';\n');
}

for (const page of ['index.html', 'credits.html', 'privacy.html', 'credits.en.html', 'privacy.en.html', 'credits.ja.html', 'privacy.ja.html', 'terms.html', 'terms.en.html', 'terms.ja.html', 'tokushoho.html', 'tokushoho.en.html', 'tokushoho.ja.html']) {
  const p = join(WWW, page);
  let html = readFileSync(p, 'utf8');
  const has = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
  if (has) {
    // the source page already carries a CSP (it also allows localhost for local development): keep it, but drop the local-development sources from the shipped copy
    const clean = has[1].split(';').map(d => d.trim().split(/\s+/).filter(t => !/^(https?|wss?):\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(t)).join(' ')).filter(Boolean).join('; ');
    if (/localhost|127\.0\.0\.1/.test(clean)) throw new Error(page + ': local-development source left in the CSP');
    html = html.replace(has[0], `<meta http-equiv="Content-Security-Policy" content="${clean}">`);
  } else {
    if (!html.includes('<meta charset="utf-8">')) throw new Error(page + ': charset meta not found');
    html = html.replace('<meta charset="utf-8">', `<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
  }
  writeFileSync(p, html);
}
if (existsSync(join(WWW, 'sw.js'))) throw new Error('the service worker must not ship in the app');
console.log('www ready:', FILES.length, 'files +', insts.length, 'instrument scripts');
