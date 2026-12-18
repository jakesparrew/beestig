// Verzoeknummers op één link: het LED-scherm (QR-codes, top 5 van de wachtrij, totaal) en het aanvraagformulier.
import qrcode from '/vendor/qrcode.mjs';
import { $, $$, animateMoney, el, euro, getJson, reducedMotion, wireDonateForm } from './common.js';
import { heroParticles, sparkBurst } from './motion.js';

const PLACES = 5;

wireDonateForm($('#donate-form'), { project: 'verzoeknummer' });

// Geen muispijl op het LED-scherm: ze verdwijnt na 3 seconden stilstand.
let idle;
const wake = () => {
  document.body.classList.remove('is-idle');
  clearTimeout(idle);
  idle = setTimeout(() => document.body.classList.add('is-idle'), 3000);
};
addEventListener('pointermove', wake);
wake();

const qr = qrcode(0, 'M');
qr.addData(`${location.origin}/verzoekjes`);
qr.make();
for (const node of $$('[data-qr]')) node.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
heroParticles($('#snow'));

let seen = null; // sleutels van de vorige top 5; null = eerste keer laden
const key = (r) => `${r.createdAt}|${r.song}`;

const row = (r, i, isNew) => {
  const node = el(
    'li',
    isNew ? { class: 'is-new' } : {},
    el('span', { class: 'pos' }, String(i + 1)),
    el('div', {}, el('p', { class: r.song.length > 26 ? 'song is-long' : 'song' }, r.song), el('p', { class: 'who' }, `Aangevraagd door ${r.name || 'een warme ziel'}`)),
    el('span', { class: 'amount' }, r.amountCents == null ? '' : euro(r.amountCents)),
  );
  // Vaste naam per verzoekje, zodat de browser de kaart naar haar nieuwe plaats laat glijden.
  node.style.viewTransitionName = `nummer-${r.createdAt.replace(/\D/g, '')}`;
  return node;
};

const freeRow = (i, isFirst) =>
  el(
    'li',
    { class: 'is-free' },
    el('span', { class: 'pos' }, String(i + 1)),
    isFirst ? el('div', {}, el('p', { class: 'song' }, 'Jouw nummer hier?'), el('p', { class: 'who' }, 'Kies wat de DJ draait, vanaf € 5')) : el('div'),
  );

function draw({ queue, waiting }, isNew) {
  $('#queue').replaceChildren(
    ...queue.map((r, i) => row(r, i, isNew(r))),
    ...Array.from({ length: PLACES - queue.length }, (_, n) => freeRow(queue.length + n, n === 0)),
  );
  const rest = waiting - queue.length;
  $('#more').textContent = rest > 0 ? `en nog ${rest} ${rest === 1 ? 'nummer' : 'nummers'} in de wachtrij` : '';
}

async function refresh() {
  let data;
  try {
    data = await getJson('/api/donations?verzoekjes=1');
  } catch {
    return; // Wifi even weg: laat staan wat er staat.
  }
  animateMoney($('#total'), data.totalCents);
  $('#goal').textContent = euro(data.goalCents);
  $('#meter').style.setProperty('--fill', `${Math.max(2, Math.min(100, (data.totalCents / data.goalCents) * 100))}%`);

  const keys = [...data.queue.map(key), data.waiting];
  if (seen && keys.join() === seen.join()) return;
  // Nieuw = minder dan een minuut geleden betaald (dus niet: opgeschoven nadat de DJ er een draaide).
  const before = seen;
  const isNew = (r) => before !== null && !before.includes(key(r)) && Date.now() - Date.parse(r.createdAt) < 60_000;
  seen = keys;
  // Niet laten glijden voor wie het formulier invult: tijdens de animatie reageert de pagina niet op een tik.
  const onScreen = innerWidth > 600 && scrollY < 10;
  if (before && onScreen && document.startViewTransition && !reducedMotion()) document.startViewTransition(() => draw(data, isNew));
  else draw(data, isNew);
  if (data.queue.some(isNew)) sparkBurst({ count: 160, spread: 1.2 });
}

refresh();
setInterval(refresh, 8000);
