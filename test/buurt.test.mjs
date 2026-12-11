import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FORMS, NEIGHBOURHOOD_STREETS, parseRegistration, publicForms, statusLabel, TICKET_LINKS } from '../api/_lib/forms.js';
import { receiptDetails } from '../api/_lib/gifts.js';
import { donationThanks, registrationApproved, registrationNotice } from '../api/_lib/mail.js';

const before = new Date('2026-12-02T12:00:00+01:00');
const home = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const brunch = { kind: 'brunch', name: 'An', email: 'an@example.be', people: 2, street: 'Zilverenberg', number: '4/001' };

test('kerstbrunch: alleen straten uit de buurt, adres en aantal personen verplicht', () => {
  assert.equal(parseRegistration(brunch, before).data.street, 'Zilverenberg');
  assert.match(parseRegistration({ ...brunch, street: 'Veldstraat' }, before).error, /straat/i);
  assert.match(parseRegistration({ ...brunch, street: '' }, before).error, /straat/i);
  assert.match(parseRegistration({ ...brunch, number: '' }, before).error, /huisnummer/i);
  assert.match(parseRegistration({ ...brunch, people: '' }, before).error, /personen/i);
});

test('kerstbrunch is gratis en pas definitief na goedkeuring', () => {
  const spec = publicForms(before).brunch;
  assert.equal(spec.approval, true);
  assert.match(spec.intro, /gratis/i);
  assert.match(spec.confirmation, /nog niet definitief/i);
  assert.equal(publicForms(before).quiz.approval, false);
});

test('status voor de bezoeker: wacht op goedkeuring, goedgekeurd', () => {
  assert.equal(statusLabel('brunch', 'nieuw'), 'wacht op goedkeuring');
  assert.equal(statusLabel('brunch', 'bevestigd'), 'goedgekeurd');
  assert.equal(statusLabel('quiz', 'nieuw'), 'nieuw');
});

test('de stratenlijst op de homepagina is dezelfde als in het formulier', () => {
  const block = home.match(/<ul class="streets" id="streets">([\s\S]*?)<\/ul>/);
  assert.ok(block, 'stratenlijst gevonden op de homepagina');
  const shown = [...block[1].matchAll(/<li>(.*?)<\/li>/g)].map((m) => m[1]);
  assert.deepEqual(shown, NEIGHBOURHOOD_STREETS);
});

test('quiz: € 30 per ploeg van maximaal 4; bingo: all-in of per ronde', () => {
  const quiz = { kind: 'quiz', team: 'De Beesten', name: 'A', email: 'a@b.be' };
  assert.ok(parseRegistration({ ...quiz, people: 4 }, before).data);
  assert.match(parseRegistration({ ...quiz, people: 5 }, before).error, /tussen 1 en 4/);
  assert.match(FORMS.quiz.price, /€ 30/);

  const bingo = { kind: 'bingo', name: 'A', email: 'a@b.be', people: 2 };
  assert.match(parseRegistration(bingo, before).error, /Hoe speel je/);
  const [allIn, perRonde] = FORMS.bingo.fields.ticket.choice;
  assert.match(allIn, /10 rondes.*€ 25/);
  assert.match(perRonde, /€ 3/);
  assert.equal(parseRegistration({ ...bingo, ticket: perRonde }, before).data.ticket, perRonde);
});

