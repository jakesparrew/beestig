import {
  $,
  $$,
  el,
  euro,
  getJson,
  initAccountNav,
  markDonationsClosed,
  nowPlaying,
  postJson,
  reducedMotion,
  renderCounter,
  renderProgram,
  renderWall,
  todayInGent,
  wireDonateForm,
} from './common.js';
import { giftTicker, heroParticles, reveal, sparkBurst, thermometer } from './motion.js';
import { wireRegistrations } from './register.js';

const params = new URLSearchParams(location.search);
const form = $('#donate-form');
const select = $('#project');
let projects = [];
let firstLoad = true;
let lastTotal = null;

/* ---------- teller, acties en warme muur ---------- */

function showProjectDescription() {
  const project = projects.find((p) => p.slug === select.value);
  $('#project-description').textContent = project?.description ?? '';
}

function selectProject(slug) {
  if (projects.some((p) => p.slug === slug)) {
    select.value = slug;
    showProjectDescription();
  }
}

function renderActions() {
  $('#actions').replaceChildren(
    ...projects.map((p, i) => {
      const href = p.slug === 'warme-pot' ? '#doneer' : `/actie/${encodeURIComponent(p.slug)}`;
      const pct = p.goalCents ? Math.min(100, (p.totalCents / p.goalCents) * 100) : null;
      return el(
        'li',
        { class: 'action', 'data-reveal': '', style: `--i:${i % 4}` },
        el('h3', {}, el('a', { href }, p.name)),
        p.ownerName ? el('p', { class: 'small' }, `Een actie van ${p.ownerName}`) : null,
        el('p', {}, p.description),
        el('p', { class: 'action-total' }, euro(p.totalCents), p.goalCents ? el('span', { class: 'muted' }, ` van ${euro(p.goalCents)}`) : null, el('span', { class: 'muted' }, ` · ${p.count === 1 ? '1 gift' : `${p.count} giften`}`)),
        pct !== null ? el('div', { class: 'meter meter-small', style: `--fill:${pct}%` }, el('span')) : null,
        el('a', { class: 'btn btn-line btn-small', href: '#doneer', dataset: { project: p.slug } }, 'Geef hiervoor'),
      );
    }),
  );
  reveal();
}

function renderMilestones(total) {
  $$('.milestones li').forEach((li) => {
    const reached = total >= Number(li.dataset.at);
    // Alleen een nieuwe mijlpaal wordt aangekondigd (schermlezers krijgen geen melding per tik).
    if (reached && !li.classList.contains('is-reached') && lastTotal !== null) {
      $('#milestone-live').textContent = `Mijlpaal bereikt: ${li.textContent}!`;
      sparkBurst({ count: 120 });
    }
    li.classList.toggle('is-reached', reached);
  });
}

/** Sociale bewijskracht in het formulier zelf: wat er al is, wat er nog moet, wie het laatst gaf. */
function renderProof(data) {
  const proof = $('#donate-proof');
  const left = data.goalCents - data.totalCents;
  const last = data.recent[0];
  const parts = [
    left > 0 ? `Al ${euro(data.totalCents)} binnen, nog ${euro(left)} te gaan` : `Doel bereikt! Elke extra euro maakt het nog warmer`,
    last ? `laatste gift: ${last.name || 'iemand'}${last.amountCents == null ? '' : `, ${euro(last.amountCents)}`}` : null,
  ].filter(Boolean);
  proof.textContent = parts.join(' · ');
  proof.hidden = data.totalCents === 0 && !last;
}

async function loadSummary() {
  try {
    const data = await getJson('/api/donations');
    projects = data.projects;
    renderCounter(data);
    renderMilestones(data.totalCents);
    renderProof(data);
    renderWall($('#wall'), data.recent, data.top);
    giftTicker($('#ticker'), data.recent.slice(0, 16));
    // De warmte volgt het geld: hoe dichter bij € 15.000, hoe warmer de kleuren.
    document.documentElement.style.setProperty('--warmth', Math.min(1, data.totalCents / data.goalCents).toFixed(3));
    const current = select.value;
    select.replaceChildren(...projects.map((p) => new Option(p.name, p.slug)));
    // ?voor=slug kiest bij de eerste keer de actie; daarna blijft de keuze van de bezoeker staan.
    selectProject(firstLoad && params.get('voor') ? params.get('voor') : current);
    renderActions();
    if (!data.donationsOpen) markDonationsClosed(form);
    // Er kwam net een gift bij terwijl de pagina openstond: even vonken.
    if (lastTotal !== null && data.totalCents > lastTotal) sparkBurst({ x: innerWidth - 120, y: innerHeight - 60, count: 50, spread: 0.7 });
    lastTotal = data.totalCents;
    firstLoad = false;
  } catch {
    // Geen verbinding met de teller: de pagina blijft gewoon bruikbaar.
  }
}

