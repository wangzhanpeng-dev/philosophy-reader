from html import escape
from pathlib import Path
import json

ROOT = Path(__file__).parent
OUTPUT = ROOT / 'dist'
people = json.loads((ROOT / 'content/people.json').read_text())
explore = json.loads((ROOT / 'content/explore.json').read_text())
deep_reading = json.loads((ROOT / 'content/deep_reading.json').read_text())
comparisons = json.loads((ROOT / 'content/comparisons.json').read_text())
person_by_id = {person['id']: person for person in people}
book_by_id = {book['id']: (person, book) for person in people for book in person['books']}
concept_by_id = {(person['id'], concept['id']): concept for person in people for concept in person['concepts']}

for question in comparisons:
    if len(question['positions']) != 2:
        raise ValueError(f"Expected two positions for {question['id']}")
    for position in question['positions']:
        for ref, *_ in position['supporting'] + position['challenging']:
            if tuple(ref.split('/')) not in concept_by_id:
                raise ValueError(f"Unknown concept {ref} in {question['id']}")
comparison_data = escape(json.dumps(comparisons, ensure_ascii=False, separators=(',', ':')), quote=False)

def e(value):
    return escape(str(value), quote=True)

def get_image(person_id):
    path = OUTPUT / 'assets' / f'{person_id}.webp'
    if person_id in {'freud', 'lacan', 'sartre', 'plato', 'aristotle', 'descartes', 'hume', 'kant', 'marx'} and path.is_file():
        return f'<img src="assets/{e(person_id)}.webp" alt="" loading="lazy">'
    return ''

def type_control(group):
    return f'''<details class="type-control enhanced-only">
        <summary aria-label="调整正文字号" title="调整正文字号"><span aria-hidden="true">A<span>a</span></span></summary>
        <fieldset class="type-options"><legend>正文字号</legend>
          <label><input type="radio" name="{group}" value="normal" checked>标准</label>
          <label><input type="radio" name="{group}" value="large">较大</label>
          <label><input type="radio" name="{group}" value="largest">大字</label>
        </fieldset>
      </details>'''

def person_card(person):
    search = ' '.join([
        person['name'], person['latin'], person['dates'], person['era'], person['tradition'], person['question'],
        *person.get('aliases', []),
        *(concept['title'] for concept in person['concepts']),
        *(book['title'] for book in person['books']),
        *(lesson['title'] for lesson in deep_reading['lessons'] if lesson['person'] == person['id'])
    ]).lower()
    return f'''
      <a class="person-card" href="#person-{e(person['id'])}" data-person="{e(person['id'])}"
         data-era="{e(person['era'])}" data-tradition="{e(person['tradition'])}" data-search="{e(search)}" data-open-profile>
        <div class="card-eyebrow"><span>{e(person['tradition'])}</span><span>{e(person['dates'])}</span></div>
        <div class="card-name"><h3>{e(person['name'])}</h3><span class="person-latin" lang="en">{e(person['latin'])}</span></div>
        <p>{e(person['question'])}</p>
        <span class="card-meta">{len(person['concepts'])} 个观点 · {len(person['books'])} 本书</span>
      </a>'''

def concept_card(person, concept):
    return f'''
          <details class="concept" id="concept-{e(person['id'])}-{e(concept['id'])}">
            <summary><span>{e(concept['title'])}</span><i class="toggle-mark" aria-hidden="true"></i></summary>
            <div class="concept-body">
              <p class="concept-claim">{e(concept['claim'])}</p>
              <p>{e(concept['reason'])}</p>
              <p><strong>继续追问</strong> {e(concept['boundary'])}</p>
              <p class="passage"><span>原著线索</span> {e(concept['passage'])}</p>
            </div>
          </details>'''

def profile_book(book):
    stops = ''.join(
        f'<li><strong>{e(stop["where"])}</strong><p>{e(stop["task"])}</p></li>'
        for stop in deep_reading['book_plans'][book['id']]
    )
    resource = deep_reading.get('book_resources', {}).get(book['id'])
    resource_link = (
        f'<a class="inline-link" href="{e(resource["url"])}">{e(resource["label"])}</a>'
        if resource else ''
    )
    return f'''
          <article class="profile-book" id="book-{e(book['id'])}" tabindex="-1">
            <div class="book-heading"><div><h4>《{e(book['title'])}》</h4>
              <p>{e(book['author'])} · {e(book['date'])}</p></div><span class="level">{e(book['level'])}</span></div>
            <p>{e(book['why'])}</p>
            <p><strong>从这里开始</strong> {e(book['start'])}</p>
            <p><strong>读后想一想</strong> {e(book['ask'])}</p>
            <details class="reading-plan">
              <summary><span>分步阅读顺序</span><i class="toggle-mark" aria-hidden="true"></i></summary>
              <ol>{stops}</ol>{resource_link}
            </details>
          </article>'''

