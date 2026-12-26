// node tools/models/export.ts <out.json>
import { writeFileSync } from 'node:fs';
import { CORE } from './layout.ts';
import { EXTRA } from './layout-extra.ts';
import { NUCLEAR } from './layout-nuclear.ts';
import { Builder } from './record.ts';

const TWO_LEVEL = ['fishinghut', 'shrine', 'granary', 'pasture', 'smithy', 'inn', 'chapel', 'factory', 'tenement'];
const out: Record<string, unknown> = {};
for (const [kind, fns] of Object.entries(CORE))
  fns.forEach((fn, i) => {
    const b = new Builder();
    fn(b);
    out[`${kind}${i + 1}`] = b.parts;
  });
for (const [kind, fn] of Object.entries(EXTRA))
  for (const level of TWO_LEVEL.includes(kind) ? [1, 2] : [1]) {
    const b = new Builder();
    fn(b, level);
    out[`${kind}${level}`] = b.parts;
  }
for (const [name, fn] of Object.entries(NUCLEAR)) {
  const b = new Builder();
  fn(b);
  out[name] = b.parts;
}
writeFileSync(process.argv[2], JSON.stringify(out));
console.log(Object.keys(out).length, 'layouts');
