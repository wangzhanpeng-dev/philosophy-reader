import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupArguments } from '../src/overview.js';

const read = (file) =>
  JSON.parse(readFileSync(new URL('../data/' + file + '.json', import.meta.url), 'utf8'));
const debates = read('debates');
const catalog = read('catalog');
const mapById = (rows) => new Map(rows.map((x) => [x.id, x]));
const topics = mapById(debates);
const people = mapById(catalog.people);
const books = mapById(catalog.books);
const views = mapById(catalog.views);

// V10 scope notes, itemized to detect replacement and relabeling without
// freezing their wording. The digit selects a position, +/- selects a lane.
const scopeNotes = `
nature 1+habituation 1-sprouts
knowledge 0+locke-v1 0-bacon-study-1 1+bacon-study-1 1-impressions 1-locke-v1
ethics 0-limits 0-kant-study-1 1+limits 1-utility 1-bentham-v1
freedom 0+epictetus-v1 0-reciprocity 1+alienation 1-necessity
mind 0+cogito 1+lacan-v2 1+freud-slip 1+nietzsche-study-1 1-cogito
desire 0+situation 0-kojeve-v2 1-situation
happiness 0-mill-v2 1+mill-v2 1+sidgwick-study-1 1-absurd
care 0-extension 1-inclusive 1-singer-v3
learning 0-dewey-v2 1+wang-v1 1-habituation
meaning 0+absurd 0-reciprocity
public 1+protagoras-study-1 1-harm
watching 0+fisher-study-2 0-situation
values 0-duty 1-genealogy 1-foucault-v4
language 0-dependent 1-carnap-b2-reading
induction 1-conditions
labor 1-situation
authority 0-hobbes-study-2 1+hobbes-study-2 1-hobbes-v2
interference 1-reciprocity
identity 1-merleau-v2
ends 0-utility 1+socrates-study-1 1-utility
will 0+situation 1-situation
justice 0+rawls-savings 1-rawls-v3 1-rawls-v2
flux 0+buddha-v3 0-parmenides-v3 1-buddha-v3
virtue 0+wang-v1
self 0-buddha-v2 0-sartre-being 1+sartre-being
doubt 1+peirce-study-1 1-descartes-v1
sovereignty 1-hobbes-v2
luck 0-flourishing
inheritance 1-hobbes-v1
tolerance 1+popper-v4 1-dissent
science 1-popper-v1
machines 0+putnam-v2 0+dennett-v1 0+chalmers-study-1 1-putnam-v2 1-dennett-v1 1-chalmers-study-1
freewill 0+necessity 0+kant-causality 0-situation 1+situation 1-necessity
statecraft 0-hanfeizi-v4
perfection 0+bentham-v2 1-bentham-v2
recognition 0+hanfeizi-v3 0-freire-study-1 1+freire-study-1 1-hanfeizi-v3
media 1-benjamin-v3
education 0+socrates-v1 0-freire-v1 0-dewey-v2 0-lacan-discourse 1+dewey-v2 1+lacan-discourse 1-socrates-v1
equality 0-nussbaum-study-1
belief 0+descartes-v1 1+james-v3 1-descartes-v1
death 0-heidegger-v3 1-death
law 0+hanfeizi-v1 1-hayek-v3 1-hanfeizi-v1
pressure 1+bergson-study-1 1+weil-study-1 1-hobbes-study-1
names 1-searle-study-1
continuity 1-locke-study-1
satisfaction 0-lacan-object-a 0-schopenhauer-v2 1-epicurus-study-1
relations 0+freud-transference 0-levinas-v2 1-freud-transference
penalty 1-bentham-v3 1-protagoras-study-2
judgment 0+plato-v3 0-hayek-v1 1+hayek-v1 1-plato-v3
art 0-dewey-b3-reading 1+freud-study-1 1-tolstoy-study-2
possession 0+lukacs-v1 0-sartre-love 0-marcel-v2 1+plato-ladder 1-nietzsche-possess
embodiment 0+james-study-1 0-jaspers-b1-reading 0-nussbaum-v3 1+nagel-v2 1-searle-v3
lasting-love 0+kierkegaard-study-1 0-wollstonecraft-study-1 0-badiou-v2 0-mill-b1-reading 1-aristotle-friendship
evolution 0+schopenhauer-love 0-anscombe-v1 0-hume-v4 1-dennett-b2-reading
sacrifice 0+freud-v2 0-spinoza-v4 0-singer-v3 1+hobbes-study-2 1-mencius-study-1 1-levinas-v2
altruism 0+stirner-study-1 0+burke-study-2 0-schopenhauer-v4 0-sprouts 1-stirner-study-1
knowing-love 0+shu 0-fromm-practice 0-levinas-v2 1+montaigne-v1 1+fromm-self 1-repression
self-happiness 0+epicurus-study-1 0-nussbaum-v2 0-flourishing 1-schopenhauer-b2-reading
preparation 0-berlin-v2 0-arendt-v3 1-aristotle-deliberation
partnership 0+bentham-v2 0+fromm-market 0-berlin-v2 0-habermas-v4 1-beauvoir-study-1
body-judgment 0+james-study-1 0+hume-v5 0-mill-b1-reading 0-situation 1+mill-v4 1-james-study-1
interpretation 0+smith-v1 0-gadamer-v2 0-confucius-conduct 1+lacan-letter 1-habermas-v1
sincerity 0-confucius-conduct 1+austin-v3 1-austin-v1
constancy 0+marcel-v3 0+nietzsche-memory 0-induction 1+marcel-v3 1-habituation
boundaries 0-harm 0-habermas-v3 1-habermas-v3
traits 0+peirce-v3 0+habituation 0-mill-b1-reading 0-weil-v1 1+sartre-v3 1+epictetus-insult 1-habituation
analogy 0+scheler-v2 0+peirce-v3 0-hume-b3-reading 0-induction 1+scheler-study-2 1-scheler-v2
longing 0+buddha-v1 0-epicurus-study-1
honesty 0+aristotle-study-1 1-utility
connection 0+habermas-v4 1+paz-v2
effort 0+machiavelli-v1 1-practice
teach-virtue 0+mencius-teaching 0-aristotle-training 1-plato-meno
guilt 0-freud-guilt 1-smith-v1
devotion 0-beauvoir-devotion 1-aristotle-noble
wealth 0+xunzi-allocation 0-marx-circuit 1-laozi-enough
forgiveness 0+nietzsche-forgetting 0-confucius-repay 1-arendt-forgive
jealousy 0-lucretius-ideal 1-sartre-love
choice 0-sartre-student 1-duty
solitude 0+zhuangzi-fish 0-aristotle-character 1-fromm-solitude
`;