def lesson_detail(lesson):
    steps = ''.join(
        f'<li><strong>{e(step["title"])}</strong><p>{e(step["text"])}</p></li>'
        for step in lesson['steps']
    )
    concept = concept_by_id[(lesson['person'], lesson['concept'])]
    _, book = book_by_id[lesson['book']]
    resource = lesson.get('resource') or deep_reading['book_resources'][lesson['book']]
    return f'''
          <details class="lesson" id="lesson-{e(lesson['id'])}">
            <summary><span>{e(lesson['title'])}</span><i class="toggle-mark" aria-hidden="true"></i></summary>
            <div class="lesson-body">
              <p class="lesson-location">《{e(book['title'])}》 · {e(lesson['locator'])}</p>
              <p>{e(lesson['aim'])}</p>
              <h4>跟着论证读</h4>
              <ol class="argument-steps">{steps}</ol>
              <p class="lesson-challenge"><strong>值得追问</strong> {e(lesson['challenge'])}</p>
              <p>{e(lesson['discussion'])}</p>
              <div class="lesson-check"><strong>试着回答</strong><p>{e(lesson['check'])}</p>
                <details><summary>查看参考思路</summary><p>{e(lesson['answer'])}</p></details>
              </div>
              <div class="voice-links lesson-links">
                <a href="#concept-{e(lesson['person'])}-{e(lesson['concept'])}" data-open-profile>相关观点 · {e(concept['title'])}</a>
                <a href="#book-{e(lesson['book'])}" data-open-profile>书籍导读 · 《{e(book['title'])}》</a>
                <a href="{e(resource['url'])}">{e(resource['label'])}</a>
              </div>
            </div>
          </details>'''

def lesson_index_card(lesson):
    person = person_by_id[lesson['person']]
    _, book = book_by_id[lesson['book']]
    return f'''
      <a class="reading-card" href="#lesson-{e(lesson['id'])}" data-open-profile>
        <span>{e(person['name'])} · 《{e(book['title'])}》</span>
        <strong>{e(lesson['title'])}</strong>
        <small>{e(lesson['locator'])}</small>
      </a>'''

def featured_card(lesson):
    person = person_by_id[lesson['person']]
    _, book = book_by_id[lesson['book']]
    return f'''
      <a class="feature-card" href="#lesson-{e(lesson['id'])}" data-open-profile>
        <span class="feature-portrait">{get_image(person['id'])}</span>
        <div class="feature-copy"><p class="feature-author">{e(person['name'])}</p>
          <h3>{e(lesson['title'])}</h3><p class="feature-book">《{e(book['title'])}》</p>
        </div>
      </a>'''

