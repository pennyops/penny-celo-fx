// Offline end-to-end runs of the CLI flows (no network, no payment): rebalance.ts with a fixed balance and
// ar_market.ts with fixed quotes, run as child processes exactly as an operator runs them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

const run = (file: string, env: Record<string, string>) =>
  execFileSync(process.execPath, [new URL(`../src/${file}`, import.meta.url).pathname], { env: { ...process.env, GO: '', GO_SWAP: '', ...env }, encoding: 'utf8' })

test('rebalance flow: above the ceiling it plans the Textile sale and stays dry without GO_SWAP', () => {
  const out = run('rebalance.ts', { BALANCES_JSON: '{"wARS":"2000"}' })
  assert.match(out, /plan: sell 1750 wARS -> USDT on Textile FX \(keep 500\)/)
  assert.match(out, /dry: set GO_SWAP=1 to execute/)
})

test('rebalance flow: at or below the ceiling it holds', () => {
  assert.match(run('rebalance.ts', { BALANCES_JSON: '{"wARS":"900"}' }), /hold: wARS 900 <= ceiling 1500/)
})

test('market guard flow: Dec 4 figures pass, a 9% worse Textile bid holds', () => {
  const ok = JSON.parse(run('ar_market.ts', { QUOTES_JSON: '[{"casa":"cripto","compra":1700,"venta":1742.95}]', TEXTILE_PRICE: '1746.67' }))
  assert.equal(ok.ok, true); assert.equal(ok.dev, 0.0021)
  const bad = JSON.parse(run('ar_market.ts', { QUOTES_JSON: '[{"casa":"cripto","compra":1700,"venta":1600}]', TEXTILE_PRICE: '1746.67' }))
  assert.equal(bad.ok, false)
})
