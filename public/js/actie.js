import { $, $$, el, euro, getJson, initAccountNav, markDonationsClosed, paragraphs, renderCounter, renderWall, share, wireDonateForm } from './common.js';
import { reveal } from './motion.js';
import { wireRegistrations } from './register.js';

const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] ?? '');
const url = `${location.origin}/actie/${encodeURIComponent(slug)}`;
const form = $('#donate-form');

/** Verzoeknummer (QR-code op het LED-scherm): eerst het nummer en je naam, dan het bedrag, vanaf € 5. */
function songForm() {
  $('#geef-titel').textContent = 'Vraag je nummer aan';
  const song = $('[name=message]', form);
  const name = $('[name=name]', form);
  song.required = true;
  song.placeholder = 'bv. Wham! - Last Christmas';
  $('.label-text', song.parentNode).replaceChildren('Welk nummer wil je horen? ', el('span', { class: 'optional' }, '(artiest en titel)'));
  $('.label-text', name.parentNode).replaceChildren('Je naam ', el('span', { class: 'optional' }, '(komt met je nummer op het grote scherm)'));
  $('fieldset', form).before(song.parentNode, name.parentNode);
  $$('[name=amount]', form).forEach((radio, i) => {
    const euros = [5, 10, 20, 50][i];
    radio.value = euros * 100;
    radio.nextElementSibling.textContent = `€ ${euros}`;
  });
  const slider = $('.amount-slider input', form);
  slider.min = 5;
  slider.setAttribute('aria-label', 'Schuif naar een bedrag tussen 5 en 50 euro');
  $('.amount-slider p span', form).textContent = '€ 5';
  const custom = $('[name=custom]', form);
  custom.value = 10;
  $('.optional', custom.parentNode).textContent = '(vanaf € 5; wie meer geeft, staat hoger in de wachtrij)';
  $('button[type=submit]', form).firstChild.data = 'Vraag aan voor';
}
if (slug === 'verzoeknummer') songForm();

wireDonateForm(form, { project: slug });
wireRegistrations();
initAccountNav();
reveal();

async function load() {
  let data;
  try {
    data = await getJson(`/api/donations?voor=${encodeURIComponent(slug)}`);
  } catch {
    return;
  }
  const project = data.projects.find((p) => p.slug === slug);
  if (!project) {
    $('#not-found').hidden = false;
    $('#geef').hidden = true;
    $('.share-row').hidden = true;
    return;
  }

  document.title = `${project.name} · Een Beestig Warme Winter`;
  $('#action-name').textContent = project.name;
  $('#action-description').replaceChildren(...paragraphs(project.description || ''));
  if (project.ownerName) {
    const owner = $('#action-owner');
    owner.textContent = `Een actie van ${project.ownerName}`;
    owner.hidden = false;
  }
  $('#action-total').textContent = euro(project.totalCents);
  $('#action-count').textContent = `opgehaald via deze actie · ${project.count === 1 ? '1 gift' : `${project.count} giften`}`;
  // Eerst de algemene teller (alle acties samen), daarna de doelbalk van deze actie zelf.
  renderCounter(data, $('.action-meter'));
  if (project.goalCents) {
    const pct = Math.min(100, (project.totalCents / project.goalCents) * 100);
    const meter = $('#action-goal-meter');
    meter.style.setProperty('--fill', `${pct}%`);
    meter.hidden = false;
    const left = project.goalCents - project.totalCents;
    const text = $('#action-goal-text');
    text.textContent = left > 0 ? `Doel: ${euro(project.goalCents)} · nog ${euro(left)} te gaan` : `Doel van ${euro(project.goalCents)} bereikt! Elke extra euro is mooi meegenomen.`;
    text.hidden = false;
  }
  renderWall($('#wall'), data.recent, data.top);
  if (!data.donationsOpen) markDonationsClosed(form);

  const text = `Ik steun "${project.name}" voor Gentse dak- en thuislozen. Doe je mee?`;
  $('#whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  $('#facebook').href = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  $('#mail').href = `mailto:?subject=${encodeURIComponent(project.name)}&body=${encodeURIComponent(`${text}\n\n${url}`)}`;
  $('#share').onclick = async () => {
    const result = await share({ title: project.name, text, url });
    if (result) $('#share-status').textContent = result === 'link gekopieerd' ? 'Link gekopieerd. Plak hem waar je wilt!' : 'Bedankt om te delen!';
  };
}

load();
setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