def profile(person):
    concepts = ''.join(concept_card(person, concept) for concept in person['concepts'])
    books = ''.join(profile_book(book) for book in person['books'])
    lessons = ''.join(
        lesson_detail(lesson) for lesson in deep_reading['lessons']
        if lesson['person'] == person['id']
    )
    sources = ''.join(f'<li><a href="{e(source["url"])}">{e(source["title"])}</a></li>' for source in person['sources'])
    img = get_image(person['id'])
    return f'''
      <article class="person-sheet" id="person-{e(person['id'])}" aria-labelledby="person-title-{e(person['id'])}">
        <header class="profile-header{' has-portrait' if img else ''}">
          <div class="profile-heading"><p class="eyebrow">{e(person['era'])} · {e(person['tradition'])}</p>
            <h2 id="person-title-{e(person['id'])}" tabindex="-1">{e(person['name'])}</h2>
            <p class="profile-latin" lang="en">{e(person['latin'])} <span>{e(person['dates'])}</span></p>
            <p class="profile-question">{e(person['question'])}</p>
          </div>{f'<div class="profile-portrait">{img}</div>' if img else ''}
        </header>
        <p class="profile-overview">{e(person['overview'])}</p>
        <nav class="profile-jumps" aria-label="{e(person['name'])}的导读目录">
          <a href="#concepts-title-{e(person['id'])}" data-open-profile>主要观点</a>
          <a href="#lessons-title-{e(person['id'])}" data-open-profile>原著精读</a>
          <a href="#books-title-{e(person['id'])}" data-open-profile>原著与阅读</a>
        </nav>
        <section class="profile-section" aria-labelledby="concepts-title-{e(person['id'])}">
          <div class="profile-section-heading"><h3 id="concepts-title-{e(person['id'])}">主要观点</h3><p>点开每个观点，继续看理由与争议。</p></div>
          <div class="concept-list">{concepts}</div>
        </section>
        <section class="profile-section" aria-labelledby="lessons-title-{e(person['id'])}">
          <div class="profile-section-heading"><h3 id="lessons-title-{e(person['id'])}">原著精读</h3><p>沿着原著中的例子，逐步理解论证。</p></div>
          <div class="lesson-list">{lessons}</div>
        </section>
        <section class="profile-section" aria-labelledby="books-title-{e(person['id'])}">
          <div class="profile-section-heading"><h3 id="books-title-{e(person['id'])}">原著与阅读</h3><p>每本书都有起读位置和阅读问题。</p></div>
          <div class="profile-book-list">{books}</div>
        </section>
        <section class="source-section"><h3>参考资料</h3><ul>{sources}</ul></section>
      </article>'''

def topic(topic):
    voices = []
    for person_id, concept_id, book_id, summary in topic['voices']:
        person = person_by_id[person_id]
        concept = concept_by_id[(person_id, concept_id)]
        _, book = book_by_id[book_id]
        voices.append(f'''<div class="voice"><h4>{e(person['name'])}</h4><p>{e(summary)}</p>
          <div class="voice-links"><a href="#concept-{e(person_id)}-{e(concept_id)}" data-open-profile>{e(concept['title'])}</a>
          <a href="#book-{e(book_id)}" data-open-profile>《{e(book['title'])}》</a></div></div>''')
    return f'''
      <details class="topic-card" id="topic-{e(topic['id'])}">
        <summary><span><small>{e(topic['field'])}</small><strong>{e(topic['title'])}</strong></span><i class="toggle-mark" aria-hidden="true"></i></summary>
        <div class="topic-body"><p>{e(topic['intro'])}</p><div class="voices">{''.join(voices)}</div>
          <p class="exercise"><strong>试着想一想</strong> {e(topic['exercise'])}</p></div>
      </details>'''

def library_book(person, book):
    searchable = ' '.join((person['name'], person['latin'], *person.get('aliases', []),
                           book['title'], book['author'], book['why'])).lower()
    return f'''
      <a class="library-book" href="#book-{e(book['id'])}" data-open-profile data-level="{e(book['level'])}" data-search="{e(searchable)}">
        <div class="book-meta"><span>{e(book['level'])}</span><span>{e(book['date'])}</span></div>
        <h3>《{e(book['title'])}》</h3>
        <p class="book-author">{e(book['author'])} · {e(book['kind'])}</p>
        <p class="book-reason">{e(book['why'])}</p>
      </a>'''

def route(route):
    steps = []
    for person_id, book_id, text in route['steps']:
        person = person_by_id[person_id]
        _, book = book_by_id[book_id]
        steps.append(f'''<li><div><a href="#book-{e(book_id)}" data-open-profile>{e(person['name'])} · 《{e(book['title'])}》</a>
          <p>{e(text)}</p></div></li>''')
    topic_title = next(t['title'] for t in explore['topics'] if t['id'] == route['topic'])
    return f'''
      <details class="route-card" id="route-{e(route['id'])}">
        <summary><span><small>{e(route['level'])}</small><strong>{e(route['title'])}</strong><span>{e(route['intro'])}</span></span><i class="toggle-mark" aria-hidden="true"></i></summary>
        <div class="route-body"><ol>{''.join(steps)}</ol>
          <p class="exercise"><strong>读完以后</strong> {e(route['exercise'])}</p>
          <a class="inline-link" href="#topic-{e(route['topic'])}" data-open-topic>一起读这个问题 · {e(topic_title)}</a>
        </div>
      </details>'''

