// Offline tests for the wARS market guard (src/ar_market.ts). Run: node --test test/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guard, marketRate, pickOffers, AR_PAYTO, WARS } from '../src/ar_market.ts'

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

test('pays only wARS offers on Celo to the expected seller (real 402 shape from AR Data Agent)', () => {
  const offers = [
    { network: 'eip155:42220', asset: WARS, payTo: AR_PAYTO, amount: '15000000000000000000' },
    { network: 'eip155:42220', asset: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', payTo: AR_PAYTO, amount: '10000' },
    { network: 'eip155:42220', asset: WARS, payTo: '0x000000000000000000000000000000000000dEaD', amount: '1000000000000000000' },
    { network: 'eip155:8453', asset: WARS, payTo: AR_PAYTO, amount: '1' },
  ]
  const picked = pickOffers(offers)
  assert.equal(picked.length, 1)
  assert.equal(picked[0].amount, '15000000000000000000')
  assert.deepEqual(pickOffers(offers, '0x1111111111111111111111111111111111111111'), [])
})
