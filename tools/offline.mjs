import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const src = [];
for (const file of ['index.bin', 'excerpts.bin', 'encoder.bin']) {
  const data = await readFile(new URL('corpus/' + file, root));
  src.push(
    '<script type="application/octet-stream" id="corpus-file-' +
      file +
      '">' +
      data.toString('base64') +
      '</script>',
  );
}
const path = resolve(process.argv[2] ?? 'philosophy-atlas-offline.html');
await writeFile(
  path,
  html.replace('<!-- CORPUS_OFFLINE -->', () => src.join('\n')),
);
console.log('Offline reader with embedded corpus:', path);
