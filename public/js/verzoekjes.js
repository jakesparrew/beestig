// LED-scherm met de verzoeknummers: QR-code links en rechts, de top 5 van de wachtrij en het totaal.
import qrcode from '/vendor/qrcode.mjs';
import { $, $$, animateMoney, el, euro, getJson } from './common.js';
import { sparkBurst } from './motion.js';

const qr = qrcode(0, 'M');
qr.addData(`${location.origin}/actie/verzoeknummer#geef`);
qr.make();
for (const node of $$('[data-qr]')) node.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true });

let seen = null; // sleutels van de vorige top 5; null = eerste keer laden
const key = (r) => `${r.createdAt}|${r.song}`;

async function refresh() {
  let data;
  try {
    data = await getJson('/api/donations?verzoekjes=1');
  } catch {
    return; // Wifi even weg: laat staan wat er staat.
  }
  animateMoney($('#total'), data.totalCents);
  $('#goal').textContent = `van ${euro(data.goalCents)}`;
  $('#bar').style.width = `${Math.max(2, Math.min(100, (data.totalCents / data.goalCents) * 100))}%`;

  const keys = data.queue.map(key);
  if (seen && keys.join() === seen.join()) return showMore(data);
  // Nieuw = minder dan een minuut geleden betaald (dus niet: opgeschoven nadat de DJ er een draaide).
  const isNew = (r) => seen !== null && !seen.includes(key(r)) && Date.now() - Date.parse(r.createdAt) < 60_000;
  $('#queue').replaceChildren(
    ...data.queue.map((r, i) =>
      el(
        'li',
        isNew(r) ? { class: 'is-new' } : {},
        el('b', {}, String(i + 1)),
        el('div', {}, el('p', { class: r.song.length > 28 ? 'song is-long' : 'song' }, r.song), el('p', { class: 'who' }, `Aangevraagd door ${r.name || 'een warme ziel'}`)),
        el('span', { class: 'amount' }, r.amountCents == null ? '' : euro(r.amountCents)),
      ),
    ),
  );
  if (data.queue.some(isNew)) sparkBurst({ count: 140, spread: 1.2 });
  seen = keys;
  showMore(data);
}

function showMore({ waiting, queue }) {
  const rest = waiting - queue.length;
  $('#more').textContent = !waiting
    ? 'De wachtrij is leeg. Scan de QR-code en kies het eerste nummer!'
    : rest > 0
      ? `en nog ${rest} ${rest === 1 ? 'nummer' : 'nummers'} in de wachtrij`
      : '';
}

refresh();
setInterval(refresh, 8000);
