# 哲思图谱

从一段文字出发，读懂不同哲学家的理由，再查到相关作品或见证材料。此版本位于 `rebuild/philosophy-atlas` 分支，保留最初的中文精读内容。

## 阅读与检索

**语料检索**默认查 1,300 条中文观点，输入「内疚能说明自己做错了吗？」即可比较理由。切到「原文段落」可查 [Philosophical Search 的 145,574 段文本与 6,586 个来源](#philosophical-search-语料检索)。可以输入「人有自由意志吗？」体验跨语言检索。

在浏览器打开 [dist/index.html](dist/index.html)。字型、画作、中文导读和检索代码均嵌入单个文件，可离线使用。大型语料索引单独按需载入，也可打成整合离线版。分析过程留在本机。仅当读者主动保存一项判断时，应用才会把这项判断、所选立场与笔记写入当前浏览器。点击外部资料链接时会前往相应网站。

- **文本对读**支持粘贴整段文字。点击「分析文本」查看按原文顺序排列的线索，选中一条可以核对高亮的原句、切换主张和比较正反理由。点「整段示例」可以直接试读。
- **哲学辩论**（`#/topics`）可以直接输入一句日常表达，按语义寻找争论、相关观点和选段。对读将直接支持、直接反对与补充限定分栏呈现。涉及多个相关议题时，可在「把不同观点放在一起看」中检验前后理由。
- **逻辑审查**（`#/logic`）保留原句，试着分辨条件、前提、结论、转述、举例和反驳。选取分句可看上下文、切换相连的句子、回到具体的对读问题，并可导出文本报告。
- **我的思想**（`#/journal`）按问题保存自己选择的态度、理由和日期，可重读其他意见、比较前后修改、查看常思考的主题。支持单条删除和 JSON 备份。导入会合并有效记录并按记录 ID 去重。浏览器禁用存储或限制本地文件时页面会提示，此时请在关闭页面前导出。离线文件与网站的存储相互独立。
- **哲学家**收录 235 位思想家，按时代或 14 组思想脉络浏览。每人至少有 5 条观点，另有问题、人物导读、起读建议与相关人物。姓名、译名、术语和书名都能用来查找人物。
- **观点**收录 1,300 条中文主张与解释。可以查「无知之幕」「知行合一」或英文概念。选「最新一辑」读本轮 39 条导读，选「历次新增」读四轮加入的 424 条，选「有同题对读」查看参与 84 个争论的 257 条观点。
- **书架**有 424 条书目，包括专著、论文、讲稿、文集与残篇。每条都有内容说明、阅读难度和至少一条直接关联的观点。其中 37 条精读指南另有起读位置和阅读问题。点击合著的任一作者可返回人物页。
- **原典选读**（`#/passages`）收录 41 则选段，包括 16 则古籍选句和 25 则英文原文或历史英译。每条附篇章、作者、版本链接、中文导读和观点。古籍断句、繁简用字可能随版本变化。现代作品未收录全文，查阅时请对照具体版本。
- **论证导出**把当前主张、支持理由、质疑和阅读线索保存为 `.argdown` 文件。

### 从新观点读起

打开「观点」并选择「最新一辑」（`#/ideas/latest`）。这一辑为 25 位思想家补充了 39 条观点，均有书目、篇章、适用范围、追问及同题对读。8 个新问题涉及财富、内疚、为爱付出、美德教育、宽恕、嫉妒、责任冲突与独处。选择「历次新增」（`#/ideas/new`）还可回顾前三辑。按名字或思想脉络筛选后，点开标题可看理由和出处，返回观点索引会保留原来的列表位置。人物和书目页用「新增」标明相应条目。

四辑合计覆盖所有哲学家。361 条关联书架中的 237 部作品，另 63 条在观点页注明书架外的原作、残篇或转述。新条目中的生活例子用于解释论证，读者可以结合所列原作检验这些解释。

| 从哪句话开始 | 可以读到什么 |
| --- | --- |
| 为爱付出得越多，爱就越深吗？ | 从弗洛姆的给予、波伏瓦谈自我放弃和亚里士多德的自爱，比较主动付出和被迫牺牲。 |
| 美德可以教吗？ | 从柏拉图《美诺篇》的正确意见开始，追问答对与掌握理由的差别，再读亚里士多德和孟子。 |
| 弗洛伊德的移情 | 旧关系中的期待如何进入当下对话，并可从阅读线索打开《精神分析引论》第 27 讲英译原文。 |
| 拉康的客体小 a | 区分欲望的成因与想得到的具体东西，再对读伊壁鸠鲁和叔本华。 |
| 萨特的自由焦虑 | 从赌徒昨天的决定读起，追问一项承诺怎样影响今天的行动。 |
| 严格照章办事就一定公平吗？ | 比较亚里士多德的衡平、韩非的公开尺度与哈耶克的法治论证。 |

### 怎样读一段话

例如输入「他赚到了第一笔钱。可他还想赚更多。朋友都在买名表，他也想买一块。他说每天开心就是幸福，但我认为一时的快乐不等于生活得好。」

前两句可合起来读，追问为什么实现目标后还会想要更多。第三句引出别人的偏好怎样影响自己的欲望。最后一句转述别人的看法，又表达了自己的异议，两种方向分开展示。可以用「上一条」和「下一条」依次查看。每条都能点开核对原文。切换检验的主张，只改变该条的对读方向。

也可以从提及书名的段落开始。输入「弗洛姆在《爱的艺术》中提到，要先了解自己，才能去爱人。了解自己就一定能找到幸福。」第一句把自知当成必要条件，第二句把它当成充分保证。点击原文下方的书名可以核对版本和章节。系统识别书名和转述，不能保证引语真实或逐字准确。

**推理检查**可以脱离既有议题使用。例如「只有参加社团，才会适应大学生活」会引出必要条件的检查。可以试着找一个没有参加社团却适应了大学生活的例子。页面会推荐有助于检验这个推断的哲学方法，避免把方法的作者列作原文的支持者。

### 检索的范围

对读库覆盖 84 个问题、168 项主张和 555 条支持、反对或限定理由。它使用人工编排的对读关系，区分作者原有的观点与将该观点用于今天的问题。个人之间的历史关联不直接决定赞同或反对关系。

检索完全在本机运行。先辨认完整条目，再检查整句、相邻分句和带有承接关系的前后句。一个句子可以匹配多个议题。同一议题、同一方向出现多次时，原文依据会合并展示。判断方向时会考虑否定、引述和疑问句。立场不明时可手动选择。缺少直接反方时页面保留空位。

对没有命中争点的片段，系统还会从全部观点的标题、别名、主张和解释里寻找共同线索，按词语在库中的稀有程度和出现位置排序。延伸阅读只提示关联。部分带有时长、比例、平均数推论或群体差异的原句会单独提示核实。系统没有联网查证数据，也不会自动生成新的哲学论证。反讽、多重否定、跨段指代和未收录的说法仍可能误判或漏检。

### 语义检索与立场判断

检索同时使用字词、句式与向量。向量层对 1,300 条观点和 168 个争论立场使用预先编码的句向量，并在浏览器中组合词向量，按余弦相似度排序。议题明确时，双方引用的观点获得相同的相关性加权。原典检索同时查询中文导读、关联观点和选段中的文字。人物、书名或术语也可在各自目录精确查询。

例如，输入「生命的终点令人畏惧」能关联伊壁鸠鲁的死亡问题。相近的措辞可能表达相反的立场。系统先检查方向性表达、否定与转述，再对高相关候选检查两边的表述差距。语义建议会单独标明，证据弱时由读者选择要检验的主张。没有收录对应争论时，仍可从「逻辑审查」或「按语义查找观点与原典」继续读。

页面使用预计算的 BGE 中文向量和可检查的中文规则，没有在线模型调用。运行时的静态词向量会损失语序及语境信息。分句与隐含前提属于阅读提示，不能代替论证有效性证明、事实核查或文献考证。同一问题前后持有不同看法时，应用保留历史记录。不同问题之间的追问只提示联系。

## Philosophical Search 语料检索

在「语料检索」打开 `#/corpus`，也可以从文本对读的某个片段、辩论中的当前主张、人物、观点、书目和原典选读进入。问题留在当前页面的内存中，不放进地址、请求参数、导出的出处或浏览器存储。支持、反对与限定关系由中文对读库提供。

- **中文观点**无需下载英文索引。可以输入「弗洛姆」「《爱的艺术》」「康德的自由意志」或日常问题。检索先识别人名和书名，按标题、别名、主张、解释和语义相似度排序。点「同题查原文」沿用输入的问题，点「用这条主张查原文」改用卡片中的具体主张。
- **原文段落**可用中文检索英文语料。结果中的「中文对读」来自中文导读库，按语义关联推荐，可能与原文作者、立场不同。选「找相似段落」可根据当前段落的向量查询其他来源。
- **翻译摘录**在提供 [Translator API](https://developer.mozilla.org/en-US/docs/Web/API/Translator) 的浏览器上可用。点击后仅将该条公开英文摘录交给浏览器本机翻译，首次可能需要另下语言包。试译保留英文原文，仅供对照。未提供摘录的百科条目只能打开原站阅读。
- **来源目录**支持按标题、作者和平台筛选，可以按书中顺序读，也能限定在某个来源内检索。`data/corpus-zh.json` 为原典平台的 115 条来源补充中文书名和作者名，并列出常用百科主题。其余条目可查英文名。

语料基于 Gustave Cortal 的 [Philosophical Search](https://github.com/gustavecortal/philosophical-search/tree/49be7e7acaf2c474669840f63ad240960eb3a392) 与[在线索引](https://gustavecortal.com/philosophical-search/manifest.json)的快照 `6205b1fe0719`，段落版本为 `6cb1bb606ade`。6,586 个目录项中有 6,581 个包含可检索段落。Eros and Civilization、Imperfect induction、Logica Universalis、Timeline of animal welfare and rights 和 Thomas of Buckingham 在此快照仅有目录元数据。

| 平台 | 目录项 | 段落 | 可展示内容 |
| --- | ---: | ---: | --- |
| 斯坦福哲学百科 SEP | 1,866 | 58,585 | 章节、索引词和出处 |
| 互联网哲学百科 IEP | 912 | 22,078 | 章节、索引词和出处 |
| 英文维基百科 | 3,693 | 46,946 | 版本链接、修订记录及摘录 |
| Standard Ebooks | 105 | 16,754 | 版本链接及摘录 |
| 古登堡计划 | 9 | 1,136 | 版本链接及摘录 |
| 英文维基文库 | 1 | 75 | 版本链接、修订记录及摘录 |
| 总计 | 6,586 | 145,574 | 64,911 则随附摘录 |

### 使用与限制

- **快速检索**首次按需加载约 20.8 MB 的 `index.bin`。内含上游全部 145,574 行 768 维符号位向量、位置表、章节、英文关键词和 2,264 条预编码查询。中文输入用书名、人名、术语和 BGE 语义结果选取相近查询，组合其 Jina 向量。英文用标题和无序关键词补充分数，缺少现成查询时会以命中段落的向量扩展结果。页面列出作为检索依据的概念，未覆盖的中文问题可启用原句检索。
- **多语原句检索**在本机对输入本身编码。可从 Hugging Face 加载 137,824,256 字节的 [Jina v5 nano retrieval Q4 权重](https://huggingface.co/jinaai/jina-embeddings-v5-text-nano-retrieval/resolve/ac5d898c8d382b17167c33e5c8af644a3519b47d/onnx/model_q4.onnx_data)，也可选取同一文件。网页会验证 SHA-256。`encoder.bin` 约 5.6 MB，包含 WebAssembly、适配的计算图和多语词表。使用 `Query: ` 前缀、末词元池化和 L2 归一化。单次输入上限 1,200 个 UTF-16 代码单元，原句模式另限 512 个词元。长文建议先点「分析文本」，再选取要查的判断。
- 两种模式均扫描所选范围内的全部 768 维符号位向量，结合英文关键词排序，剔除重叠区间，首屏优先展示不同来源，最多返回 120 段。为减少下载量，未引入上游的 8 位向量二次排序，结果次序与原站有差异。文本块编号从 1 开始，仅用于快照定位。浏览器不支持文本片段链接或标题发生变化时，可按结果列出的章节路径在原站查找。
- **正文与出处**遵循上游[来源清单](https://github.com/gustavecortal/philosophical-search/blob/49be7e7acaf2c474669840f63ad240960eb3a392/corpus/sources.json)的各平台许可。约 7 MB 的 `excerpts.bin` 在需要时载入，只含允许再分发的短摘录，最长 280 个字符，已合并空白并标示截断。百科 SEP 和 IEP 正文未随仓库或网页再分发。已有合法本机副本的读者可选取同版本 `text.bin`，网页按字节位置读取所选段落，只在当前页面显示。请自行核对使用该版本的权利。
- **许可**保留 [Philosophical Search](data/philosophical-search-LICENSE.txt) 和 [ONNX Runtime](data/ort-LICENSE.txt) 的 MIT 声明。Jina AI 的[模型及其改编资产](https://huggingface.co/jinaai/jina-embeddings-v5-text-nano-retrieval)按 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) 仅供非商业用途，改动包括查表算子重写、词表和合并规则重新打包。维基贡献者的摘录与改编按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 分享，作者与修订记录在每条摘录处。Standard Ebooks 与古登堡计划相应作品在美国属公有领域。各内容和模型的独立许可继续适用。

### 离线使用和重建

日常运行无需下载原始语料。建议使用带 Web Crypto、DecompressionStream 和 WebAssembly SIMD 的现代浏览器。网站使用 HTTPS，本地开发可运行 `python -m http.server 8000 --directory dist --bind 127.0.0.1` 并打开 `http://127.0.0.1:8000/#/corpus`。直接打开 `dist/index.html` 时，在「本地文件」选取 `dist/corpus` 的三个二进制文件，或执行 `npm run offline` 生成内嵌三个文件的 `philosophy-atlas-offline.html`。原句模式可另选本机的模型权重。

仓库已经提供全部浏览器资源。以下步骤只用于离线重建，需先运行 `npm ci`。从[固定模型版本](https://huggingface.co/jinaai/jina-embeddings-v5-text-nano-retrieval/tree/ac5d898c8d382b17167c33e5c8af644a3519b47d)取 `tokenizer.json`、`onnx/model_q4.onnx` 和 `onnx/model_q4.onnx_data`，将三个文件平放在仓库外的工作目录 `jina/` 下。原始索引在重建时下载到该工作目录，需遵守相应站点的访问与使用条件。若上游更新后移除旧版本，需用已有的匹配快照。

```sh
# 在项目根目录记录工程位置，再进入准备好的外部工作目录
ROOT="$PWD"
cd ../corpus-cache
python -m pip install numpy==2.3.5 onnxruntime==1.32.0 tokenizers==0.21.4 onnx==1.24.0
python "$ROOT/tools/corpus_queries.py"
python "$ROOT/tools/corpus_model.py"
python "$ROOT/tools/corpus.py"
JINA_WEIGHTS="$PWD/jina/model_q4.onnx_data" npm --prefix "$ROOT" test
```

`npm test` 在不联网时校验所有段落的映射、权限、向量指纹、中英文召回、分词、离线跳转、来源过滤和加载失败后的重试。设置 `JINA_WEIGHTS` 后还会用实际模型运行打包页面中的 WebAssembly 推理。请勿提交原始缓存或个人文本。

## 资料范围与出处

本版使用 [The Philosophy Web 的固定数据版本](https://github.com/MichaelMillerman/philosophyweb/blob/0ac88a2d3d4e27857c56c7545f6648a5930ab794/data.js)，保留来源索引，另行编写中文导读。来源数据按 [MIT 许可](data/philosophy-web-LICENSE.txt) 使用，版权声明随离线文件分发。

| 内容 | 来源数据 | 本版整理 |
| --- | --- | --- |
| 人物 | 234 位 | 逐一补全中文问题、介绍与阅读建议。原书目未列作品的 12 位人物使用见证和研究材料。另补入埃里希·弗洛姆。 |
| 书目 | 420 条 | 合并原有 35 条中的 33 条重合书目，另保留休谟《道德原则研究》和弗洛伊德《精神分析引论》。另补入弗洛姆的《爱的艺术》和柏拉图的《美诺篇》。 |
| 观点 | 757 项 | 原有 50 条精读中有 27 条合并到对应概念，另 23 条保留。再为 65 部作品补写相关观点，为 30 位作者增写 31 条。后续四轮添加 372 条、5 条、8 条和 39 条中文导读，原有序号不变。 |
| 人物关联 | 478 条 | 按影响、批评、回应分组。人物页用作双向阅读线索，原始方向与类别保存在数据文件中。 |

中文内容是学习导读。作品中的人物发言、后人转述、历史解释和思想实验须结合上下文阅读。书目年份可能指写作、讲授、首卷或编订时间。英文书目链接指向来源记录，原典、译本、学术导读等其他资料另标来源。书架之外的篇目在观点页列出。对于没有可靠章号的条目，保留作品层级的阅读线索。

## 开发与核验

使用 Node.js 20.18 或更新版本。在项目目录执行以下命令。

```sh
npm ci
npm test
npm run build
```

仓库随附向量文件，日常测试和构建无需 Python 或访问模型服务。若修改观点或议题后需要重新生成向量，可在本地 Python 3.12 环境安装 `numpy==2.3.5 onnxruntime==1.23.2 tokenizers==0.21.4 jieba==0.42.1`。从 [Xenova/bge-small-zh-v1.5](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/main) 下载 `onnx/model_quantized.onnx` 和 `tokenizer.json` 到同一目录，执行 `python tools/encode.py 模型目录`，再执行 `npm test`。脚本会检查下载文件的 SHA-256，分开居中词向量与句向量，使用共同的主成分投影把 512 维压到 128 维，最后量化成 8 位有符号整数。用户输入不参与建库。

构建产物为 `dist/index.html` 和 `dist/corpus/`。测试根据固定上游版本的摘要值比对人物标识、各自的原文书名、观点序列和人物关联，逐项检查中文名、标题与完整主张的检索结果，验证书目关联、筛选、翻页和论证方向，并用官方 `@argdown/core` 解析每个主张的导出文件。自动检查覆盖数据结构与交互，原文释义仍有待读者结合版本辨析。

| 文件 | 用途 |
| --- | --- |
| [data/catalog.json](data/catalog.json) | 人物、观点与作品。对应上游的书目和概念保存英文标签 original 与作者名下从零起计的 sourceIndex。人物的 webLine 指向固定文件中该条目的位置。 |
| [data/connections.json](data/connections.json) | 人物关系三元组，按起点、终点和关系类型存储。 |
| [data/debates.json](data/debates.json) | 争点、主张、近义表达、支持及质疑。 |
| [src/search.js](src/search.js) | 片段切分、候选召回、方向判断与 Argdown 导出。 |
| [src/reasoning.js](src/reasoning.js) | 识别必要条件、充分条件、归纳、迹象推断、因果、本质界定、价值判断及需核实的经验说法。 |
| [src/related.js](src/related.js) | 对读库以外的相关观点检索，按词语稀有程度、词义和文本位置排序。 |
| [src/argument.js](src/argument.js) | 原文分句、逻辑关系、隐含前提与证据检查。 |
| [src/interpret.js](src/interpret.js) | 保留清晰的原有匹配，补充语义候选并对齐分句。 |
| [src/semantic.js](src/semantic.js) | 本地编码与语义排序，使用 [向量索引](data/semantic.json)。 |
| [src/workbench.js](src/workbench.js) | 逻辑审查、语义搜索以及 [原典选段](data/passages.json)。 |
| [src/journal.js](src/journal.js) | 个人记录和备份。跨议题追问见 [questions.js](src/questions.js)。 |
| [src/app.js](src/app.js) | 浏览、导航、筛选和对读。 |
| [src/styles.css](src/styles.css) | 桌面与窄屏排版。 |

## 其他参考与素材

- [PhilParse](https://github.com/2theo2blau/philparse) 的句子角色和关系设计、[Aporia](https://github.com/SrikarChittemsetty/aporia) 的三类立场与原文出处、[Philosophical Search](https://github.com/gustavecortal/philosophical-search) 的选段检索、[fd-zhesi](https://github.com/FindDataTechnology/fd-zhesi) 的立场回顾。本项目独立实现本地流程。
- [BAAI/bge-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5) 与 [结巴分词](https://github.com/fxsjy/jieba) 用于生成词表和语义表示。详见[许可说明](data/semantic-licenses.txt)。
- 公开版本选段引自 [Project Gutenberg](https://www.gutenberg.org/)、[中国哲学书电子化计划](https://ctext.org/zh) 与[中国古典诗词集](https://github.com/chinese-poetry/chinese-poetry) 所录古籍，版本链接随选段列出。
- [简明西方哲学史大纲](https://github.com/xxsang/western-philosophy/tree/main/pages) 的时代、流派与人物索引。
- [Argdown](https://github.com/argdown/argdown/blob/main/examples/argdown-primer.argdown) 的论证标记格式与解析库。
- [Webis 立场感知重排](https://github.com/webis-de/argmining23-stance-aware-re-ranking/blob/main/stare/modules/stance_reranker.py) 的相关性与立场分开处理的思路。中文匹配规则在本地运行。

横幅为拉斐尔[《雅典学院》](https://commons.wikimedia.org/wiki/File:%22The_School_of_Athens%22_by_Raffaello_Sanzio_da_Urbino.jpg)公有领域复制图的局部。字型取自 Noto Serif CJK SC Bold，依 [SIL Open Font License 1.1](assets/font-license.txt) 分发。本项目代码沿用仓库的 [Apache 2.0 许可证](LICENSE)。
