// Gedeeld door alle pagina's: bedragen, teller, warme muur, doneren, programma, account in het menu.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const euro = (cents) =>
  new Intl.NumberFormat('nl-BE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);

/** Nu in Gent: { date: "2026-12-18", time: "16:05" }. */
export function nowInGent(at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
export const todayInGent = () => nowInGent().date;

export async function getJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || 'Er ging iets mis. Probeer het opnieuw.');
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const postJson = (url, body) =>
  getJson(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'dataset') Object.assign(node.dataset, value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

/** Platte tekst → alinea's, met klikbare links (veilig: alles via textContent). */
export function paragraphs(text) {
  return String(text)
    .split(/\n{2,}/)
    .map((block) => {
      const p = el('p');
      for (const part of block.split(/(https?:\/\/[^\s]+)/g)) {
        if (/^https?:\/\//.test(part)) p.append(el('a', { href: part, rel: 'noopener', target: '_blank' }, part));
        else part.split('\n').forEach((line, i) => (i ? p.append(el('br'), line) : p.append(line)));
      }
      return p;
    });
}

/* ---------- teller ---------- */

/** Telt een bedrag vloeiend op naar de nieuwe waarde (of meteen, bij reduced motion). */
export function animateMoney(node, toCents, duration = 1400) {
  const from = Number(node.dataset.value ?? 0);
  node.dataset.value = String(toCents);
  if (reducedMotion() || from === toCents) {
    node.textContent = euro(toCents);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = euro(Math.round((from + (toCents - from) * eased) / 100) * 100);
    if (t < 1) requestAnimationFrame(step);
    else node.textContent = euro(toCents);
  };
  requestAnimationFrame(step);
}

/** Vult alle [data-total], [data-goal], [data-count], [data-percent] en .meter op de pagina. */
export function renderCounter(data, root = document) {
  const pct = Math.min(100, (data.totalCents / data.goalCents) * 100);
  $$('[data-total]', root).forEach((node) => (node.closest('[data-reveal]:not(.is-in)') ? (node.dataset.pending = data.totalCents) : animateMoney(node, data.totalCents)));
  $$('[data-goal]', root).forEach((node) => (node.textContent = euro(data.goalCents)));
  $$('[data-percent]', root).forEach((node) => (node.textContent = `${pct < 1 && pct > 0 ? pct.toFixed(1).replace('.', ',') : Math.floor(pct)}%`));
  $$('[data-count]', root).forEach((node) => (node.textContent = data.count === 1 ? '1 online gift' : `${data.count} online giften`));
  $$('.meter', root).forEach((node) => {
    node.style.setProperty('--fill', `${pct}%`);
    node.setAttribute('aria-valuenow', String(Math.round(pct)));
  });
}

/** De warme muur: laatste giften. Altijd textContent, nooit innerHTML met namen. */
export function renderWall(list, gifts, top = [], emptyText = 'Nog geen giften. Word jij de eerste?') {
  if (!list) return;
  if (!gifts.length) {
    list.replaceChildren(el('li', { class: 'wall-empty' }, emptyText));
    return;
  }
  const row = (gift, rank) =>
    el(
      'li',
      rank ? { class: `wall-rank${rank <= 3 ? ' wall-podium' : ''}`, 'data-rank': rank } : {},
      el('strong', {}, gift.name || 'Iemand'),
      el('span', {}, ` gaf ${gift.amountCents == null ? 'een warme gift' : euro(gift.amountCents)}${gift.project ? ` voor ${gift.project}` : ''}`),
      gift.message ? el('q', {}, gift.message) : null,
    );
  const head = (text) => el('li', { class: 'wall-head', 'aria-hidden': 'true' }, text);
  // Eerst de top 3, wie verder scrolt ziet de rest van de top 10 en daarna alle giften (nieuwste eerst).
  list.replaceChildren(
    ...(top.length > 1 ? [head('Top 3'), ...top.slice(0, 3).map((g, i) => row(g, i + 1))] : []),
    ...(top.length > 3 ? [head('Top 10'), ...top.slice(3).map((g, i) => row(g, i + 4))] : []),
    ...(top.length > 1 ? [head(`Alle giften · ${gifts.length}`)] : []),
    ...gifts.map((g) => row(g)),
  );
}

/* ---------- doneren ---------- */

/** Getypt bedrag → centen: "12,50", "12.50", "€ 20" en "2.500" (tweeduizend vijfhonderd). Anders NaN. */
export function parseEuro(text) {
  let t = String(text ?? '').toLowerCase().replace(/€|euro?|\s/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{0,2})?$/.test(t)) t = t.replaceAll('.', '');
  t = t.replace(',', '.');
  return /^\d+(\.\d{0,2})?$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}

/** Het bedragveld telt. De knoppen en de slider vullen dat veld in. */
export const amountFromForm = (form) => parseEuro(new FormData(form).get('custom'));

/** Koppelt een donatieformulier aan /api/donate. project: vaste slug of uit het formulier. */
export function wireDonateForm(form, { project } = {}) {
  if (!form) return;
  const error = $('.form-error', form);
  const button = $('button[type=submit]', form);
  const custom = $('[name=custom]', form);
  const slider = $('.amount-slider input', form);
  const quick = $$('[name=amount]', form);
  const minCents = Number(slider.min) * 100;

  // Snelkeuze, slider, veld en de knop "Geef € 25" tonen altijd hetzelfde bedrag.
  const sync = () => {
    const cents = amountFromForm(form);
    const valid = Number.isInteger(cents) && cents >= minCents;
    quick.forEach((r) => (r.checked = Number(r.value) === cents));
    // Opnieuw opzoeken: na een mislukte poging is de inhoud van de knop vervangen.
    const label = $('[data-submit-amount]', form);
    if (label) label.textContent = valid ? ` ${euro(cents)}` : '';
    if (!valid) return;
    slider.value = cents / 100; // boven € 50 blijft de slider helemaal rechts staan
    slider.style.setProperty('--fill', `${((slider.value - slider.min) / (slider.max - slider.min)) * 100}%`);
    slider.setAttribute('aria-valuetext', euro(cents));
  };
  const choose = (euros) => {
    custom.value = euros;
    sync();
  };
  custom.addEventListener('input', sync);
  slider.addEventListener('input', () => choose(slider.value));
  quick.forEach((r) => r.addEventListener('change', () => choose(r.value / 100)));
  sync();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const amountCents = amountFromForm(form);
    error.textContent = '';
    if (!Number.isInteger(amountCents) || amountCents < minCents) {
      error.textContent = `Kies een bedrag van minstens ${euro(minCents)}.`;
      return;
    }
    const message = $('[name=message]', form);
    if (message.required && !message.value.trim()) {
      error.textContent = 'Welk nummer wil je horen? Vul de artiest en de titel in.';
      message.focus();
      return;
    }
    button.disabled = true;
    const label = button.innerHTML;
    button.textContent = 'Even geduld…';
    try {
      const { url } = await postJson('/api/donate', {
        amountCents,
        project: project ?? data.get('project'),
        name: data.get('name'),
        message: data.get('message'),
        hideAmount: data.has('hideAmount'),
        newsletter: data.has('newsletter'),
      });
      location.href = url;
    } catch (err) {
      error.textContent = err.message;
      button.disabled = false;
      button.innerHTML = label;
    }
  });
}

