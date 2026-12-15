import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
export const js = (
  await build({
    entryPoints: [fileURLToPath(new URL('./web/app.jsx', import.meta.url))],
    bundle: true,
    jsx: 'automatic',
    write: false,
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text;
