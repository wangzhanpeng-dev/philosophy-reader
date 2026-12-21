"""Build the browser index from the pinned Philosophical Search snapshot.
No SEP or IEP body text is written. Do not commit the upstream cache.
"""
from collections import Counter
from pathlib import Path
import gzip
import hashlib
import json
import math
import re
import struct
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'dist/corpus'
SOURCES = 'https://raw.githubusercontent.com/gustavecortal/philosophical-search/49be7e7acaf2c474669840f63ad240960eb3a392/corpus/sources.json'
BASE = 'https://gustavecortal.com/philosophical-search/6205b1fe0719/'
COUNT = 145574
PUBLIC = {'wikipedia', 'wikisource', 'gutenberg', 'standard_ebooks'}
HASHES = {
    'bits.bin': '927c6696888795ea1ec0f654532c3ae8308268071db68569a104a832e6194306',
    'documents.json': '558e6e11f9a3db2725704f662b22eb0c07f9aad18c6c501b5cccbfa4751bee8d',
    'sources.json': 'ef889cc9fa7e7679285fffa44cdb785462eb860ea0f8251b694cd101b6694a98',
    'table.bin': '41a7db51057c6e6d692ce4b398b3dbdebacbd2209db75cdb14e837fe71621ed3',
    'text.bin': '49e9f81b3cc2979fc00b6e3c055fb34fda17a7018c349938653524a331abbd12',
}


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode()


def read(path):
    file = Path(path)
    if not file.exists():
        from urllib.request import urlopen
        with urlopen(SOURCES if path == 'sources.json' else BASE + path, timeout=120) as response:
            data = response.read()
        if path == 'sources.json':
            data = compact(json.loads(data))
        file.write_bytes(data)
    data = file.read_bytes()
    if path == 'sources.json':
        data = compact(json.loads(data))
    if hashlib.sha256(data).hexdigest() != HASHES[path]:
        raise ValueError(f'Unexpected source file: {path}')
    return data


def records(raw, table):
    for i, (doc, start, end, _, offset) in enumerate(table):
        stop = table[i + 1][4] if i + 1 < len(table) else len(raw)
        yield doc, start, end, json.loads(raw[offset:stop])


word_re = re.compile('[a-z]{3,28}')
ignore = set("""the and for that this his she her been have from him how about were will would
there all but also are then what when each these they than their such can not may which them into
has who was some had more our its one two first other being new any could those most however
does only what very even both because after out with through where further often also did see under
between over same its here while before made who well himself thus way use own much like whether
many such since though why used yet example according case never says part given above did these
only his way other etc now each where said another too his without could should still there""".split())


def words(text):
    return [w for w in word_re.findall(text.lower()) if w not in ignore]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sources = json.loads(read('sources.json'))
    docs = json.loads(read('documents.json'))
    ids = {d['id'] for d in docs}
    assert len(ids) == len(docs) == 6581
    for source in sources['documents']:
        if source['document_id'] not in ids:
            assert source['source'] == 'wikipedia'
            docs.append(dict(id=source['document_id'], source='wikipedia', title=source['title'],
                             author=source['author'], reading_url='https://en.wikipedia.org/w/index.php?oldid=' + str(source['revision'])))
    assert len(docs) == len({d['id'] for d in docs}) == 6586
    table = list(struct.iter_unpack('<HHHHI', read('table.bin')))
    bits = read('bits.bin')
    assert len(table) == COUNT and len(bits) == COUNT * 96
    assert [*dict.fromkeys(t[0] for t in table)] == list(range(6581))
    raw = read('text.bin')
    counts = Counter(t[0] for t in table)
    info = []
    for i, d in enumerate(docs):
        assert d['reading_url'].startswith('https://')
        info.append([d['id'], d['title'], d['author'], d['source'], d['reading_url'],
                     counts[i], d.get('translator', '')])

    # Store headings, not sentences, for navigation. The optional text.bin
    # reader uses the upstream byte offsets, without any per-query requests.
    sections = {}
    locations = bytearray()
    previews = {}
    df = Counter()
    for i, (doc, start, end, item) in enumerate(records(raw, table)):
        d = docs[doc]
        path = tuple(item.get('section', []))
        url = item.get('url', '')
        if url:
            assert url.startswith('https://') and urlsplit(url).netloc == urlsplit(d['reading_url']).netloc
        key = (doc, path, url)
        which = sections.setdefault(key, len(sections))
        locations.extend(struct.pack('<HHHII', doc, start, end, table[i][4], which))
        if d['source'] in PUBLIC:
            assert sources['permissions'][d['source']]['redistribution'] == 'yes'
            text = ' '.join(item['text'].split())
            previews[i] = text if len(text) <= 280 else text[:280].rsplit(' ', 1)[0] + '…'
        df.update(set(words(item['text'])))
    print('Headings', len(sections), 'previews', len(previews), flush=True)
    # A small unordered term index for English retrieval / query expansion.
    # No positions, n-grams or text fragments are stored for restricted sources.
    dictionary = sorted((w for w in df if df[w] >= 5), key=lambda w: (-df[w], w))[:65535]
    number = {w: i+1 for i, w in enumerate(dictionary)}
    idf = {w: math.log(COUNT / df[w]) for w in dictionary}
    keywords = bytearray()
    for _, _, _, item in records(raw, table):
        tf = Counter(w for w in words(item['text']) if w in number)
        top = sorted(tf, key=lambda w: (-(1 + math.log(tf[w])) * idf[w], w))[:10]
        terms = sorted(number[w] for w in top)
        keywords.extend(struct.pack('<10H', *(terms + [0] * (10 - len(terms)))))
    sections = [[path, url] for _, path, url in sections]
    keys = json.loads(Path('queries.json').read_bytes())
    vectors = Path('queries.bin').read_bytes()
    assert len(vectors) == len(keys) * 768
    meta = compact(dict(docs=info, sections=sections, words=dictionary, keys=keys))
    payload = struct.pack('<I', len(meta)) + meta + locations + keywords + vectors
    (OUT / 'index.bin').write_bytes(bits + gzip.compress(payload, compresslevel=6, mtime=0))
    (OUT / 'excerpts.bin').write_bytes(gzip.compress(compact(previews), compresslevel=6, mtime=0))
    print('Index and excerpts ready,', len(keys), 'query vectors')


if __name__ == '__main__':
    main()