test('all 241 original scope notes remain qualifications in the original direction', () => {
  let checked = 0;
  for (const row of scopeNotes.trim().split('\n')) {
    const [topic, ...refs] = row.split(' ');
    for (const ref of refs) {
      const pos = topics.get(topic).positions[Number(ref[0])];
      const lane = ref[1] === '+' ? 'support' : 'oppose';
      const { qualify } = groupArguments(pos.support, pos.oppose);
      assert(
        qualify.some(([edge, side]) => side === lane && edge.view === ref.slice(2)),
        topic + ' ' + ref,
      );
      checked++;
    }
  }
  assert.equal(checked, 241);
});

test('all 168 positions have distinct, traceable support and challenges in the displayed lanes', () => {
  let positions = 0;
  const used = new Set(),
    reasons = new Set();
  for (const topic of debates) {
    for (const pos of topic.positions) {
      positions++;
      const groups = groupArguments(pos.support, pos.oppose);
      for (const lane of ['support', 'oppose']) {
        assert(groups[lane].length, topic.id + ' ' + lane + ' ' + pos.claim);
        for (const edge of groups[lane]) {
          assert(['前提', '推论', '推理', '结论'].includes(edge.part), edge.part);
          const view = views.get(edge.view);
          assert(view && people.has(view.author), edge.view);
          assert(view.claim.trim() && view.reason.trim(), view.id);
          if (view.book) {
            const source = books.get(view.book);
            assert(source && source.title.trim(), view.id);
            assert.equal(new URL(source.url).protocol, 'https:');
          } else {
            assert(view.passage?.trim(), view.id);
          }
          const reason = edge.why.trim();
          assert(reason.length >= 16 && reason !== view.claim && !reasons.has(reason), reason);
          reasons.add(reason);
          used.add(edge.view);
        }
      }
    }
  }
  assert(positions >= 168);
  assert(reasons.size >= 448);
  assert(used.size >= 200);
});

test('the two sample texts retain objections about the relevant inference and its scope', () => {
  for (const [id, side, probe] of [
    ['satisfaction', 1, /财富|目标/],
    ['possession', 0, /独占|占有/],
    ['embodiment', 0, /主观体验|感觉/],
    ['evolution', 0, /选择|起源/],
    ['lasting-love', 0, /激情|伴侣/],
    ['sacrifice', 0, /冒险|救人|赴险/],
    ['knowing-love', 0, /自知|自我/],
    ['self-happiness', 0, /快乐|幸福/],
    ['interpretation', 0, /表演|真心/],
    ['preparation', 0, /理解|同意/],
    ['partnership', 0, /求最大值|最大化/],
    ['body-judgment', 0, /因果/],
    ['interpretation', 1, /解释|理解/],
    ['sincerity', 1, /言辞|行动/],
    ['boundaries', 0, /独处|边界/],
    ['analogy', 0, /过敏/],
    ['traits', 0, /桌面/],
  ]) {
    const pos = topics.get(id).positions[side];
    const { oppose, qualify } = groupArguments(pos.support, pos.oppose);
    assert(
      oppose.some((e) => probe.test(e.why)),
      id,
    );
    assert(qualify.length > 0, id);
  }
});
