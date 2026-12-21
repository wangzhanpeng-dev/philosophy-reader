import { unpackIndex } from './corpus-index.js';
import { uncompress, makeEncoder, weightsSHA, weightsUrl, weightsBytes } from './corpus-encoder.js';

export const assets = __CORPUS_FILES__;
export function embedded(name) {
  return document.getElementById('corpus-file-' + name);
}
const files = new Map();
export function attachFiles(selected) {
  for (const f of selected) if (Object.hasOwn(assets, f.name)) files.set(f.name, f);
}
export function needsFiles() {
  return location.protocol === 'file:' && !embedded('index.bin') && !files.has('index.bin');
}

async function checked(data, sha, size) {
  if (data.byteLength !== size) throw new Error('文件大小不符，请检查下载是否完整。');
  if (!globalThis.crypto?.subtle)
    throw new Error('请用 HTTPS、localhost 或离线版打开，以便校验数据文件。');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  if (Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') !== sha)
    throw new Error('文件校验未通过，请使用与本版本匹配的文件。');
  return data;
}
async function download(url, size, progress, signal) {
  const response = await fetch(url, {
    signal,
    referrerPolicy: 'no-referrer',
    credentials: url.startsWith('https://') ? 'omit' : 'same-origin',
  });
  if (!response.ok) throw new Error('无法载入检索文件，请检查连接或使用离线包。');
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const stream = response.body.getReader();
  const data = new Uint8Array(size);
  let length = 0,
    percent = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    if (length + value.length > size) {
      await stream.cancel();
      throw new Error('下载内容与索引版本不符。');
    }
    data.set(value, length);
    length += value.length;
    const next = Math.round((length * 100) / size);
    if (next !== percent) {
      percent = next;
      progress(percent);
    }
  }
  return data.subarray(0, length);
}

async function asset(name, progress = () => {}) {
  const [size, sha] = assets[name];
  const el = embedded(name);
  let bytes;
  if (el) {
    const s = atob(el.textContent.trim());
    bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  } else if (files.has(name)) {
    bytes = new Uint8Array(await files.get(name).arrayBuffer());
  } else if (location.protocol === 'file:') {
    throw new Error('请先在「本地文件」中选取 dist/corpus 下的 3 个 .bin 文件。');
  } else {
    bytes = await download('./corpus/' + name, size, progress);
  }
  return checked(bytes, sha, size);
}
let indexPromise, excerptPromise;
export function openIndex(progress) {
  indexPromise ??= asset('index.bin', progress)
    .then(unpackIndex)
    .catch((e) => {
      indexPromise = null;
      throw e;
    });
  return indexPromise;
}
export function openExcerpts() {
  excerptPromise ??= asset('excerpts.bin')
    .then(uncompress)
    .then((b) => JSON.parse(new TextDecoder().decode(b)))
    .catch((e) => {
      excerptPromise = null;
      throw e;
    });
  return excerptPromise;
}

export async function loadModel(file, progress, signal) {
  if (file && file.size !== weightsBytes)
    throw new Error('请选择原始的 model_q4.onnx_data 文件（137,824,256 字节）。');
  const encoder = await asset('encoder.bin');
  const data = file
    ? new Uint8Array(await file.arrayBuffer())
    : await download(weightsUrl, weightsBytes, (p) => progress('下载模型 ' + p + '%'), signal);
  progress('正在校验并启动本机模型…');
  await checked(data, weightsSHA, weightsBytes);
  if (signal.aborted) throw new Error('已取消');
  return makeEncoder(encoder, data);
}
