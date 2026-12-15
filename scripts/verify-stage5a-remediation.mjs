#!/usr/bin/env node
/**
 * Real-environment verification for Stage 5a Remediation (PRD Part 2 §4 steps
 * 7–10). Talks to the running local Supabase stack over HTTP, like a browser
 * would:
 *
 *   1. anonymous sign-in through GoTrue  → real JWT, check its claims;
 *   2. anonymous reads over PostgREST    → 34 theses / 76 events / 12 reviews /
 *                                          6 trades / 4 thesis-trades links;
 *   3. anonymous write attempts          → refused, returned rows empty;
 *   4. registered user sign-up + reads   → sees no demo data, writes refused;
 *   5. bare anon role (no user JWT)      → no access, no RPCs.
 *
 * Coordinates come from `.env.local` (the same two values the app uses); the
 * local stack's keys are fixed defaults, so no credentials are committed here.
 *
 * Run:  npm run verify:demo
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function readEnvLocal() {
  const text = readFileSync(join(root, '.env.local'), 'utf8');
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = readEnvLocal();
const URL_BASE = process.env.MIRROR_API_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.MIRROR_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!URL_BASE || !ANON_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local');
  process.exit(2);
}

let failed = 0;
let passed = 0;
const rows = [];

function check(name, ok, detail) {
  if (ok) passed += 1;
  else failed += 1;
  rows.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  console.log(rows[rows.length - 1]);
}

async function req(path, { method = 'GET', token, body, headers = {}, auth = true } = {}) {
  const h = { apikey: ANON_KEY, ...headers };
  if (auth) h.Authorization = `Bearer ${token ?? ANON_KEY}`;
  if (body !== undefined) h['content-type'] = 'application/json';
  const res = await fetch(`${URL_BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, json };
}

function decodeJwt(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

async function restGetRowCount(table, token, select = 'id', filter = '') {
  const r = await req(`/rest/v1/${table}?select=${select}${filter}`, { token });
  if (!Array.isArray(r.json)) return { count: -1, status: r.status, raw: r.json };
  return { count: r.json.length, status: r.status, data: r.json };
}

async function main() {
  // ---------- 1. real anonymous sign-in -------------------------------
  const anonSignup = await req('/auth/v1/signup', {
    method: 'POST',
    auth: false,
    body: { data: {}, gotrue_meta_security: {} },
  });
  const anonSession = anonSignup.json;
  const anonToken = anonSession?.access_token;
  const anonUser = anonSession?.user ?? {};
  check(
    'GoTrue: anonymous sign-in returns a session',
    anonSignup.status === 200 && typeof anonToken === 'string',
    `status ${anonSignup.status}`,
  );
  check(
    'GoTrue: anonymous user carries is_anonymous=true',
    anonUser.is_anonymous === true && anonUser.role === 'authenticated' && !!anonUser.id,
    `id=${anonUser.id} role=${anonUser.role} is_anonymous=${anonUser.is_anonymous}`,
  );
  const anonClaims = decodeJwt(anonToken);
  check(
    'JWT: anonymous token has role=authenticated, is_anonymous=true, real sub',
    anonClaims.role === 'authenticated' &&
      anonClaims.is_anonymous === true &&
      anonClaims.sub === anonUser.id,
    `sub=${anonClaims.sub} role=${anonClaims.role} is_anonymous=${anonClaims.is_anonymous}`,
  );

  // ---------- 2. anonymous reads --------------------------------------
  const anonTheses = await restGetRowCount('theses', anonToken);
  const anonEvents = await restGetRowCount('thesis_events', anonToken);
  const anonReviews = await restGetRowCount('reviews', anonToken);
  const anonTrades = await restGetRowCount('trades', anonToken, 'id,user_id,asset_symbol,price');
  const anonLinks = await restGetRowCount('thesis_trades', anonToken, 'thesis_id,trade_id,user_id');
  const anonView = await restGetRowCount('thesis_with_demo', anonToken, 'id,is_demo');
  check('REST anon: reads 34 theses', anonTheses.count === 34, `count=${anonTheses.count}`);
  check('REST anon: reads 76 events', anonEvents.count === 76, `count=${anonEvents.count}`);
  check('REST anon: reads 12 reviews', anonReviews.count === 12, `count=${anonReviews.count}`);
  check('REST anon: reads 6 trades', anonTrades.count === 6, `count=${anonTrades.count}`);
  check('REST anon: reads 4 thesis-trades links', anonLinks.count === 4, `count=${anonLinks.count}`);
  check(
    'REST anon: thesis_with_demo marks all 34 rows is_demo=true',
    anonView.count === 34 && anonView.data.every((r) => r.is_demo === true),
    `count=${anonView.count}`,
  );
  const demoUserIds = [...new Set((anonTrades.data ?? []).map((t) => t.user_id))];
  check(
    'REST anon: every visible trade is owned by one demo user',
    demoUserIds.length === 1,
    `owner=${demoUserIds.join(',')}`,
  );
  const demoUserId = demoUserIds[0];
  const demoTrade = (anonTrades.data ?? [])[0];
  const demoThesisId = (anonTheses.data ?? [])[0]?.id;
  const demoLink = (anonLinks.data ?? [])[0];

  // ---------- 3. anonymous write attempts -----------------------------
  const rpcCalls = [
    ['submit_thesis', {
      p_asset_symbol: 'BTC', p_market: 'CRYPTO', p_claim: 'sneaky', p_probability: 50,
      p_resolve_at: new Date(Date.now() + 86_400_000).toISOString(), p_thesis_text: 'sneaky',
    }],
    ['append_update', { p_thesis_id: demoThesisId, p_update_text: 'sneaky' }],
    ['resolve_thesis', { p_thesis_id: demoThesisId, p_outcome: true }],
    ['cancel_thesis', { p_thesis_id: demoThesisId, p_reason: 'sneaky' }],
    ['submit_review', { p_thesis_id: demoThesisId, p_thesis_regret: 5 }],
  ];
  for (const [fn, args] of rpcCalls) {
    const r = await req(`/rest/v1/rpc/${fn}`, { method: 'POST', token: anonToken, body: args });
    // PostgREST maps an unhandled `raise exception` to HTTP 500 even when the
    // SQLSTATE is the domain code the function chose; the code is the contract.
    check(
      `REST anon: rpc/${fn} refused with 55000`,
      r.status >= 400 && r.json?.code === '55000',
      `status ${r.status} code ${r.json?.code}`,
    );
  }

  const forgedTrade = await req('/rest/v1/trades', {
    method: 'POST',
    token: anonToken,
    body: {
      user_id: demoUserId, asset_symbol: 'BTC', side: 'buy', quantity: 1, price: 60000,
      currency: 'USDT', traded_at: new Date().toISOString(),
    },
  });
  check(
    'REST anon: INSERT trades with forged user_id is refused',
    forgedTrade.status >= 400 && forgedTrade.json?.code === '42501',
    `status ${forgedTrade.status} code ${forgedTrade.json?.code}`,
  );

  const forgedLink = await req('/rest/v1/thesis_trades', {
    method: 'POST',
    token: anonToken,
    body: { thesis_id: demoLink.thesis_id, trade_id: demoLink.trade_id, user_id: demoUserId },
  });
  check(
    'REST anon: INSERT thesis_trades is refused',
    forgedLink.status >= 400 && forgedLink.json?.code === '42501',
    `status ${forgedLink.status} code ${forgedLink.json?.code}`,
  );

  const patchTrade = await req(`/rest/v1/trades?id=eq.${demoTrade.id}`, {
    method: 'PATCH',
    token: anonToken,
    headers: { Prefer: 'return=representation' },
    body: { price: 1 },
  });
  check(
    'REST anon: UPDATE trades touches 0 rows',
    Array.isArray(patchTrade.json) && patchTrade.json.length === 0,
    `status ${patchTrade.status} rows=${Array.isArray(patchTrade.json) ? patchTrade.json.length : '?'}`,
  );

  const deleteTrade = await req(`/rest/v1/trades?id=eq.${demoTrade.id}`, {
    method: 'DELETE',
    token: anonToken,
    headers: { Prefer: 'return=representation' },
  });
  check(
    'REST anon: DELETE trades removes 0 rows',
    Array.isArray(deleteTrade.json) && deleteTrade.json.length === 0,
    `status ${deleteTrade.status} rows=${Array.isArray(deleteTrade.json) ? deleteTrade.json.length : '?'}`,
  );

  const patchLink = await req(
    `/rest/v1/thesis_trades?thesis_id=eq.${demoLink.thesis_id}&trade_id=eq.${demoLink.trade_id}`,
    { method: 'PATCH', token: anonToken, headers: { Prefer: 'return=representation' }, body: { user_id: demoUserId } },
  );
  check(
    'REST anon: UPDATE thesis_trades touches 0 rows',
    Array.isArray(patchLink.json) && patchLink.json.length === 0,
    `status ${patchLink.status}`,
  );

  const deleteLink = await req(
    `/rest/v1/thesis_trades?thesis_id=eq.${demoLink.thesis_id}&trade_id=eq.${demoLink.trade_id}`,
    { method: 'DELETE', token: anonToken, headers: { Prefer: 'return=representation' } },
  );
  check(
    'REST anon: DELETE thesis_trades removes 0 rows',
    Array.isArray(deleteLink.json) && deleteLink.json.length === 0,
    `status ${deleteLink.status}`,
  );

  const patchThesis = await req(`/rest/v1/theses?id=eq.${demoThesisId}`, {
    method: 'PATCH', token: anonToken, body: { probability: 50 },
  });
  check(
    'REST anon: UPDATE theses is refused (no table grant)',
    patchThesis.status >= 400,
    `status ${patchThesis.status} code ${patchThesis.json?.code}`,
  );

  const anonRpcDemoId = await req('/rest/v1/rpc/demo_user_id', {
    method: 'POST', token: anonToken, body: {},
  });
  check(
    'REST anon: rpc/demo_user_id is not callable',
    anonRpcDemoId.status >= 400,
    `status ${anonRpcDemoId.status} code ${anonRpcDemoId.json?.code}`,
  );

  // state after attempts
  const afterTrades = await restGetRowCount('trades', anonToken);
  const afterLinks = await restGetRowCount('thesis_trades', anonToken, 'thesis_id,trade_id');
  const afterTheses = await restGetRowCount('theses', anonToken);
  check(
    'REST anon: demo state unchanged after write attempts (6/4/34)',
    afterTrades.count === 6 && afterLinks.count === 4 && afterTheses.count === 34,
    `trades=${afterTrades.count} links=${afterLinks.count} theses=${afterTheses.count}`,
  );

  // ---------- 4. registered user ---------------------------------------
  const email = `verify-${Date.now()}@example.test`;
  const regSignup = await req('/auth/v1/signup', {
    method: 'POST', auth: false, body: { email, password: 'password123' },
  });
  const regSession = regSignup.json;
  const regToken = regSession?.access_token;
  check(
    'GoTrue: registered user sign-up returns a session',
    regSignup.status === 200 && typeof regToken === 'string',
    `status ${regSignup.status}`,
  );
  const regClaims = decodeJwt(regToken);
  check(
    'JWT: registered token has role=authenticated and no is_anonymous=true',
    regClaims.role === 'authenticated' && regClaims.is_anonymous !== true && !!regClaims.sub,
    `sub=${regClaims.sub} role=${regClaims.role} is_anonymous=${regClaims.is_anonymous}`,
  );
  check(
    'JWT: anonymous and registered subs are different identities',
    regClaims.sub !== anonClaims.sub,
  );

  const regTheses = await restGetRowCount('theses', regToken);
  const regEvents = await restGetRowCount('thesis_events', regToken);
  const regReviews = await restGetRowCount('reviews', regToken);
  const regTrades = await restGetRowCount('trades', regToken);
  const regLinks = await restGetRowCount('thesis_trades', regToken, 'thesis_id,trade_id');
  const regView = await restGetRowCount('thesis_with_demo', regToken);
  check('REST registered: sees 0 demo theses', regTheses.count === 0, `count=${regTheses.count}`);
  check('REST registered: sees 0 demo events', regEvents.count === 0, `count=${regEvents.count}`);
  check('REST registered: sees 0 demo reviews', regReviews.count === 0, `count=${regReviews.count}`);
  check('REST registered: sees 0 demo trades', regTrades.count === 0, `count=${regTrades.count}`);
  check('REST registered: sees 0 demo thesis-trades', regLinks.count === 0, `count=${regLinks.count}`);
  check('REST registered: thesis_with_demo returns 0 demo rows', regView.count === 0, `count=${regView.count}`);

  const regVerify = await req('/rest/v1/rpc/verify_thesis', {
    method: 'POST', token: regToken, body: { p_thesis_id: demoThesisId },
  });
  check(
    'REST registered: verify_thesis on a demo thesis is P0002 not_found',
    regVerify.status >= 400 && regVerify.json?.code === 'P0002',
    `status ${regVerify.status} code ${regVerify.json?.code}`,
  );

  const regDemoId = await req('/rest/v1/rpc/demo_user_id', {
    method: 'POST', token: regToken, body: {},
  });
  check(
    'REST registered: rpc/demo_user_id is not callable',
    regDemoId.status >= 400,
    `status ${regDemoId.status} code ${regDemoId.json?.code}`,
  );

  const regPatchDemo = await req(`/rest/v1/trades?id=eq.${demoTrade.id}`, {
    method: 'PATCH', token: regToken, headers: { Prefer: 'return=representation' }, body: { price: 1 },
  });
  check(
    'REST registered: UPDATE on a demo trade touches 0 rows',
    regPatchDemo.status < 300 && Array.isArray(regPatchDemo.json) && regPatchDemo.json.length === 0,
    `status ${regPatchDemo.status} rows=${Array.isArray(regPatchDemo.json) ? regPatchDemo.json.length : '?'}`,
  );

  const regLinkDemo = await req('/rest/v1/thesis_trades', {
    method: 'POST', token: regToken,
    body: { thesis_id: demoLink.thesis_id, trade_id: demoLink.trade_id },
  });
  check(
    'REST registered: linking a demo thesis/trade is refused',
    regLinkDemo.status >= 400 && regLinkDemo.json?.code === '42501',
    `status ${regLinkDemo.status} code ${regLinkDemo.json?.code}`,
  );

  // ---------- 5. bare anon role: API key only, no user JWT ------------
  const bareTheses = await req('/rest/v1/theses?select=id', { auth: false });
  check(
    'REST bare anon: cannot read theses',
    bareTheses.status >= 400 || (Array.isArray(bareTheses.json) && bareTheses.json.length === 0),
    `status ${bareTheses.status} code ${bareTheses.json?.code}`,
  );
  const bareDemo = await req('/rest/v1/demo_theses?select=thesis_id', { auth: false });
  check(
    'REST bare anon: cannot read the demo registry',
    bareDemo.status >= 400 && bareDemo.json?.code === '42501',
    `status ${bareDemo.status} code ${bareDemo.json?.code}`,
  );
  const bareView = await req('/rest/v1/thesis_with_demo?select=id', { auth: false });
  check(
    'REST bare anon: cannot read thesis_with_demo',
    bareView.status >= 400 && bareView.json?.code === '42501',
    `status ${bareView.status} code ${bareView.json?.code}`,
  );
  const bareRpc = await req('/rest/v1/rpc/demo_user_id', { method: 'POST', auth: false, body: {} });
  check(
    'REST bare anon: rpc/demo_user_id is not callable',
    bareRpc.status >= 400,
    `status ${bareRpc.status} code ${bareRpc.json?.code}`,
  );

  console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} checks`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('verification crashed:', err);
  process.exit(2);
});
