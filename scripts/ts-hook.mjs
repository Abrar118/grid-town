// Lets Node run the repo's TypeScript directly: resolves imports without a file ending.
import { registerHooks } from 'node:module';
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && ctx.parentURL) {
      const base = fileURLToPath(new URL(spec, ctx.parentURL));
      if (!existsSync(base) || statSync(base).isDirectory()) {
        for (const c of [`${base}.ts`, `${base}/index.ts`]) if (existsSync(c)) return next(`file://${c}`, ctx);
      }
    }
    return next(spec, ctx);
  },
});
