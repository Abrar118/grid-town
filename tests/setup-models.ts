/// <reference types="node" />
// Loads the Blender-built model geometry from public/models before the tests (textures need a browser).
import { readFile } from 'node:fs/promises';
import { loadModels } from '../src/render/models';

await loadModels(async (file) => {
  const b = await readFile(new URL(`../public/models/${file}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
});
