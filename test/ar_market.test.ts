// Offline tests for the wARS market guard (src/ar_market.ts). Run: node --test test/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guard, marketRate } from '../src/ar_market.ts'

const quotes = [
  { casa: 'oficial', compra: 1595, venta: 1645 },
  { casa: 'blue', compra: 1645, venta: 1665 },
  { casa: 'cripto', compra: 1690, venta: 1712 },
]

test('market rate prefers the cripto dollar, then bolsa, then blue', () => {
  assert.deepEqual(marketRate(quotes), { casa: 'cripto', rate: 1712 })
  assert.deepEqual(marketRate(quotes.filter((q) => q.casa !== 'cripto')), { casa: 'blue', rate: 1665 })
  assert.equal(marketRate([{ casa: 'oficial', compra: 1, venta: 2 }]), null)
  assert.equal(marketRate([{ casa: 'cripto', compra: 0, venta: 0 }]), null)
})

test('guard holds when Textile pays clearly fewer dollars per peso than the market', () => {
  assert.equal(guard(1747, 1712).ok, true) // +2.0%
  assert.equal(guard(1700, 1712).ok, true) // better than market
  assert.equal(guard(1850, 1712).ok, false) // +8.1%
  assert.equal(guard(1850, 1712, 0.1).ok, true)
  assert.equal(guard(0, 1712).ok, false)
  assert.equal(guard(1747, NaN).ok, false)
})
