import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file, encoding) => readFile(new URL('../' + file, import.meta.url), encoding);
const [result, template, style, font, license, webLicense] = await Promise.all([
  build({
    absWorkingDir: root,
    entryPoints: ['src/app.js'],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    charset: 'utf8',
    loader: { '.webp': 'dataurl' },
    legalComments: 'none',
    logLevel: 'silent',
  }),
  read('src/index.html', 'utf8'),
  read('src/styles.css', 'utf8'),
  read('assets/display.woff'),
  read('assets/font-license.txt', 'utf8'),
  read('data/philosophy-web-LICENSE.txt', 'utf8'),
]);
const css = style.replace(
  'ATLAS_DISPLAY_FONT',
  () => 'data:font/woff;base64,' + font.toString('base64'),
);
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const licenses = await read('data/semantic-licenses.txt', 'utf8');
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
console.log(
  'Built self-contained dist/index.html (' +
    Math.round(Buffer.byteLength(rendered) / 1024) +
    ' KiB).',
);