select.addEventListener('change', showProjectDescription);

// Links als "Vraag een verzoeknummer aan" kiezen meteen de juiste actie.
document.addEventListener('click', (event) => {
  const link = event.target.closest('[data-project]');
  if (link) selectProject(link.dataset.project);
});

/* ---------- programma uit de database, en wat er nu bezig is ---------- */

let programDays = null;

function updateNowBar() {
  if (!programDays) return;
  const { now, next } = nowPlaying(programDays);
  const bar = $('#now-bar');
  if (!now.length && !next) {
    bar.hidden = true;
    return;
  }
  const text = now.length
    ? `Nu in de serre: ${now.map((i) => i.title).join(' · ')}${next ? ` · straks: ${next.title} (${next.starts})` : ''}`
    : `Vandaag: ${next.title} om ${next.starts}`;
  $('#now-text').textContent = text;
  bar.hidden = false;
}

async function loadContent() {
  try {
    const { program, posts, partners, plein } = await getJson('/api/content?type=program,posts,partners,plein');
    if (program.length) {
      programDays = program;
      renderProgram($('#days'), program);
      showDay($(`#dag-${today}`), false);
      updateNowBar();
      setInterval(updateNowBar, 60_000);
    }
    renderNews(posts);
    renderPartners(partners);
    renderPlein(plein ?? []);
    reveal();
  } catch {
    // De statische versie in de HTML blijft staan.
  }
}

/* Goedgekeurde activiteiten op het plein (alleen wat de aanvrager liet tonen). */
function renderPlein(items) {
  const list = $('#plein-list');
  if (!list) return;
  $('#plein-empty').hidden = items.length > 0;
  list.replaceChildren(
    ...items.map((item) =>
      el(
        'li',
        { class: 'plein-item' },
        el('p', { class: 'plein-days' }, item.days.join(' · ')),
        el('h5', {}, item.what),
        item.group ? el('p', { class: 'plein-group' }, item.group) : null,
        item.description ? el('p', { class: 'plein-desc' }, item.description) : null,
      ),
    ),
  );
}

function renderNews(posts) {
  if (!posts.length) return;
  $('#nieuws').hidden = false;
  const date = (iso) => new Date(iso).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' });
  $('#news').replaceChildren(
    ...posts.slice(0, 3).map((post, i) =>
      el(
        'li',
        { class: 'news-card', 'data-reveal': '', style: `--i:${i}` },
        el('p', { class: 'kicker' }, date(post.publishedAt ?? post.createdAt)),
        el('h3', {}, el('a', { href: `/nieuws#${post.id}` }, post.title)),
        el('p', {}, post.body.length > 180 ? `${post.body.slice(0, 180).trim()}…` : post.body),
      ),
    ),
  );
}

/*
 * Sponsorwand: grotere pakketten krijgen grotere logo's en staan hoger.
 * Alleen pakketten met echte sponsors verschijnen; er staan geen lege plaatsen op de site.
 * Partners (pakket 'partner') staan niet op de wand: zij staan in de band "Zij steunen al" (beslissing Ran, 15/12).
 * Een nieuwe sponsor via /admin → Partners komt vanzelf bij zijn pakket.
 */
const TIERS = [
  { tier: 'goud', name: 'Beestig Goud', group: 'In samenwerking met' },
  { tier: 'zilver', name: 'Beestig Zilver', group: 'Met dank aan' },
  { tier: 'brons', name: 'Beestig Brons', group: 'Met dank aan' },
];

function partnerNode(p) {
  const content = p.logoUrl ? el('img', { src: p.logoUrl, alt: p.name, loading: 'lazy' }) : el('span', { class: 'partner-name' }, p.name);
  return p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener' }, content) : content;
}

/** Bovenaan en onderaan de site: "In samenwerking met" de Goud-partners (geen lege plaatsen). */
function coworkList(partners) {
  return partners.filter((p) => p.tier === 'goud').map((p) => el('li', { class: 'tier-goud' }, partnerNode(p)));
}

/**
 * Band "Zij steunen al" bij het goede doel: alle partners (sponsors en bedrijven die een gift deden) schuiven
 * van rechts naar links. Met minder dan 6 vullen plaatshouders aan. Twee keer dezelfde reeks = naadloze lus.
 */
