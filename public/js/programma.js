// /programma: het volledige programma als tijdlijn per dag, met inschrijven en "in je agenda".
import { $, $$, el, getJson, initAccountNav, minutes, nowInGent, nowPlaying } from './common.js';
import { reveal } from './motion.js';
import { cafeBlock, DAYS } from './per-cafe.js';
import { wireRegistrations } from './register.js';

const PLACE = 'Kerstserre, Oude Beestenmarkt, 9000 Gent';

const longDate = (day, opts) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels', ...opts });

/** "De wArmste Party" → met de oranje A uit de huisstijl. */
function titleNode(tag, title) {
  const match = /^(.*?w)(A)(rmste.*)$/.exec(title);
  return match ? el(tag, {}, match[1], el('span', { class: 'a' }, match[2]), match[3]) : el(tag, {}, title);
}

function deadline(iso) {
  const at = new Date(iso);
  const date = at.toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels', weekday: 'long', day: 'numeric', month: 'long' });
  const time = at.toLocaleTimeString('nl-BE', { timeZone: 'Europe/Brussels', hour: '2-digit', minute: '2-digit' });
  return time === '23:59' ? date : `${date}, ${time} uur`;
}

/* ---------- in je agenda (.ics) ---------- */

const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');

/** "2026-12-19" + "16:00" → UTC-stempel. In december is het in Gent altijd UTC+1. */
function utcStamp(day, hhmm, addMinutes = 0) {
  const at = new Date(Date.parse(`${day}T00:00:00+01:00`) + (minutes(hhmm) + addMinutes) * 60_000);
  return at.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function downloadIcs(item, day) {
  const start = minutes(item.starts);
  const end = minutes(item.ends);
  const length = end !== null ? (end > start ? end - start : end + 24 * 60 - start) : 120;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Een Beestig Warme Winter//NL', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${item.id}@beestigwarmewinter`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART:${utcStamp(day.day, item.starts)}`,
    `DTEND:${utcStamp(day.day, item.starts, length)}`,
    `SUMMARY:${icsText(`${item.title} · Een Beestig Warme Winter`)}`,
    `DESCRIPTION:${icsText(`${item.description || day.title}\n${location.origin}/programma#dag-${day.day}`)}`,
    `LOCATION:${icsText(PLACE)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' }));
  const a = el('a', { href: url, download: `${item.id}.ics` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------- knoppen en labels per onderdeel ---------- */

function actionFor(item, forms) {
  if (!item.link) return null;
  const label = item.linkLabel || 'Meer info';
  if (item.link.startsWith('form:')) {
    const kind = item.link.slice(5);
    if (forms?.[kind]?.closed) return el('span', { class: 'prog-closed' }, 'Inschrijvingen afgesloten');
    if (forms?.[kind]?.ticketUrl) return el('a', { class: 'btn btn-warm btn-small', href: forms[kind].ticketUrl, target: '_blank', rel: 'noopener' }, 'Koop je ticket');
    return el('button', { class: 'btn btn-warm btn-small', type: 'button', dataset: { form: kind } }, label);
  }
  if (item.link.startsWith('project:')) return el('a', { class: 'btn btn-line btn-small', href: `/actie/${item.link.slice(8)}` }, label);
  const external = item.link.startsWith('https://');
  return el('a', { class: 'btn btn-line btn-small', href: item.link, target: external ? '_blank' : null, rel: external ? 'noopener' : null }, label);
}

function tagsFor(item, forms) {
  const tags = [];
  if (item.highlight) tags.push(el('span', { class: 'tag tag-hot' }, 'Niet te missen'));
  if (item.link.startsWith('form:')) {
    const spec = forms?.[item.link.slice(5)];
    tags.push(el('span', { class: 'tag tag-sign' }, spec?.closed ? 'Inschrijvingen afgesloten' : spec?.ticketUrl ? 'Tickets via Ticketbalie' : spec?.closes ? `Inschrijven tot ${deadline(spec.closes)}` : 'Inschrijven'));
  }
  if (item.link.startsWith('project:')) tags.push(el('span', { class: 'tag tag-give' }, 'Voor het goede doel'));
  return tags.length ? el('p', { class: 'prog-tags' }, ...tags) : null;
}

/* ---------- de tijdlijn ---------- */

function renderDay(day, index, forms, { date, now }) {
  const isToday = day.day === date;
  const past = date > day.day;
  const items = day.items.map((item) => {
    const timed = minutes(item.starts) !== null;
    const live = isToday && now.some((n) => n.id === item.id);
    return el(
      'li',
      { class: ['prog-item', item.highlight && 'is-hl', live && 'is-now'].filter(Boolean).join(' ') },
      el('p', { class: 'prog-time' }, item.starts || '', item.ends ? el('span', {}, `tot ${item.ends}`) : null),
      el(
        'div',
        { class: 'prog-card' },
        live ? el('span', { class: 'badge prog-live' }, 'Nu bezig') : null,
        tagsFor(item, forms),
        el('h4', {}, item.title),
        item.description ? el('p', { class: 'prog-desc' }, item.description) : null,
        el(
          'p',
          { class: 'prog-actions' },
          actionFor(item, forms),
          timed && !past
            ? el('button', { class: 'linkish prog-cal', type: 'button', dataset: { ics: item.id } }, 'In je agenda')
            : null,
        ),
      ),
    );
  });

  return el(
    'li',
    { class: `prog-day${isToday ? ' is-today' : ''}${past ? ' is-past' : ''}`, id: `dag-${day.day}`, 'data-date': day.day, 'data-hue': String(index % 5), 'data-reveal': '' },
    el(
      'header',
      { class: 'prog-day-head' },
      el('p', { class: 'prog-date' }, el('span', { class: 'prog-num' }, String(Number(day.day.slice(8)))), el('span', { class: 'prog-wd' }, longDate(day.day, { weekday: 'long' }), el('br'), 'december')),
      el(
        'div',
        {},
        isToday ? el('span', { class: 'badge' }, 'Vandaag') : null,
        titleNode('h3', day.title),
        day.subtitle ? el('p', { class: 'prog-sub' }, day.subtitle) : null,
        day.foot ? el('p', { class: 'prog-tag-line' }, day.foot) : null,
      ),
    ),
    items.length ? el('ol', { class: 'prog-line' }, ...items) : el('p', { class: 'prog-desc' }, 'Het programma van deze dag volgt.'),
    cafeBlock(day.day),
  );
}

/* ---------- inschrijfkaarten ---------- */

function renderSignups(days, forms) {
  const cards = [];
  for (const day of days) {
    for (const item of day.items) {
      if (!item.link.startsWith('form:')) continue;
      const kind = item.link.slice(5);
      const spec = forms?.[kind];
      cards.push(
        el(
          'li',
          { class: `signup-card${spec?.closed ? ' is-closed' : ''}`, 'data-reveal': '' },
          el('p', { class: 'signup-when' }, `${longDate(day.day, { weekday: 'short', day: 'numeric', month: 'short' })}${item.starts ? ` · ${item.ends ? `${item.starts}–${item.ends}` : item.starts}` : ''}`),
          el('h3', {}, spec?.title ?? item.title),
          el('p', { class: 'signup-text' }, item.description || spec?.intro || ''),
          el('p', { class: 'signup-deadline' }, spec?.closed ? 'De inschrijvingen zijn afgesloten.' : spec?.closes ? `Inschrijven kan tot ${deadline(spec.closes)}.` : ''),
          spec?.closed
            ? el('a', { class: 'btn btn-line btn-small', href: `#dag-${day.day}` }, 'Bekijk het programma')
            : el('button', { class: 'btn btn-warm btn-small', type: 'button', dataset: { form: kind } }, item.linkLabel || 'Schrijf je in'),
        ),
      );
    }
  }
  cards.push(
    el(
      'li',
      { class: 'signup-card signup-volunteer', 'data-reveal': '' },
      el('p', { class: 'signup-when' }, 'Elke dag · jij kiest'),
      el('h3', {}, 'Help mee als vrijwilliger'),
      el('p', { class: 'signup-text' }, 'Een shift aan de bar, bij de soep, het onthaal of de opbouw. Kies zelf wanneer.'),
      el('p', { class: 'signup-deadline' }, ''),
      el('a', { class: 'btn btn-line btn-small', href: '/vrijwilligers' }, 'Kies een shift'),
    ),
  );
  $('#signup-grid').replaceChildren(...cards);
}