test('Ticketbalie: quiz en bingo hebben een link, ook in het formulier', () => {
  for (const kind of ['quiz', 'bingo']) {
    assert.match(TICKET_LINKS[kind], /^https:\/\/ticketbalie\.com\//);
    assert.equal(publicForms(before)[kind].ticketUrl, TICKET_LINKS[kind]);
  }
});

test('vrijwilligers: één of meer dagen, met 8 uur, € 40, maaltijd en drankbonnen', () => {
  const { intro, fields } = FORMS.vrijwilliger;
  assert.match(intro, /8 uur/);
  assert.match(intro, /€ 40/);
  assert.match(intro, /maaltijd/);
  assert.match(intro, /drankbonnen/);
  const ok = parseRegistration({ kind: 'vrijwilliger', name: 'A', email: 'a@b.be', days: ['Vr 18 december', 'Di 22 december'] }, before);
  assert.deepEqual(ok.data.days, ['Vr 18 december', 'Di 22 december']);
  assert.ok(fields.days.multi.length >= 5);
});

test('mails: melding vraagt om goed te keuren, goedkeuringsmail bevestigt', () => {
  const { data } = parseRegistration(brunch, before);
  assert.match(registrationNotice({ kind: 'brunch', data, site: 'https://x' }).text, /Nog goed te keuren/);
  assert.doesNotMatch(registrationNotice({ kind: 'contact', data: { name: 'A', email: 'a@b.be' }, site: 'https://x' }).text, /goed te keuren/);
  const mail = registrationApproved({ kind: 'brunch', data, site: 'https://x' });
  assert.match(mail.subject, /Goedgekeurd/);
  assert.match(mail.text, /Zilverenberg/);
});

test('betaalbewijs: datum en referentie uit Stripe, nooit een fiscaal attest', () => {
  const details = receiptDetails({ id: 'cs_test_123', created: 1766140800, payment_intent: 'pi_abc', currency: 'eur' });
  assert.deepEqual(details, { paidAt: '2025-12-19T10:40:00.000Z', reference: 'pi_abc', currency: 'EUR' });
  assert.equal(receiptDetails({ id: 'cs_x', payment_intent: null }).reference, 'cs_x');
  const mail = donationThanks({ name: 'An', amountCents: 2500, projectName: 'De Warme Pot', projectSlug: 'warme-pot', site: 'https://x', receiptUrl: 'https://x/betaalbewijs?session_id=cs_1' });
  assert.match(mail.text, /betaalbewijs\?session_id=cs_1/);
  assert.match(mail.text, /geen fiscaal attest/);
});

test('geen foto\'s van Café Copain meer als sfeerbeeld op de homepagina', () => {
  for (const name of ['drukte', 'proost', 'oesters', 'samen', 'feest']) assert.doesNotMatch(home, new RegExp(`/img/${name}`), name);
  assert.match(home, /logo-dekenij\.png/);
  assert.match(home, /beestig-festival/);
});

test('grondplan: het nieuwe plan van Communicatie, liggend en voor gsm', () => {
  assert.match(home, /\/img\/grondplan\.jpg/);
  assert.match(home, /\/img\/grondplan-gsm\.jpg/);
  assert.doesNotMatch(home, /<svg class="plan"/);
});

test('zolang er geen sponsors zijn: de cafés bovenaan en onderaan, drankenpartners bij de sponsors; geen Diamond', () => {
  const top = home.match(/<section class="cowork-band logo-band"[^>]*>([\s\S]*?)<\/section>/);
  assert.ok(top, 'band bovenaan gevonden');
  assert.ok(home.indexOf('logo-band') < home.indexOf('id="programma"'), 'band staat bovenaan');
  for (const cafe of ['copain', 'claw', 'barbroos', 'guido']) assert.match(top[1], new RegExp(`/img/logos/${cafe}\\.`));
  assert.doesNotMatch(home, /diamond/i);
  assert.doesNotMatch(home, /Jouw logo hier<\/span>/);
  const wall = home.slice(home.indexOf('Ik wil sponsoren'), home.indexOf('id="wie"'));
  assert.match(wall, /id="partners" hidden/);
  for (const p of ['abinbev', 'coca-cola', 'duvel-moortgat', 'logo-stad-gent']) assert.match(wall, new RegExp(p));
  assert.match(home, /<strong>Met dank aan<\/strong> Café Copain, BarBroos, Café Guido, CLAW, Oh Lala voor de versiering/);
});

test('iets doen op het plein: wat, welke dag, pas definitief na goedkeuring', () => {
  const spec = publicForms(before).plein;
  assert.equal(spec.approval, true);
  assert.match(spec.confirmation, /nog niet definitief/i);
  const ok = { kind: 'plein', name: 'A', email: 'a@b.be', what: 'Kerstkoor', description: 'We zingen en halen geld op.', days: ['Za 19 december'], people: 12, rules: true };
  const { data } = parseRegistration(ok, before);
  assert.deepEqual(data.days, ['Za 19 december']);
  assert.match(parseRegistration({ ...ok, days: [] }, before).error, /dag/);
  assert.match(parseRegistration({ ...ok, what: '' }, before).error, /Wat wil je doen/);
  assert.match(parseRegistration({ ...ok, rules: false }, before).error, /akkoord/);
  const mail = registrationApproved({ kind: 'plein', data, site: 'https://x' });
  assert.match(mail.text, /iets te doen op het plein is goedgekeurd/);
  assert.doesNotMatch(mail.text, /brunch/i);
  assert.match(registrationApproved({ kind: 'brunch', data: parseRegistration(brunch, before).data, site: 'https://x' }).text, /19 december/);
  assert.match(home, /data-form="plein"/);
});

test('advertentieplek voor de Goud-sponsors midden op de pagina', () => {
  const ad = home.indexOf('data-ad-goud');
  assert.ok(ad > home.indexOf('id="grondplan"') && ad < home.indexOf('id="sponsors"'));
});

test('programma: ten voordele van de drie organisaties; band met steuners bij het goede doel', () => {
  const prog = home.slice(home.indexOf('id="programma"'), home.indexOf('id="grondplan"'));
  assert.match(prog, /Ten voordele van/);
  for (const org of ['Gent Samen Solidair', 'Reno vzw', 'Hospitality Hotel']) assert.match(prog, new RegExp(org));
  assert.doesNotMatch(home, /Exit vzw/);
  assert.doesNotMatch(home, /stelt een van de vier organisaties zich voor/);
  const cause = home.slice(home.indexOf('id="goede-doel"'), home.indexOf('id="doel-titel"'));
  assert.match(cause, /data-supporters/);
  assert.match(cause, /Zij steunen al/);
});

test('terug-knoppen: nav.js op elke publieke pagina', () => {
  for (const page of ['index', 'account', 'actie', 'bedankt', 'betaald', 'betaalbewijs', 'nieuws', 'privacy', 'programma', 'vrijwilligers', '404']) {
    const html = readFileSync(new URL(`../public/${page}.html`, import.meta.url), 'utf8');
    assert.match(html, /<script type="module" src="\/js\/nav\.js"><\/script>/, page);
  }
  const nav = readFileSync(new URL('../public/js/nav.js', import.meta.url), 'utf8');
  assert.match(nav, /Terug naar de hoofdpagina/);
  assert.match(nav, /Naar boven/);
});

test('verzoeknummers staan bij wat naar het goede doel gaat', () => {
  const list = home.slice(home.indexOf('Wat gaat naar het goede doel?'));
  assert.match(list.slice(0, 800), /Alle inkomsten van de verzoeknummers/);
});

test('makersmarkt of closet sale: kiezen tussen maandag en dinsdag', () => {
  assert.deepEqual(FORMS.makers.fields.day.choice, ['Makersmarkt, maandag 21 december', 'Closet sale, dinsdag 22 december', 'Allebei']);
});