/** Zet het donatieformulier op "nog niet open" als Stripe nog niet ingesteld is. */
export function markDonationsClosed(form) {
  if (!form) return;
  const note = $('.donate-closed', form);
  if (note) note.hidden = false;
  $('button[type=submit]', form).disabled = true;
}

/** Delen: native deelmenu op gsm, anders link kopiëren. */
export async function share({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'gedeeld';
    } catch {
      return null;
    }
  }
  await navigator.clipboard?.writeText(url);
  return 'link gekopieerd';
}

/* ---------- account in het menu ---------- */

export async function initAccountNav() {
  const links = $$('[data-account-link]');
  if (!links.length) return null;
  try {
    const { user } = await getJson('/api/account?me=1');
    if (!user) return null;
    for (const link of links) {
      link.textContent = user.name ? `Hoi ${user.name.split(' ')[0]}` : 'Mijn account';
      link.href = '/account';
    }
    return user;
  } catch {
    return null;
  }
}

/* ---------- programma ---------- */

export const minutes = (hhmm) => (/^\d{2}:\d{2}$/.test(hhmm) ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) : null);

/** Een programmalink: form:<soort>, project:<slug>, https://..., #anker of /pad. */
export function programLink(item) {
  if (!item.link) return null;
  const label = item.linkLabel || 'Meer info';
  if (item.link.startsWith('form:')) return el('a', { href: '#', dataset: { form: item.link.slice(5) } }, label);
  if (item.link.startsWith('project:')) return el('a', { href: '#doneer', dataset: { project: item.link.slice(8) } }, label);
  const external = item.link.startsWith('https://');
  return el('a', { href: item.link, target: external ? '_blank' : null, rel: external ? 'noopener' : null }, label);
}