/* ---------- nu bezig, aftellen en dagkeuze ---------- */

function renderNow(days) {
  const { now, next } = nowPlaying(days);
  if (!now.length && !next) return;
  const text = [now.length ? now.map((n) => n.title).join(' en ') : 'even pauze', next ? ` · straks om ${next.starts}: ${next.title}` : ''].join('');
  $('#prog-now-text').textContent = text;
  if (!now.length) $('#prog-now strong').textContent = 'Vandaag:';
  $('#prog-now').hidden = false;
}

function countdown(date) {
  const node = $('#prog-countdown');
  if (date < '2026-12-18') {
    const days = Math.round((Date.parse('2026-12-18') - Date.parse(date)) / 86_400_000);
    node.textContent = days === 1 ? 'Morgen is het zover! Vr 18 t.e.m. di 22 december' : `Nog ${days} dagen · vr 18 t.e.m. di 22 december`;
  } else if (date <= '2026-12-22') node.textContent = 'Nu open op de Oude Beestenmarkt!';
  else node.textContent = 'Bedankt voor de warme winter! Tot volgend jaar.';
}

function wireDayNav(date) {
  const chips = $$('[data-chip]');
  for (const chip of chips) chip.classList.toggle('is-today', chip.dataset.chip === date);
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        for (const chip of chips) {
          const active = chip.dataset.chip === entry.target.dataset.date;
          chip.classList.toggle('is-active', active);
          // Alleen de chipsbalk zelf horizontaal verschuiven, nooit de pagina.
          if (active) chip.parentElement.scrollTo({ left: chip.offsetLeft - (chip.parentElement.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' });
        }
      }
    },
    { rootMargin: '-35% 0px -60% 0px' },
  );
  $$('.prog-day').forEach((day) => io.observe(day));
}

