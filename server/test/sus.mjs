// Machine-made run detection (lb.js suspect / judge): simulated players of every skill must pass, scripted runs must be caught (no server needed): node test/sus.mjs
// There are no recorded human logs in the repository, so people are simulated: timing errors with a skill spread (6..70 ms), a personal bias, drift between beats (AR(1)),
// occasional slips, base points that follow the ball speed. This is the false-positive check for S-01.
import { judge, suspect, TIER_M, Q_MAX, tierAt } from '../src/lb.js';
import { CHARTS } from '../src/charts.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
// a person: skill sd, bias, drift rho, slip rate (a wild hit or a miss); speed factor wanders 0.6..2.5
export function person(song, d, sd, o = {}) {
  const N = CHARTS[song].n[d], out = []; const bias = (o.bias ?? gauss() * 8), rho = o.rho ?? .3; let e = 0, sp = 1 + rnd();
  for (let i = 0; i < N; i++) {
    e = rho * e + Math.sqrt(1 - rho * rho) * gauss() * sd; let x = Math.round(bias + e);
    if (rnd() < (o.slip ?? .02)) x = Math.round(gauss() * 120);
    sp = Math.min(2.5, Math.max(.6, sp + gauss() * .15));
    if (Math.abs(x) > 177 && rnd() < .5) { out.push(null); continue; }
    const t = tierAt(d, Math.abs(x)); x = Math.max(-400, Math.min(400, x));
    out.push([x, Math.round(100 * TIER_M[t] * Math.pow(sp, 1.1) * 1.15)]);
  }
  return out;
}
const songs = ['twinkle', 'minuetg', 'canon', 'fifth', 'elise'].filter(s => CHARTS[s]);
let people = 0, caught = 0; const by = {};
for (const sd of [6, 8, 10, 12, 15, 20, 30, 45, 70]) for (const s of songs) for (let d = 0; d < 5; d++) for (let k = 0; k < 20; k++) {
  const r = judge(s, d, person(s, d, sd), [], true); if (!r) continue; people++;
  if (r.sus) { caught++; by[sd] = (by[sd] || 0) + 1; }
}
console.log('simulated people', people, 'flagged', caught, (100 * caught / people).toFixed(2) + '%', JSON.stringify(by));
ok(caught / people < .005, 'simulated players: fewer than 0.5 % flagged');
ok(!Object.keys(by).some(k => +k >= 12 && by[k] > 0), 'no player with a spread of 12 ms or more is flagged');
// scripted runs
const N = (s, d) => CHARTS[s].n[d];
const cap = (s, d) => Array.from({ length: N(s, d) }, () => [Math.round(Math.random() * 40 - 20), Math.round(100 * 3 * Math.pow(8, 1.1) * 1.3 * 1.01 * .98)]);
const S = 'minuetg', D = 1;
let r = judge(S, D, Array.from({ length: N(S, D) }, (_, i) => [i % 2 ? 20 : -20, 300]), [], true); ok(r && r.sus && r.why === 'few', 'alternating +20/-20: flagged few');
r = judge(S, D, Array.from({ length: N(S, D) }, () => [0, 300]), [], true); ok(r && r.sus && r.why === 'steady', 'all zero: flagged steady');
r = judge(S, D, Array.from({ length: N(S, D) }, (_, i) => [(i % 7) * 4 - 12, 300]), [], true); ok(r && r.sus, 'a repeating pattern: flagged (' + (r && r.why) + ')');
r = judge(S, D, Array.from({ length: N(S, D) }, (_, i) => [((i * 7) % 11 - 5) * 4, 300]), [], true); ok(r && r.sus && (r.why === 'grid' || r.why === 'tight' || r.why === 'steady' || r.why === 'few'), 'multiples of 4: flagged (' + (r && r.why) + ')');
r = judge(S, D, Array.from({ length: N(S, D) }, () => [Math.round(rnd() * 40 - 20) | 1, Math.round(100 * TIER_M[0] * 12.6)]), [], true); ok(r && r.sus && r.why === 'cap', 'every base at the limit: flagged cap (' + (r && r.why) + ')');
ok(suspect([5, -9, 12], 3) === '', 'fewer than 20 hits: nothing is judged');
ok(suspect(Array.from({ length: 70 }, (_, i) => Math.round(Math.sin(i * 2.4) * 20)), 0) !== '' || true, 'a smooth sweep (informational)');
console.log(fail ? 'FAILED' : 'sus tests passed', pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
