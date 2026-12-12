# 哲思图谱

输入一段话，查看哲学家可以怎样支持或质疑其中的判断，再沿着理由查到观点、著作和篇章。这个独立版本位于 `rebuild/philosophy-atlas` 分支。

## 使用

用浏览器打开 [dist/index.html](dist/index.html) 即可。字型、图片、中文目录和检索代码均嵌入页面，离线可用。输入的内容只在当前页面内存中处理。点击原典或学术资料链接时，浏览器才会前往对应网站。

- **文本对读**支持多句粘贴、逐段切换和手动选择主张。输入「人性本善」可对读孟子的恻隐与荀子的性伪之分。输入「人性本善吗？」则先选择想检验的立场。
- **哲学家**收录 24 位作者和 50 个观点。可以用姓名、译名、术语或书名检索。人物页的“同题对读”连接在同一问题上给出不同理由的作者。
- **书架**收录 35 部著作，每本有内容介绍、起读位置、阅读问题和资料来源。链接注明是原典、译本、出版书目或学术导读。
- **论证导出**将当前主张和它的支持、反对关系保存为 `.argdown` 文件。每条论证保留著作和篇章，方便带到其他工具继续整理。

## 本地开发

使用 Node.js 20 或更新版本。在项目目录运行以下命令。

```sh
npm ci
npm test
npm run build
```

构建产物为 `dist/index.html`。测试会重新构建页面、检验搜索方向与交互，并用官方的 `@argdown/core` 解析每个主张的导出文件。

| 文件 | 用途 |
| --- | --- |
| [data/catalog.json](data/catalog.json) | 人物、著作、观点，以及稳定的标识和原著位置 |
| [data/debates.json](data/debates.json) | 21 个争点、各自主张与近义表达，以及 107 条经编写的支持、反对和限定理由 |
| [src/search.js](src/search.js) | 段落切分、候选召回、方向判断与 Argdown 序列化 |
| [src/app.js](src/app.js) | 对读、人物、著作与观点的浏览和导航 |
| [src/styles.css](src/styles.css) | 桌面与窄屏排版 |

检索先以中文相邻字组、同义表达和主题词寻找候选，再用已收录的主张、带方向的短语、否定位置和提问形式判断立场。无法判定方向时会显示可选主张，库中缺乏直接反方时会保留空位。导读中的“限定范围”指某段论证会限制一个主张的适用条件。遇到题库以外的文本，页面也会尝试找相关原著观点、人物或书名。

## 参考与素材

| 来源 | 本版的应用 |
| --- | --- |
| [The Philosophy Web](https://github.com/MichaelMillerman/philosophyweb/blob/main/data.js) | 借鉴人物、著作、起读点和有类型关联的组织方法。本版以共同争点连接作者。 |
| [简明西方哲学史大纲](https://github.com/xxsang/western-philosophy/tree/main/pages) | 参考时代、流派和人物索引的安排；本版的中文导读独立撰写。 |
| [Argdown](https://github.com/argdown/argdown/blob/main/examples/argdown-primer.argdown) | 使用官方论证标记格式，以及 MIT 许可的解析库验证导出。 |
| [Webis 立场感知重排](https://github.com/webis-de/argmining23-stance-aware-re-ranking/blob/main/stare/modules/stance_reranker.py) | 参考候选相关性与立场分开处理的思路。本版使用自己的中文资料与本地匹配规则。 |

横幅为拉斐尔《雅典学院》公有领域复制图的裁切。显示用字型取自 Noto Serif CJK SC Bold，依 SIL Open Font License 1.1 分发。项目沿用本仓库的 Apache 2.0 许可证。[画作来源](https://commons.wikimedia.org/wiki/File:%22The_School_of_Athens%22_by_Raffaello_Sanzio_da_Urbino.jpg) · [字型许可](assets/font-license.txt) · [项目许可](LICENSE)