/* ---------- opstart ---------- */

async function init() {
  const { date } = nowInGent();
  countdown(date);
  const [content, forms] = await Promise.all([getJson('/api/content?type=program').catch(() => null), getJson('/api/register').catch(() => null)]);
  $('#prog-loading').remove();
  // Dag 0 (donderdag) staat vast in de HTML; ook daar komt het blok per café bij.
  $('#dag-2026-12-17').append(cafeBlock('2026-12-17'));
  if (!content?.program?.length) {
    $('#prog-error').hidden = false;
    $('#signup-grid').replaceChildren();
    // Zonder programma toch de dagen tonen, met de plaatsen per café en voor het goede doel.
    const empty = DAYS.slice(1).map((day) => ({ day, title: longDate(day, { weekday: 'long', day: 'numeric', month: 'long' }), items: [] }));
    $('#prog').append(...empty.map((day, i) => renderDay(day, i, forms, { date, now: [] })));
    reveal();
    return;
  }
  const days = content.program;
  const playing = nowPlaying(days);
  $('#prog').append(...days.map((day, i) => renderDay(day, i, forms, { date, now: playing.now })));
  renderSignups(days, forms);
  renderNow(days);
  wireDayNav(date);
  reveal();

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ics]');
    if (!button) return;
    const day = days.find((d) => d.items.some((i) => i.id === button.dataset.ics));
    downloadIcs(day.items.find((i) => i.id === button.dataset.ics), day);
  });

  // Tijdens het festival meteen naar vandaag springen (tenzij de link al een dag kiest).
  if (!location.hash && days.some((d) => d.day === date)) $(`#dag-${date}`)?.scrollIntoView({ block: 'start' });
}

initAccountNav();
wireRegistrations();
reveal();
init();
