import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as admin from '../api/admin.js';
import { isAdmin, isDj, isMcpClient } from '../api/_lib/auth.js';
import { signSession, verifySession } from '../api/_lib/accounts.js';

process.env.SESSION_SECRET = 'test-geheim-van-minstens-zestien-tekens';

test('een geldige sessie geeft de user-id terug', () => {
  const cookie = signSession('user-123');
  assert.equal(verifySession(cookie), 'user-123');
});

test('geknoeide, verlopen of vreemde sessies worden geweigerd', () => {
  const cookie = signSession('user-123');
  const [id, exp, sig] = cookie.split('.');
  assert.equal(verifySession(`user-999.${exp}.${sig}`), null, 'andere id');
  assert.equal(verifySession(`${id}.${Number(exp) + 100}.${sig}`), null, 'langer geldig gemaakt');
  assert.equal(verifySession(`${id}.${exp}.${sig[0] === 'x' ? 'y' : 'x'}${sig.slice(1)}`), null, 'handtekening');
  assert.equal(verifySession(cookie, Date.now() + 31 * 24 * 3600 * 1000), null, 'verlopen');
  assert.equal(verifySession('onzin'), null);
  assert.equal(verifySession(null), null);
});

test('een sessie van een ander geheim werkt niet', () => {
  const cookie = signSession('user-123');
  process.env.SESSION_SECRET = 'een-heel-ander-geheim-van-zestien';
  assert.equal(verifySession(cookie), null);
  process.env.SESSION_SECRET = 'test-geheim-van-minstens-zestien-tekens';
});

test('zonder (sterk genoeg) geheim zijn sessies uit', () => {
  const cookie = signSession('user-123');
  process.env.SESSION_SECRET = 'kort';
  assert.equal(verifySession(cookie), null);
  process.env.SESSION_SECRET = 'test-geheim-van-minstens-zestien-tekens';
});

test('MCP: alleen met het juiste, lange token', () => {
  const req = (auth) => new Request('http://x/api/mcp', { method: 'POST', headers: auth ? { authorization: auth } : {} });
  process.env.MCP_TOKEN = 'mcp-token-dat-lang-genoeg-is-123';
  assert.equal(isMcpClient(req('Bearer mcp-token-dat-lang-genoeg-is-123')), true);
  assert.equal(isMcpClient(req('Bearer fout')), false);
  assert.equal(isMcpClient(req()), false);
  process.env.MCP_TOKEN = 'kort';
  assert.equal(isMcpClient(req('Bearer kort')), false, 'te kort token = uit');
  delete process.env.MCP_TOKEN;
});

test('het DJ-wachtwoord opent alleen de wachtrij, niet het beheer', async () => {
  const before = { ADMIN_PASSWORD: process.env.ADMIN_PASSWORD, DJ_PASSWORD: process.env.DJ_PASSWORD };
  const req = (password, body) =>
    new Request('https://x.be/api/admin', {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', authorization: `Basic ${btoa(`beheer:${password}`)}` },
      body: body && JSON.stringify(body),
    });
  process.env.ADMIN_PASSWORD = 'geheim-beheer';
  process.env.DJ_PASSWORD = 'dj-test';
  assert.equal(isDj(req('dj-test')), true);
  assert.equal(isDj(req('fout')), false);
  assert.equal(await isAdmin(req('dj-test')), false);
  assert.equal((await admin.GET(req('dj-test'))).status, 401);
  for (const action of ['kassa', 'post-send', 'test-mail', 'status', 'bestaat-niet']) {
    assert.equal((await admin.POST(req('dj-test', { action }))).status, 401, action);
  }
  delete process.env.DJ_PASSWORD;
  assert.equal(isDj(req('')), false, 'zonder DJ_PASSWORD is die ingang dicht');
  for (const [key, value] of Object.entries(before)) value === undefined ? delete process.env[key] : (process.env[key] = value);
});
