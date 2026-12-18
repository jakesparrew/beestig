// Voor de DJ: de wachtrij van de verzoeknummers afvinken. Login: het DJ-wachtwoord, of dezelfde als /admin.
import { $, el, euro } from './common.js';
import { act, api, setRefresher, setUnauthorizedHandler, state, store, stored } from './admin-core.js';

setUnauthorizedHandler((message) => {
  $('#app').hidden = true;
  $('#login').hidden = false;
  $('#login-error').textContent = state.password ? message : '';
});

const button = (text, className, onclick) => {
  const node = el('button', { type: 'button', class: className }, text);
  node.onclick = () => {
    node.disabled = true;
    onclick().finally(() => (node.disabled = false));
  };
  return node;
};
const row = (r, ...buttons) =>
  el('li', {}, el('div', {}, el('strong', {}, r.song), `${r.name || 'Anoniem'}${r.amountCents ? ` · ${euro(r.amountCents)}` : ''}`), el('div', { class: 'actions-col' }, ...buttons));

async function load() {
  const { queue, played } = await api('POST', { action: 'songs' });
  $('#login').hidden = true;
  $('#app').hidden = false;
  $('#queue').replaceChildren(
    ...queue.map((r) =>
      row(
        r,
        button('Verberg', 'linkish', async () => confirm(`"${r.song}" verbergen? Het verdwijnt van het scherm en van de site.`) && act({ action: 'hide-donation', id: r.id }, 'Verborgen')),
        button('Gedraaid', 'btn btn-warm btn-small', () => act({ action: 'song-played', id: r.id }, 'Gedraaid')),
      ),
    ),
  );
  if (!queue.length) $('#queue').append(el('li', {}, 'Nog geen verzoekjes in de wachtrij.'));
  $('#played').replaceChildren(...played.map((r) => row(r, button('Zet terug', 'linkish', () => act({ action: 'song-played', id: r.id, played: false }, 'Teruggezet')))));
}
setRefresher(load);

$('#login').addEventListener('submit', async (event) => {
  event.preventDefault();
  state.password = new FormData(event.target).get('password');
  try {
    await load();
    store(state.password);
  } catch (error) {
    $('#login-error').textContent = error.message;
  }
});

state.password = stored();
load().catch(() => {});
setInterval(() => !$('#app').hidden && load().catch(() => {}), 10_000);