function renderSupporters(partners) {
  const box = $('[data-supporters]');
  if (!box) return;
  const order = ['goud', 'zilver', 'brons', 'partner'];
  const sorted = [...partners].sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier));
  const [first, second] = box.querySelectorAll('.supporters-track');
  // De vaste logo's (drankenpartners en Stad Gent) blijven staan; partners uit /admin komen ervoor.
  const fixed = [...first.querySelectorAll('.slide-fixed')];
  const make = () => [...sorted.map((p) => el('li', { class: `slide tier-${p.tier}` }, partnerNode(p))), ...fixed.map((n) => n.cloneNode(true))];
  first.replaceChildren(...make());
  second.replaceChildren(...make());
}

/**
 * Band "Met de steun van onze sponsors" bovenaan: de sponsors uit /admin (Goud, Zilver, Brons) en daarna
 * de vaste logo's uit de HTML, allemaal even groot. Partners (pakket 'partner') staan in "Zij steunen al".
 */
function renderSponsorBand(partners) {
  const list = $('[data-sponsor-band]');
  if (!list) return;
  const order = ['goud', 'zilver', 'brons'];
  const sponsors = partners.filter((p) => order.includes(p.tier)).sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier));
  const fixed = [...list.querySelectorAll('.sponsor-fixed')];
  // Zonder link toch een vakje (span), zodat elk logo even groot staat.
  const tile = (p) => {
    const content = p.logoUrl ? el('img', { src: p.logoUrl, alt: p.name, loading: 'lazy' }) : el('span', { class: 'partner-name' }, p.name);
    return p.url ? el('a', { href: p.url, target: '_blank', rel: 'noopener' }, content) : el('span', {}, content);
  };
  list.replaceChildren(...sponsors.map((p) => el('li', { class: `brand brand-light tier-${p.tier}` }, tile(p))), ...fixed);
}

function renderPartners(partners) {
  if (!partners.length) return;
  $('#partners').hidden = false;
  let group = null;
  $('#partners').replaceChildren(
    ...TIERS.flatMap(({ tier, name, group: g }) => {
      const mine = partners.filter((p) => p.tier === tier);
      if (!mine.length) return [];
      const heading = g !== group ? el('h3', { class: 'wall-group' }, g) : null;
      group = g;
      return [
        heading,
        el(
          'div',
          { class: `partner-tier tier-${tier}` },
          el('p', { class: 'kicker' }, name),
          el('ul', { class: 'partner-logos' }, ...mine.map((p) => el('li', {}, partnerNode(p)))),
        ),
      ].filter(Boolean);
    }),
    el('p', { class: 'small' }, 'Ook jouw logo hier? ', el('a', { href: '#', dataset: { form: 'sponsor' } }, 'Word sponsor'), '.'),
  );
  const goud = coworkList(partners);
  if (goud.length) $$('[data-cowork] .cowork-logos').forEach((node) => node.replaceChildren(...goud.map((n) => n.cloneNode(true))));
  renderSupporters(partners);
  renderSponsorBand(partners);

  // Advertentieplek midden op de pagina (Goud): zolang er geen eigen advertentie staat, hun logo's met link.
  const adPartners = partners.filter((p) => p.tier === 'goud');
  const ad = $('[data-ad-goud]');
  if (adPartners.length && ad?.querySelector('.ad-ph')) {
    ad.hidden = false;
    ad.replaceChildren(el('p', { class: 'ad-label' }, 'In samenwerking met'), ...adPartners.map((p) => el('div', { class: 'ad-partner' }, partnerNode(p))));
  }
}

/* ---------- nieuwsbrief ---------- */

$('#nb-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const nb = event.target;
  $('.form-error', nb).textContent = '';
  $('.form-ok', nb).textContent = '';
  try {
    const result = await postJson('/api/newsletter', { email: nb.email.value, website: nb.website.value, source: 'home' });
    $('.form-ok', nb).textContent =
      result.status === 'confirmed' ? 'Je was al ingeschreven. Tot in je mailbox!' : result.mailed ? 'Check je mailbox en bevestig je inschrijving.' : 'Bedankt! We hebben je inschrijving genoteerd.';
    nb.reset();
  } catch (err) {
    $('.form-error', nb).textContent = err.message;
  }
});

/* ---------- aftellen en "vandaag" ---------- */