cards = ''.join(person_card(p) for p in people)
profiles = ''.join(profile(p) for p in people)
topics = ''.join(topic(t) for t in explore['topics'])
routes = ''.join(route(r) for r in explore['routes'])
books = ''.join(library_book(person, book) for person in people for book in person['books'])
featured_lessons = [lesson for lesson in deep_reading['lessons'] if lesson['person'] in {'freud', 'lacan', 'sartre'}]
other_lessons = [lesson for lesson in deep_reading['lessons'] if lesson['person'] not in {'freud', 'lacan', 'sartre'}]
featured_lesson_cards = ''.join(lesson_index_card(lesson) for lesson in featured_lessons)
other_lesson_cards = ''.join(lesson_index_card(lesson) for lesson in other_lessons)
lesson_by_id = {lesson['id']: lesson for lesson in deep_reading['lessons']}
spotlight = ''.join(featured_card(lesson_by_id[key]) for key in ('freud-resistance', 'lacan-mirror', 'sartre-choice'))
count_concepts = sum(len(person['concepts']) for person in people)
count_books = sum(len(person['books']) for person in people)
html = f'''<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#f7f7f5" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#181819" media="(prefers-color-scheme: dark)">
  <meta name="description" content="从人物、哲学问题和原著进入思想读本。阅读哲学家的主要观点、比较不同论证，并找到适合开始的书。">
  <title>思想读本 · 从一个问题开始读哲学</title>
  <link rel="icon" href="assets/reader-icon.png" type="image/png">
  <link rel="preload" as="font" href="assets/song-bold.woff" type="font/woff" crossorigin>
  <link rel="stylesheet" href="styles.css">
  <script src="reader.js" defer></script>
  <script src="text-compare.js" defer></script>
</head>
<body id="top">
  <a class="skip-link" href="#main">跳到正文</a>
  <header class="masthead"><div class="shell masthead-inner">
    <a class="brand" href="#top"><span class="brand-mark"><i class="book-icon" aria-hidden="true"></i></span><span>思想读本</span></a>
    <nav class="main-nav" aria-label="网站导航">
      <a href="#top">导览</a><a href="#compare" aria-label="文本对读"><span class="nav-long">文本</span>对读</a><a href="#people">思想家</a><a href="#topics" aria-label="哲学问题"><span class="nav-long">哲学</span>问题</a><a href="#reading" aria-label="原著精读"><span class="nav-long">原著</span>精读</a><a href="#library">书库</a><a href="#routes" aria-label="阅读路线"><span class="nav-long">阅读</span>路线</a>
    </nav>
    {type_control('text-size')}
  </div></header>

  <main id="main">
    <section class="shell hero" aria-labelledby="welcome-title">
      <figure class="hero-art"><img src="assets/library-cover.webp" width="1300" height="867" fetchpriority="high" alt="摊开的旧书、古典雕像与藏书室组成的版画"></figure>
      <div class="hero-copy">
        <p class="hero-count">{len(people)} 位思想家 <span>·</span> {count_concepts} 个观点 <span>·</span> {count_books} 本书</p>
        <h1 id="welcome-title">从一个问题<br>开始读哲学</h1>
        <p class="hero-intro">自由意味着什么？欲望从哪里来？<br>带着自己的问题，读思想家的回答。</p>
        <div class="hero-actions"><a class="primary-action" href="#topics">从问题读起</a><a class="text-action" href="#library">浏览书库</a></div>
      </div>
    </section>

    <section class="shell spotlight" aria-labelledby="spotlight-title">
      <div class="section-heading"><div><p class="kicker">专题选读</p><h2 id="spotlight-title">欲望、他者与选择</h2></div>
        <a class="section-link" href="#reading">全部精读</a></div>
      <div class="feature-grid">{spotlight}</div>
    </section>

    <section id="compare" class="shell chapter compare-chapter" aria-labelledby="compare-title">
      <div class="section-heading"><div><h2 id="compare-title">文本对读</h2>
        <p class="section-intro">输入一段话，看看哪些哲学论证能支持它，哪些会提出异议。</p></div></div>
      <form id="compare-form" class="compare-form" autocomplete="off" hidden>
        <label for="compare-input">你的文本</label>
        <textarea id="compare-input" rows="4" placeholder="粘贴一段文章，或写下自己的判断。" aria-describedby="compare-privacy compare-status"></textarea>
        <div class="compare-examples"><span>试读一句</span>
          <button type="button" data-example="知识的内容来自感官经验。">知识与经验</button>
          <button type="button" data-example="人并不总能看清自己行动的动机。">自我与动机</button>
          <button type="button" data-example="即使受到环境限制，人仍然可以选择怎样回应。">处境与选择</button>
          <button type="button" data-example="人天生就有向善的萌芽，需要慢慢培养。">人性与教化</button>
        </div>
        <div class="compare-actions"><button type="submit" class="compare-submit">检索观点</button>
          <button type="reset" class="compare-clear" hidden>清空</button>
          <p id="compare-privacy">文字只在当前浏览器中处理。</p></div>
      </form>
      <noscript><p>请开启 JavaScript 以使用本地检索，也可直接浏览<a class="inline-link" href="#topics">哲学问题</a>。</p></noscript>
      <p id="compare-status" class="compare-status" role="status" aria-live="polite"></p>
      <div id="compare-results" class="compare-results" hidden>
        <div id="compare-picker" hidden><label for="compare-segment">选择对读片段</label><div class="compare-select-wrap"><select id="compare-segment"></select></div></div>
        <div id="compare-detail"></div>
      </div>
      <template id="compare-data">{comparison_data}</template>
    </section>

    <section id="people" class="shell chapter people-chapter" aria-labelledby="people-title">
      <div class="section-heading"><div><h2 id="people-title">思想家</h2><p class="section-intro">从一个人的核心问题出发，找到他的观点与原著。</p></div></div>
      <div class="people-controls enhanced-only">
        <div class="search-wrap"><label for="people-search">搜索人物、观点或书名</label><div class="search-field"><span class="search-icon" aria-hidden="true"></span><input id="people-search" type="search" placeholder="例如：无意识、自由、理想国" autocomplete="off"></div></div>
        <fieldset class="filter-group"><legend>选择时期或领域</legend><div class="filter-buttons" aria-label="人物筛选">
          <button type="button" data-person-filter="全部" aria-pressed="true">全部</button>
          <button type="button" data-person-filter="古典" aria-pressed="false">古典</button>
          <button type="button" data-person-filter="近代" aria-pressed="false">近代</button>
          <button type="button" data-person-filter="现代" aria-pressed="false">现代</button>
          <button type="button" data-person-filter="精神分析" aria-pressed="false">精神分析</button>
        </div></fieldset>
      </div>
      <p class="result-count enhanced-only" id="people-count" role="status" aria-live="polite"></p>
      <div class="people-grid">{cards}</div>
      <p class="empty-state enhanced-only" id="people-empty" hidden>没有找到相关人物。试试其他关键词或选择全部时期。</p>
    </section>

    <section id="topics" class="topics-chapter" aria-labelledby="topics-title"><div class="shell">
      <div class="section-heading"><div><h2 id="topics-title">哲学问题</h2><p class="section-intro">把几位思想家的回答放在一起，看看他们从哪一步开始分歧。</p></div><span class="section-meta">{len(explore['topics'])} 个问题</span></div>
      <div class="topic-list">{topics}</div>
    </div></section>

    <section id="reading" class="shell chapter reading-chapter" aria-labelledby="reading-title">
      <div class="section-heading"><div><h2 id="reading-title">原著精读</h2>
        <p class="section-intro">从原著里的一段话、一个例子开始，跟着作者一步步推理。</p></div>
        <span class="section-meta">{len(deep_reading['lessons'])} 篇精读</span></div>
      <div class="reading-grid">{featured_lesson_cards}</div>
      <details class="reading-more"><summary><span>查看其他思想家的精读</span><i class="toggle-mark" aria-hidden="true"></i></summary>
        <div class="reading-grid">{other_lesson_cards}</div></details>
    </section>

    <section id="library" class="shell chapter library-chapter" aria-labelledby="library-title">
      <div class="section-heading"><div><h2 id="library-title">书库</h2><p class="section-intro">选一本好奇的书，看看从哪一章开始、读时值得追问什么。</p></div></div>
      <div class="library-controls enhanced-only">
        <div class="search-wrap"><label for="book-search">搜索书名或作者</label><div class="search-field"><span class="search-icon" aria-hidden="true"></span><input id="book-search" type="search" placeholder="例如：庄子、第二性" autocomplete="off"></div></div>
        <fieldset class="filter-group"><legend>按阅读难度筛选</legend><div class="filter-buttons" aria-label="书籍筛选">
          <button type="button" data-book-filter="全部" aria-pressed="true">全部</button><button type="button" data-book-filter="起步" aria-pressed="false">起步</button><button type="button" data-book-filter="进阶" aria-pressed="false">进阶</button><button type="button" data-book-filter="深读" aria-pressed="false">深读</button>
        </div></fieldset>
      </div>
      <p class="result-count enhanced-only" id="book-count" role="status" aria-live="polite"></p>
      <div class="book-grid">{books}</div>
      <p class="empty-state enhanced-only" id="book-empty" hidden>没有找到相关书籍。试试其他关键词或选择全部难度。</p>
      <div class="load-more-wrap enhanced-only"><button class="outline-action" type="button" id="show-books" hidden>显示全部书籍</button></div>
    </section>

    <section id="routes" class="routes-chapter" aria-labelledby="routes-title"><div class="shell routes-grid">
      <div class="route-intro"><h2 id="routes-title">阅读路线</h2><p>跟着一个问题，把几本书连起来读。每一步都可以作为起点。</p></div>
      <div class="route-list">{routes}</div>
    </div></section>

    <section id="profiles" class="profile-bank shell" aria-label="思想家详细导读">{profiles}</section>
  </main>

  <footer><div class="shell footer-inner"><a class="footer-brand" href="#top"><i class="book-icon" aria-hidden="true"></i>思想读本</a>
    <div class="footer-side"><details class="credits"><summary>图像与字型出处</summary><div>
      <p>封面为本读本生成的版画风格插画。中文标题使用 Noto Serif CJK，西文斜体使用 Baskervville。<a href="assets/noto-license.txt">Noto 字型许可</a> · <a href="assets/baskervville-license.txt">Baskervville 字型许可</a></p>
      <p>弗洛伊德肖像由 Max Halberstadt 摄于约 1921 年，拉康肖像摄于 1969 年，来自 Foto Moisio / La Stampa。<a href="https://commons.wikimedia.org/wiki/File:Sigmund_Freud,_by_Max_Halberstadt_(cropped).jpg">弗洛伊德肖像出处</a> · <a href="https://commons.wikimedia.org/wiki/File:Jacques_Lacan_during_an_interview_1969.jpg">拉康肖像出处</a></p>
      <p>萨特肖像摄于 1965 年，摄影者未署名，藏于荷兰国家档案馆 Anefo 系列。图像经缩放、转码及版面裁切，萨特肖像沿用原许可。<a href="https://commons.wikimedia.org/wiki/File:Jean_Paul_Sartre_1965.jpg">萨特肖像出处</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/nl/">CC BY-SA 3.0 NL</a></p>
      <p>柏拉图与亚里士多德肖像为后世雕像的照片，分别由 Marie-Lan Nguyen、Jastrow 摄影。笛卡尔、休谟、康德与马克思肖像分别来自弗兰斯·哈尔斯后人、Allan Ramsay、Johann Gottlieb Becker、John Jabez Edwin Mayall 的作品。图像均已缩放、转码及版面裁切。<a href="https://commons.wikimedia.org/wiki/File:Plato_Silanion_Musei_Capitolini_MC1377.png">柏拉图</a> · <a href="https://commons.wikimedia.org/wiki/File:Aristotle_Altemps_Inv8575.jpg">亚里士多德</a> · <a href="https://commons.wikimedia.org/wiki/File:Frans_Hals_-_Portret_van_Ren%C3%A9_Descartes.jpg">笛卡尔</a> · <a href="https://commons.wikimedia.org/wiki/File:David_Hume_Ramsay.jpg">休谟</a> · <a href="https://commons.wikimedia.org/wiki/File:Immanuel_Kant_-_Gemaelde_1.jpg">康德</a> · <a href="https://commons.wikimedia.org/wiki/File:Karl_Marx_by_John_Jabez_Edwin_Mayall_1875_-_Restored.png">马克思</a></p>
    </div></details><a class="back-top" href="#top">返回页首</a></div>
  </div></footer>
  <dialog id="profile-dialog">
    <div class="dialog-toolbar"><span class="dialog-context"></span><div class="dialog-actions">
      {type_control('dialog-text-size')}
      <button class="close-profile" type="button" aria-label="关闭人物导读" title="关闭人物导读"><i aria-hidden="true"></i></button>
    </div></div><div class="dialog-body"></div>
  </dialog>
</body>
</html>
'''
(OUTPUT / 'index.html').write_text(html)
print(f'Generated {len(people)} thinkers, {count_concepts} concepts, {count_books} books, {len(explore["topics"])} questions and {len(explore["routes"])} routes.')
