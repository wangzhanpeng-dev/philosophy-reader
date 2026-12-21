"""Bake multilingual Jina query anchors. Run from the pinned corpus cache (see README)."""
import json
import hashlib
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path('jina')
HASHES = {
    'tokenizer.json': '98d4a1d32152d6cedf85b5e88f3b205106dca1fe72aaab34e0ac13c238421069',
    'model_q4.onnx': 'a44811eb61f90bfcc24720c04e774ce9f5dc1d1539fe32a814aa40b16efbaa1f',
    'model_q4.onnx_data': '6f63e71508c585ac8221f0d6a3c1afd3200ab2952cbd08421e10e9aa1f9e7c46',
}


def check_files():
    for name, digest in HASHES.items():
        if hashlib.sha256((CACHE / name).read_bytes()).hexdigest() != digest:
            raise ValueError('Unexpected Jina file: ' + name)


# Additional access points for questions that don't name a philosopher.
CONCEPTS = """自由意志与决定论|自由意志|决定论|free will|determinism
美德能否通过教育获得|美德|德性|virtue
爱、尊重与占有|爱情|恋爱|占有欲|爱一个人|romantic love
恋爱的生理机制和情感体验|多巴胺|荷尔蒙|激素|生物本能
自我牺牲与利他主义|舍己救人|利他|自我牺牲|altruism
人为什么总有新的欲望，得不到满足？|欲望|不满足|知足|不知足|desire
财富、财产和人的幸福|财富|金钱|挣钱|财产|wealth
幸福和快乐是否相同|幸福|快乐|happiness|pleasure
人应当怎样面对死亡|死亡|生死|death
人生的意义从哪里来|生命的意义|人生意义|人生的意义|活着的意义|meaning of life
如何认识你自己|认识自己|自我认识|自我认知|self-knowledge
婚姻与家庭的伦理|婚姻|结婚|marriage
友谊的本质|友谊|友情|friendship
知识与真信念的区别|知识|认识论|knowledge|epistemology
意识和物质的关系|意识|心身问题|心灵哲学|consciousness
人工智能有意识吗？|人工智能|机器思考|artificial intelligence
人的行为受无意识驱动吗|无意识|潜意识|精神分析|psychoanalysis
道德判断来自情感还是理性|道德判断|道德情感|道德基础|moral judgement
说谎是否合乎道德|说谎|谎言|撒谎|lying
正义与公平的关系|正义|公平|justice
国家与个人自由的界限|自由|自由主义|liberty|freedom
权力如何塑造人的行为|权力|规训|支配|power
人性本善还是本恶|人性|性善|性恶|human nature
惩罚与道德责任|惩罚|刑罚|道德责任|punishment
什么是真理|真理|truth
艺术与美的关系|艺术|美学|审美|beauty
时间的本质|时间|time
因果关系如何可能|因果|因果律|因果性|causality
上帝存在吗|上帝|神的存在|god
人为什么会感到孤独|孤独|寂寞|loneliness
语言和意义的关系|语言|语义|language
资本主义下的劳动异化|异化|资本主义|alienation
存在主义与荒诞|存在主义|荒诞|existentialism
现象学与意向性|现象学|意向性|phenomenology
功利主义的最大幸福原则|功利主义|效用主义|utilitarianism
康德的绝对命令|绝对命令|定言令式|categorical imperative
个人同一性与记忆|同一性|个人身份|personal identity
恶与苦难的问题|苦难|恶的问题|problem of evil
什么是实在|实在|现实|reality
伦理学的基本问题|伦理|道德|ethics|morality
宗教信仰与理性|宗教|信仰|religion
生命与存在|生命|存在|being
怀疑主义如何挑战知识|怀疑主义|怀疑论|skepticism
情绪与理性|情绪|情感|理性|emotion
社会契约论|社会契约|social contract
痛苦与欲望|痛苦|烦恼|suffering
同情与共情|同情|同理心|共情|empathy
身体与性别|性别|女性主义|女权主义|gender
有意识的机器是否理解语言|中文房间|图灵测试|chinese room
伦理学中的善与恶|善恶|善与恶|good and evil
人的尊严与自主|尊严|自主性|dignity
政治权威与服从|服从|忠诚|权威|obedience
什么是哲学|哲学|philosophy"""


def queries():
    data = ROOT / 'data'
    catalog = json.loads((data / 'catalog.json').read_bytes())
    topics = json.loads((data / 'debates.json').read_bytes())
    for topic in topics:
        yield 't:' + topic['id'], topic['question'], []
        for i, side in enumerate(topic['positions']):
            yield f't:{topic["id"]}:{i}', side['claim'], []
    for view in catalog['views']:
        yield 'v:' + view['id'], view['title'] + '。' + view['claim'], []
    for person in catalog['people']:
        yield 'p:' + person['id'], person['latin'] + ' philosophy', []
    for book in catalog['books']:
        yield 'b:' + book['id'], book.get('original') or book['title'], []
    for i, row in enumerate(CONCEPTS.splitlines()):
        prompt, *terms = row.split('|')
        yield f'c:{i}', prompt, terms


def main():
    check_files()
    tokenizer = Tokenizer.from_file(str(CACHE / 'tokenizer.json'))
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(CACHE / 'model_q4.onnx'), opts,
                                   providers=['CPUExecutionProvider'])
    keys = []
    with open('queries.bin', 'wb') as output:
        for key, query, terms in queries():
            ids = np.array([tokenizer.encode('Query: ' + query).ids], dtype=np.int64)
            args = {'input_ids': ids, 'attention_mask': np.ones_like(ids)}
            vec = session.run(['last_hidden_state'], args)[0][0, -1]
            output.write(np.round(vec * (127 / np.abs(vec).max())).astype('i1').tobytes())
            keys.append([key, query, terms] if terms else key)
            if len(keys) % 500 == 0:
                print(len(keys), flush=True)
    Path('queries.json').write_text(json.dumps(keys, ensure_ascii=False))
    print('Query vectors:', len(keys))


if __name__ == '__main__':
    main()
