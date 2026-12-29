import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file, encoding) => readFile(new URL('../' + file, import.meta.url), encoding);
const corpusFiles = {};
for (const name of ['index.bin', 'excerpts.bin', 'encoder.bin']) {
  const data = await read('dist/corpus/' + name);
  corpusFiles[name] = [data.length, createHash('sha256').update(data).digest('hex')];
}
const [result, template, style, font, license, webLicense] = await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ['src/app.js'],
    bundle: true,
    // ORT tries to resolve file: URLs against location.origin ("null").
    // Its module and wasm are already embedded, so supply an in-memory base.
    banner: {
      js: `const atlasRuntimeURL = location.protocol==='file:' ? 'blob:null/atlas' : document.baseURI;`,
    },
    define: {
      'import.meta.url': 'atlasRuntimeURL',
      __CORPUS_FILES__: JSON.stringify(corpusFiles),
    },
    write: false,
    format: 'iife',
    target: ['es2020'],
    charset: 'utf8',
    loader: { '.webp': 'dataurl' },
    legalComments: 'none',
    logLevel: 'silent',
  }),
  read('src/index.html', 'utf8'),
  Promise.all(
    [
      'styles',
      'atlas',
      'guides',
      'studio',
      'depth',
      'concepts',
      'systems',
      'roundtable',
      'corpus-results',
      'growth',
      'reading-tools',
    ].map((name) => read('src/' + name + '.css', 'utf8')),
  ).then((parts) => parts.join('\n')),
  read('assets/display.woff'),
  read('assets/font-license.txt', 'utf8'),
  read('data/philosophy-web-LICENSE.txt', 'utf8'),
]);
const css = style.replace(
  'ATLAS_DISPLAY_FONT',
  () => 'data:font/woff;base64,' + font.toString('base64'),
);
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const licenses = [
  await read('data/semantic-licenses.txt', 'utf8'),
  'Philosophical Search',
  await read('data/philosophical-search-LICENSE.txt', 'utf8'),
  'ONNX Runtime Web',
  await read('data/ort-LICENSE.txt', 'utf8'),
].join('\n');
const rendered = template
  .replace('<!-- EMBEDDING_LICENSES -->', () =>
    licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
  )
  .replace('/* ATLAS_CSS */', () => css)
  .replace('<!-- PHILOSOPHY_WEB_LICENSE -->', () =>
    webLicense.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  )
  .replace('/* ATLAS_SCRIPT */', () => js)
  .replace(
    '<!-- FONT_LICENSE -->',
    () => '<script type="text/plain" id="font-license">' + license + '</script>',
  );
await mkdir(new URL('../dist/', import.meta.url), { recursive: true });
await writeFile(new URL('../dist/index.html', import.meta.url), rendered);
console.log('Built dist/index.html (' + Math.round(Buffer.byteLength(rendered) / 1024) + ' KiB).');
