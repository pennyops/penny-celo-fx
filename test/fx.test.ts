// Offline tests for the request checks that run before the x402 payment step.
// Run: node --test test/   (Node 23+ strips TypeScript types natively)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../src/fx.ts'

test('quote: non-positive amount is rejected before payment', async () => {
  for (const a of ['0', '-5', 'abc']) {
    const r = await app.request(`/api/quote?from=USDT&to=NGN&amount=${a}`)
    assert.equal(r.status, 400, `amount=${a}`)
    assert.match((await r.json()).error, /amount/)
  }
})

test('attribution: malformed tx hash is rejected before payment', async () => {
  for (const tx of ['', '0x1234', 'zz'.repeat(32), '0x' + 'g'.repeat(64)]) {
    const r = await app.request(`/api/attribution?tx=${tx}`)
    assert.equal(r.status, 400, `tx=${tx}`)
    assert.match((await r.json()).error, /tx hash/)
  }
})

test('agent.json carries the ERC-8004 agent id', async () => {
  const r = await app.request('/agent.json')
  assert.equal(r.status, 200)
  assert.match(JSON.stringify(await r.json()), /10214/)
})

test('terms page is served', async () => {
  const r = await app.request('/terms')
  assert.equal(r.status, 200)
  assert.match(await r.text(), /terms/i)
})

// Rate routing over a fixed ticker snapshot (no network).
import { rate } from '../src/fx.ts'
const tk = (base: string, target: string, p: number) =>
  ({ ticker_id: `${base}_${target}`, base_currency: base, target_currency: target, last_price: String(p), bid: '0', ask: '0', base_volume: '0' })
const SNAP = [tk('USDT', 'NGN', 1500), tk('USDT', 'WARS', 1700), tk('USDC', 'USDT', 1), tk('USDT', 'BAD', 0)]

test('rate: direct pair', () => {
  assert.deepEqual(rate(SNAP, 'USDT', 'NGN'), { rate: 1500, path: ['USDT_NGN'] })
})

test('rate: inverse pair', () => {
  const r = rate(SNAP, 'NGN', 'USDT')!
  assert.equal(r.rate, 1 / 1500)
  assert.deepEqual(r.path, ['USDT_NGN (inverse)'])
})

test('rate: crossed via USDT', () => {
  const r = rate(SNAP, 'WARS', 'NGN')!
  assert.ok(Math.abs(r.rate - 1500 / 1700) < 1e-12)
  assert.deepEqual(r.path, ['USDT_WARS (inverse)', 'USDT_NGN'])
})

test('rate: same currency, unknown and zero-priced pairs', () => {
  assert.deepEqual(rate(SNAP, 'NGN', 'NGN'), { rate: 1, path: [] })
  assert.equal(rate(SNAP, 'USDT', 'XYZ'), null)
  assert.equal(rate(SNAP, 'USDT', 'BAD'), null)
})

test('unpaid quote returns a 402 with x402 v2 bazaar output example (contacts the x402 facilitator)', async () => {
  const r = await app.request('/api/quote?from=USDT&to=NGN&amount=10', { headers: { accept: 'application/json' } })
  assert.equal(r.status, 402)
  const body = await r.json()
  assert.ok(body?.extensions?.bazaar?.info?.output?.example, 'quote 402 must include bazaar output example')
})

test('unpaid attribution returns a 402 with x402 v2 bazaar output example', async () => {
  const tx = '0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389'
  const r = await app.request(`/api/attribution?tx=${tx}`, { headers: { accept: 'application/json' } })
  assert.equal(r.status, 402)
  const body = await r.json()
  assert.ok(body?.extensions?.bazaar?.info?.output?.example, 'attribution 402 must include bazaar output example')
})

// Rebalance rule (src/rebalance.ts): pure function, no network.
import { plan } from '../src/rebalance.ts'
test('rebalance: hold at or below the ceiling, sell down to the keep level above it', () => {
  assert.equal(plan(900, 1500, 500), null)
  assert.equal(plan(1500, 1500, 500), null)
  assert.deepEqual(plan(1910.737, 1500, 500), { sell: 1410.73 })
  assert.equal(plan(NaN, 1500, 500), null)
})
test('rebalance: respects the Textile RFQ minimum', () => {
  assert.deepEqual(plan(1910.73, 1500, 500, 1750), { sell: 1750 })
  assert.equal(plan(1600, 1500, 500, 1750), null)
  assert.deepEqual(plan(3000, 1500, 500, 1750), { sell: 2500 })
})