const weekday = (day) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString('nl-BE', { weekday: 'long', timeZone: 'Europe/Brussels' });

/** "De wArmste Party" → koptekst met een oranje A (zoals in de huisstijl). */
function titleNode(title) {
  const match = /^(.*?w)(A)(rmste.*)$/.exec(title);
  return match ? el('h3', {}, match[1], el('span', { class: 'a' }, match[2]), match[3]) : el('h3', {}, title);
}

/** Dagaffiches voor de homepagina (een carrousel); alle details staan op /programma. */
export function renderProgram(list, days) {
  const { date } = nowInGent();
  list.replaceChildren(
    ...days.map((day, index) => {
      const slots = el('ul', { class: 'slots' });
      for (const item of day.items) {
        slots.append(
          el('li', { class: item.highlight ? 'hl' : null }, el('span', { class: 'slot-time' }, item.starts || ''), el('span', { class: 'slot-title' }, item.title)),
        );
      }
      return el(
        'li',
        { class: `day${day.day === date ? ' is-today' : ''}`, id: `dag-${day.day}`, 'data-date': day.day, 'data-hue': String(index % 5) },
        day.day === date ? el('span', { class: 'badge' }, 'Vandaag') : null,
        el('p', { class: 'day-date' }, el('span', { class: 'day-num' }, String(Number(day.day.slice(8)))), el('span', { class: 'day-wd' }, weekday(day.day), el('br'), 'december')),
        titleNode(day.title),
        slots,
        el('p', { class: 'day-foot' }, el('span', {}, day.foot || ''), el('a', { class: 'day-more', href: `/programma#dag-${day.day}` }, 'Alles over deze dag', el('span', { 'aria-hidden': 'true' }, ' →'))),
      );
    }),
  );
}

/** Wat is er nu bezig, en wat komt er straks (vandaag)? */
export function nowPlaying(days, at = new Date()) {
  const { date, time } = nowInGent(at);
  const day = days.find((d) => d.day === date);
  if (!day) return { day: null, now: [], next: null };
  const t = minutes(time);
  const timed = day.items.filter((i) => minutes(i.starts) !== null).sort((a, b) => minutes(a.starts) - minutes(b.starts));
  const now = timed.filter((i, idx) => {
    const start = minutes(i.starts);
    const end = minutes(i.ends) ?? (timed[idx + 1] ? minutes(timed[idx + 1].starts) : start + 120);
    return start <= t && t < (end === 0 ? 24 * 60 : end);
  });
  const next = timed.find((i) => minutes(i.starts) > t) ?? null;
  return { day, now, next };
}
