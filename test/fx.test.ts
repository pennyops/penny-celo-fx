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
