// Build an Android-specific presentation without changing the web release.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir=dirname(fileURLToPath(import.meta.url));
const dist=resolve(dir,'../dist');
const target=resolve(process.argv[2]);
const css=await readFile(join(dir,'web/reader.css'),'utf8');
const js=await readFile(join(dir,'web/native.js'),'utf8');
const license=await readFile(join(dir,'../LICENSE'),'utf8');
let page=await readFile(join(dist,'index.html'),'utf8');
function swap(a,b) {
  const found=page.match(a instanceof RegExp?a:new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  if(!found)throw new Error('Unrecognized web build at '+String(a).slice(0,95));
  page=page.replace(a,()=>b);
}
const icons={
 explore:'<circle cx="12" cy="12" r="9.5"/><path d="M15.8 8.2l-2.35 5.25-5.25 2.35 2.35-5.25z"/>',
 compare:'<path d="M12 3H5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M8 9h3M8 13h2M8 17h7"/><path d="M13 12l.6-3.1L19.5 3A1.78 1.78 0 0 1 22 5.5l-5.9 5.9z"/>',
 atlas:'<path d="m10 6-4 9m8-9 4 9M8 18h8"/><circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/>',
 guides:'<path d="M12 6Q7 3 2 4v15q5-1 10 2 5-3 10-2V4q-5-1-10 2v15"/>',
 journal:'<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.6L5 21V4a1 1 0 0 1 1-1Z"/><path d="m9 9.5 2 2 4-4"/>',
 search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>'
};
const svg=(id,size=22)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24">${icons[id]}</svg>`;
for(const id of ['explore','compare','atlas','guides','journal']){
  const open=`<a data-tab="${id}" href="#/${id}">`;
  swap(open,open+'<span>'+svg(id)+'</span>');
}
swap('<nav aria-label="主导航">',`<div class="header-tools"><a href="#/corpus" aria-label="语料检索">${svg('search',20)}语料检索</a><a href="#/journal/saved" aria-label="我的收藏">${svg('journal',20)}</a></div><nav aria-label="主导航">`);
swap('哲思图谱</span>\n    <details>', '哲思图谱<small class="android-version">Android · 22.0.0</small></span>\n    <details>');
swap('</head>', '<style>'+css+'</style>\n<script>'+js+'</script>\n<script type="text/plain" id="atlas-license">'+license+'</script>\n</head>');
swap(/  function downloadText\(name, contents, mime = "text\/plain"\) \{[\s\S]*?\n  \}/, '  function downloadText(name, contents) { window.atlasSave(name, contents); }');
swap('首次检索约 20.8 MB，英文摘录另需约 7 MB。','应用已内置全库索引和摘录。');
swap(/<p>直接打开仓库的 HTML 时.*?<\/p>\s*<input id="corpus-pack"[^>]*>/,'<input id="corpus-pack" type="file" hidden>');
swap('关闭网页后自动解除关联。','退出应用后需重新选择。');
swap('从 Hugging Face 获取约 138 MB 模型，另需 5.6 MB 运行文件。模型仅限非商业使用。下载时不会发送问题，原句在本机编码。','快速检索可离线使用。多语原句检索需要约 138 MB 的模型文件。请用浏览器下载后选择 model_q4.onnx_data，也可以选择离线包中的同名文件。模型仅限非商业使用。');
swap('${btn("model", "下载并启用", "outline")}','');
swap('单独下载权重','用浏览器下载模型');
swap('按回车查询，Shift + 回车换行。','');
page=page.replaceAll('当前浏览器','此应用').replaceAll('本浏览器','此应用');
await mkdir(join(target,'corpus'),{recursive:true});
for (const name of ['index.bin','encoder.bin','excerpts.bin'])
  await copyFile(join(dist,'corpus',name),join(target,'corpus',name));
await writeFile(join(target,'index.html'),page);

