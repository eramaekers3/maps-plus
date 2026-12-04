// Rebuilds public/icons from the glass pin in src/lib/logo.js (same tile and glass as lifestyle+).
// Run with `npm run icons`; the PNGs are committed so the build doesn't need this.
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { pinSVG, DEFAULT_PIN } from '../src/lib/logo.js';

const svg = pinSVG(DEFAULT_PIN, { bg: true, id: 'ico' });
writeFileSync('public/icons/mark.svg', pinSVG(DEFAULT_PIN, { id: 'mk' }));
for (const [name, size] of [
  ['apple-touch-icon.png', 180],
  ['favicon-64.png', 64],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512],
]) {
  writeFileSync(`public/icons/${name}`, new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());
  console.log('wrote', name);
}
