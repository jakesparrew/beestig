// /betaalbewijs?session_id=cs_…: een bewijs van betaling voor een online gift, om af te drukken of als PDF te bewaren.
// Dit is uitdrukkelijk géén fiscaal attest (zie de FAQ op de homepagina).
import { $, el, euro, getJson, initAccountNav } from './common.js';

/*
 * Gegevens van de ontvanger. PLAATSHOUDERS: het ondernemingsnummer en de zetel van Dekenij Beestig vzw
 * moeten nog aangevuld worden door de organisatie. Vul ze hier in, dan staan ze op elk bewijs.
 */
const RECEIVER = {
  name: 'Dekenij Beestig vzw',
  enterpriseNumber: null, // bv. '0123.456.789'
  address: null, // bv. 'Straat 1, 9000 Gent'
  email: 'dekenijbeestig@gmail.com',
};

const sessionId = new URLSearchParams(location.search).get('session_id') ?? '';
const box = $('#receipt');
const extra = $('#receipt-extra');
let gift = null;

const longDate = (iso) =>
  new Date(iso).toLocaleDateString('nl-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', year: 'numeric' });

function row(label, value) {
  return el('div', {}, el('dt', {}, label), el('dd', {}, value));
}

function render() {
  const payer = extra.payer.value.trim();
  const vat = extra.vat.value.trim();
  box.replaceChildren(
    el(
      'header',
      { class: 'receipt-head' },
      el('img', { src: '/img/logo-liggend.png', width: 1200, height: 440, alt: 'Dekenij Beestig: Een Beestig Warme Winter' }),
      el('div', {}, el('h2', {}, 'Bewijs van betaling'), el('p', { class: 'small' }, 'Een Beestig Warme Winter · Oude Beestenmarkt, Gent · december 2026')),
    ),
    el(
      'dl',
      { class: 'receipt-rows' },
      row('Bedrag', el('strong', {}, euro(gift.amountCents))),
      row('Datum van betaling', gift.paidAt ? longDate(gift.paidAt) : 'onbekend'),
      row('Omschrijving', `Gift voor "${gift.projectName}", ten voordele van Gentse jongeren zonder thuis`),
      row('Betaald aan', [
        RECEIVER.name,
        RECEIVER.enterpriseNumber ? `, ondernemingsnummer ${RECEIVER.enterpriseNumber}` : '',
        RECEIVER.address ? `, ${RECEIVER.address}` : '',
      ].join('')),
      payer ? row('Betaald door', vat ? `${payer} (${vat})` : payer) : vat ? row('Ondernemings- of btw-nummer', vat) : null,
      row('Betaald via', 'Stripe (online betaling)'),
      row('Referentie', el('code', {}, gift.reference)),
    ),
    el(
      'p',
      { class: 'receipt-note' },
      el('strong', {}, 'Dit is geen fiscaal attest. '),
      'Een gift aan deze actie geeft geen recht op belastingvermindering. Dit document bevestigt alleen dat de betaling ontvangen is. Vragen? Mail ',
      RECEIVER.email,
      ' en vermeld de referentie.',
    ),
  );
}

async function load() {
  if (!/^cs_[A-Za-z0-9_]{10,200}$/.test(sessionId)) {
    $('#receipt-status').textContent = 'Deze link is niet volledig. Open het betaalbewijs via de link op de bedankpagina, in je bedankmail of in je account.';
    return;
  }
  const result = await getJson(`/api/donate?session_id=${encodeURIComponent(sessionId)}`).catch(() => null);
  if (result?.status !== 'paid') {
    $('#receipt-status').textContent =
      result?.status === 'processing'
        ? 'Je betaling wordt nog verwerkt. Probeer het over een paar minuten opnieuw.'
        : 'We vonden geen afgeronde betaling bij deze link. Vragen? Mail ' + RECEIVER.email + '.';
    return;
  }
  gift = result;
  render();
  $('#print').disabled = false;
}

extra.addEventListener('input', () => gift && render());
extra.addEventListener('submit', (event) => event.preventDefault());
$('#print').addEventListener('click', () => window.print());
initAccountNav();
load();
