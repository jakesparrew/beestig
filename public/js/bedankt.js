import { $, euro, getJson, renderCounter, share } from './common.js';
import { sparkBurst } from './motion.js';

const sessionId = new URLSearchParams(location.search).get('session_id');
let shareUrl = `${location.origin}/#doneer`;
let shareText = 'Ik deelde warmte met Gentse dak- en thuislozen via Een Beestig Warme Winter. Doe je mee?';

function wireShare() {
  $('#whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
  $('#facebook').href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`;
  $('#share').onclick = async () => {
    const result = await share({ title: 'Een Beestig Warme Winter', text: shareText, url: shareUrl });
    if (result) $('#share-status').textContent = result === 'link gekopieerd' ? 'Link gekopieerd. Plak hem waar je wilt!' : 'Bedankt om te delen!';
  };
}

async function checkGift(attempt = 0) {
  if (!sessionId) {
    $('#status-line').textContent = 'Bedankt voor je steun!';
    return;
  }
  const gift = await getJson(`/api/donate?session_id=${encodeURIComponent(sessionId)}`).catch(() => ({ status: 'unknown' }));
  if (gift.status === 'paid') {
    $('#status-line').textContent = 'Je gift is goed aangekomen';
    $('#thanks-text').textContent = `${gift.name ? `${gift.name}, je` : 'Je'} gift van ${euro(gift.amountCents)} voor "${gift.projectName}" is binnen. Alles gaat naar Gentse dak- en thuislozen, en elke euro blijft in Gent.`;
    if (gift.projectSlug === 'verzoeknummer') $('#thanks-text').textContent += ' Je nummer staat in de wachtrij van de DJ.';
    if (gift.projectSlug && gift.projectSlug !== 'warme-pot') {
      // Deel de actie, niet de startpagina: zo groeit de actie verder.
      shareUrl = `${location.origin}/actie/${encodeURIComponent(gift.projectSlug)}`;
      shareText = `Ik steunde "${gift.projectName}" voor Gentse dak- en thuislozen. Doe je mee?`;
      wireShare();
    }
    $('#receipt-link a').href = `/betaalbewijs?session_id=${encodeURIComponent(sessionId)}`;
    $('#receipt-link').hidden = false;
    sparkBurst({ y: innerHeight * 0.35, count: 140 });
    loadCounter();
  } else if (gift.status === 'processing' && attempt < 10) {
    // Bancontact bevestigt soms een paar seconden later.
    $('#status-line').textContent = 'Je betaling wordt nog bevestigd…';
    setTimeout(() => checkGift(attempt + 1), 3000);
  } else if (gift.status === 'processing') {
    $('#status-line').textContent = 'Je betaling wordt nog verwerkt. Je krijgt een mail zodra ze rond is.';
  } else {
    $('#status-line').textContent = 'Bedankt voor je steun!';
  }
}

async function loadCounter() {
  const data = await getJson('/api/donations').catch(() => null);
  if (!data) return;
  renderCounter(data);
  $('#mail-note').hidden = !data.mailOn;
}

wireShare();
loadCounter();
checkGift();
