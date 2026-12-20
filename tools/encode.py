"""Build the compact, offline Chinese vectors. No private input is used.

Usage: python tools/encode.py /path/to/local/model-directory
See README for pinned model files, provenance and build dependencies.
"""
import base64
import hashlib
import json
from pathlib import Path
import re
import sys

import jieba
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path(__file__).resolve().parent.parent / "data"
models = Path(sys.argv[1])
for name, expected in [
    ("model_quantized.onnx", "15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc"),
    ("tokenizer.json", "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26"),
]:
    if hashlib.sha256((models / name).read_bytes()).hexdigest() != expected:
        raise ValueError("Check the published bge-small-zh-v1.5 file: " + name)

views = json.loads((root / "catalog.json").read_text())["views"]
topics = json.loads((root / "debates.json").read_text())
sentences = {v["id"]: v["title"] + "。" + v["claim"] for v in views}
for t in topics:
    for i, p in enumerate(t["positions"]):
        sentences[f'{t["id"]}/{i}'] = p["claim"]

# A static Chinese token encoder distilled from the same model as the corpus.
# Include common everyday words even if their exact spelling is not in a book.
jieba.dt.tmp_dir = str(models.resolve())
vocabulary = set()
for s in [*sentences.values(), *(v["reason"] for v in views),
          *(t["question"] for t in topics),
          *(s for t in topics for p in t["positions"] for s in p["phrases"])]:
    vocabulary.update(w for w in jieba.cut(s, HMM=False) if re.fullmatch(r"[一-鿿]{2,6}", w))
    vocabulary.update(re.findall(r"[一-鿿]", s))
vocabulary.update(w for w, n in jieba.dt.FREQ.items() if n >= 1300
                  and re.fullmatch(r"[一-鿿]{2,4}", w))
vocabulary.update("""涨薪 奖金 买房 换车 存款 加薪 赚够 暴富 赚钱 贪心 得寸进尺 贪得无厌 欲壑难填 不知足 追逐 奢望 空虚 空落落 厌倦 厌烦 厌倦感 无聊 空洞 乏味 无趣 平淡 满足感 充实 幸福感 愉悦 快感 开心 高兴 快乐 快乐感 迷茫 迷失 茫然 碌碌无为 活着 活法 身不由己 做主 注定 命中注定 宿命 天注定 逃脱 想法 看法 抉择 后悔 人生 自己 别人 目光 看法 讨好 眼光 评价 点赞 羡慕 攀比 从众 跟风 模仿 照搬 流行 随大流 认可 认同 期许 同事 上司 老板 指令 服从 背锅 职责 拒绝 指责 监控 摄像头 偷看 盯着 无人 规矩 顺从 批评 反驳 异议 投票 多数人 沉默 观点 赞同 无知 否定 辩论 反例 验证 亲眼 可靠 见识 相信 天赋 天性 善心 善意 善良 同理心 自私 利己 无私 同情 品德 美德 助人 伤害 欺骗 欢乐 痛楚 疼痛 难过 悲伤 恐惧 害怕 怕死 去世 离去 生死 因果 心智 灵魂 心灵 肉体 躯体 大脑 意志 焦虑 意识 潜意识 念头 情绪 心情 冲动 理性 感性 决策 感受 交往 暧昧 情侣 恋爱 结婚 陪伴 心动 初恋 喜新厌旧 厌倦 新鲜感 心跳 爱意 爱情 离婚 伴侣 爱人 热恋 恋人 感情 荷尔蒙 荷尔蒙 多巴胺 好感 相爱 爱慕 迷恋 追求 控制欲 占有欲 独占 霸占 占有 婚姻 私人空间 界限 隐私 亲密 承诺 信任 相处 付出 言行 兑现 了解 相貌 美貌 漂亮 物质 金钱 经济 收入 收获 繁衍 繁殖 延续 基因 本能 思考 机器人 聊天 模型 算法 程序 电脑 人工智能 机器 推理 背诵 答题 理解 人格 灵性 经验 务实 实践 真理 公平 公正 平等 贫富 穷人 弱者 弱势 自律 身份 劳动 打工 职场 加班 异化 束缚 限制 压迫 反抗 反思 判断 论证 逻辑 独处 孤独 孤单 孤寂 寂寞 疏离 嫉妒 漠然 人际关系 回报 归属感 自我 怀疑 自省 存在感 自由意志 没意思 没意义 意义感""".split())
words = sorted(vocabulary)
texts = words + list(sentences.values())
tokenizer = Tokenizer.from_file(str(models / "tokenizer.json"))
tokenizer.enable_truncation(max_length=128)
tokenizer.enable_padding()
opts = ort.SessionOptions()
opts.intra_op_num_threads = 2
session = ort.InferenceSession(str(models / "model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
print(f"{len(words)} terms and {len(sentences)} sentences", flush=True)
vectors = np.zeros((len(texts), 512), dtype=np.float32)
order = sorted(range(len(texts)), key=lambda i: len(texts[i]))
for k in range(0, len(order), 48):
    rows = order[k:k + 48]
    batch = tokenizer.encode_batch([texts[j] for j in rows])
    data = {name: np.asarray([getattr(x, attr) for x in batch], dtype=np.int64)
            for name, attr in (("input_ids", "ids"), ("attention_mask", "attention_mask"),
                               ("token_type_ids", "type_ids"))}
    vectors[rows] = session.run(None, data)[0][:, 0, :]


def normalize(arr):
    return arr / np.maximum(np.linalg.norm(arr, axis=1, keepdims=True), 1e-8)


# Remove the common offset for single terms and long statements separately.
# Fit the same orthogonal projection for the two sets, then quantize to int8.
vectors = normalize(vectors)
for section in (vectors[:len(words)], vectors[len(words):]):
    section -= section.mean(axis=0)
vectors = normalize(vectors)
_, basis = np.linalg.eigh(vectors.T @ vectors)
dims = 128
reduced = normalize(vectors @ basis[:, -dims:])
quant = np.rint(np.clip(reduced * 340, -127, 127)).astype("i1")
data = {"model": "BAAI/bge-small-zh-v1.5", "dims": dims, "words": words, "ids": list(sentences),
        "vectors": base64.b64encode(quant.tobytes()).decode("ascii")}
(root / "semantic.json").write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + "\n")
