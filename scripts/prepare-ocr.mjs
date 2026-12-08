import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'public', 'ocr');
const packageRoot = name => path.dirname(require.resolve(`${name}/package.json`));
mkdirSync(path.join(output, 'core'), { recursive: true });
mkdirSync(path.join(output, 'lang'), { recursive: true });
copyFileSync(path.join(packageRoot('tesseract.js'), 'dist', 'worker.min.js'), path.join(output, 'worker.min.js'));
const core = packageRoot('tesseract.js-core');
for (const file of readdirSync(core).filter(file => /\.wasm(?:\.js)?$/.test(file))) copyFileSync(path.join(core, file), path.join(output, 'core', file));
copyFileSync(path.join(packageRoot('@tesseract.js-data/eng'), '4.0.0_best_int', 'eng.traineddata.gz'), path.join(output, 'lang', 'eng.traineddata.gz'));
console.log('Prepared self-hosted Tesseract worker, WASM core and English language data.');