const today = todayInGent();
const countdown = $('#countdown');
if (today < '2026-12-18') {
  const days = Math.round((Date.parse('2026-12-18') - Date.parse(today)) / 86_400_000);
  countdown.textContent = days === 1 ? 'Morgen gaat de kerstserre open!' : `Nog ${days} dagen tot de kerstserre opengaat`;
} else if (today <= '2026-12-22') {
  countdown.textContent = 'Nu open op de Oude Beestenmarkt!';
} else {
  countdown.textContent = 'Bedankt voor de warme winter! De teller loopt nog even door.';
}
const zero = $(`.day-zero[data-date="${today}"]`);
if (zero) zero.classList.add('is-today');
$(`[data-chip="${today}"]`)?.classList.add('is-today');
$(`[data-hero-day="${today}"]`)?.classList.add('is-today');

/* ---------- programma-carrousel: knoppen en dagchips schuiven horizontaal ---------- */

const daysList = $('#days');
function showDay(card, smooth = true) {
  if (card) daysList.scrollTo({ left: card.offsetLeft - daysList.offsetLeft, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
}
$$('.days-btn').forEach((button) =>
  button.addEventListener('click', () => {
    const step = (daysList.firstElementChild?.offsetWidth ?? 300) + 16;
    daysList.scrollBy({ left: Number(button.dataset.days) * step, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }),
);
$('#day-chips').addEventListener('click', (event) => {
  const chip = event.target.closest('[data-chip]');
  if (!chip) return;
  event.preventDefault();
  showDay($(`#dag-${chip.dataset.chip}`));
});
// Tijdens het festival staat vandaag vooraan.
showDay($(`#dag-${today}`), false);

/* ---------- lint met giften: pauzeerbaar (WCAG 2.2.2) ---------- */

$('.ticker-toggle').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const paused = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(paused));
  button.setAttribute('aria-label', paused ? 'Laat het lint met giften weer lopen' : 'Pauzeer het lint met giften');
  button.firstElementChild.textContent = paused ? '▶' : '❚❚';
  $('#ticker').classList.toggle('is-paused', paused);
});

/* ---------- grondplan: zone en uitleg lichten samen op ---------- */

function highlight(zone) {
  $$('.zone, .legend > div').forEach((node) => node.classList.toggle('is-active', zone !== null && node.dataset.zone === zone));
}
$$('.zone').forEach((node) => {
  const zone = node.dataset.zone;
  node.addEventListener('mouseenter', () => highlight(zone));
  node.addEventListener('focus', () => highlight(zone));
  node.addEventListener('click', () => {
    highlight(zone);
    $(`.legend > div[data-zone="${zone}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
});
$$('.legend > div').forEach((node) => {
  node.addEventListener('mouseenter', () => highlight(node.dataset.zone));
  node.addEventListener('click', () => highlight(node.dataset.zone));
});
$('.plan')?.addEventListener('mouseleave', () => highlight(null));

/* ---------- zwevende doneerknop: na de hero, niet bij het formulier ---------- */

const floating = $('#float-donate');
const seen = new Map([[$('#top'), true]]);
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
  // Niet tonen bij de hero, het geefformulier of de footer: daar staat al een knop.
  floating.hidden = [...seen.values()].some(Boolean);
});
for (const target of [$('#top'), $('#doneer'), $('.footer')]) observer.observe(target);

/* ---------- start ---------- */

if (params.has('bedankt')) $('#bedankt').hidden = false;
document.documentElement.classList.add('js');
wireDonateForm(form);
wireRegistrations();
initAccountNav();
heroParticles($('#hero-canvas'));
thermometer($('#thermo'));
reveal();
loadSummary();
loadContent();
setInterval(() => document.visibilityState === 'visible' && loadSummary(), 30_000);

/* Tijdelijke aankondigingen (data-until) verdwijnen vanzelf als hun dag voorbij is. */
for (const node of document.querySelectorAll('[data-until]')) {
  if (Date.now() > Date.parse(node.dataset.until)) node.hidden = true;
}

/* Verzoeknummers: de eerste drie van de wachtrij, zolang het blok er staat. */
if ($('#verzoekjes')?.hidden === false) {
  getJson('/api/donations?verzoekjes=1')
    .then(({ queue }) => $('#song-queue').replaceChildren(...queue.slice(0, 3).map((r, i) => el('li', {}, el('b', {}, `Nummer ${i + 1}`), ` ${r.song}, voor ${r.name || 'een warme ziel'}`))))
    .catch(() => {}); // zonder wachtrij blijft de uitnodiging staan
}
