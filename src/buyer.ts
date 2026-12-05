// Reference buyer: pays the live /api/quote over x402 (key file path via env KEYFILE; PAY_ASSET picks the token, default USDT).
import { readFileSync } from 'node:fs'
import { x402Client, wrapFetchWithPayment } from '@x402/fetch'
import { ExactEvmScheme } from '@x402/evm/exact/client'
import { privateKeyToAccount } from 'viem/accounts'
import { BuilderCodeClientExtension } from '@x402/extensions/builder-code'
const raw = readFileSync(process.env.KEYFILE!, 'utf8').trim()
const account = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e'.toLowerCase()
const ASSET = (process.env.PAY_ASSET ?? USDT).toLowerCase()
// Pays only in ASSET: no fallback to whatever the seller lists first.
const NETWORK = process.env.PAY_NETWORK ?? 'eip155:42220'
const onlyAsset = (reqs: any[]) => reqs.filter((r) => String(r.asset).toLowerCase() === ASSET && r.network === NETWORK)
const client = new x402Client((_v: any, reqs: any[]) => { const o = onlyAsset(reqs); if (!o.length) throw new Error(`seller offers no ${ASSET}`); return o[0] })
client.register('eip155:*', new ExactEvmScheme(account, { rpcUrl: process.env.RPC ?? 'https://forno.celo.org' }))
// Non-default assets (wARS, wBRL) must be opted in with a cap, else spendControls drops them silently (s831).
// Always set, also for USD₮, so every payment has a per-call cap (default 0.01 USD₮ or 3 units of an 18-decimal token).
// PAY_NETWORK picks the chain (default Celo); e.g. PAY_NETWORK=eip155:8453 PAY_ASSET=<Base USDC> RPC=https://mainnet.base.org
client.setSpendControls({ allowedAssets: [{ network: NETWORK, asset: process.env.PAY_ASSET ?? USDT, maxAmountPerPayment: process.env.PAY_CAP ?? (ASSET === USDT ? '10000' : '3000000000000000000') }] })
client.registerPolicy((_v: any, reqs: any[]) => onlyAsset(reqs))
// ERC-8021 attribution: the buyer's own service code rides in the settlement calldata when the seller/facilitator support builder-code.
if (process.env.SVC_CODE) client.registerExtension(new BuilderCodeClientExtension(process.env.SVC_CODE)) // opt-in: api.x402.celo.org did not append suffixes as of 2026-12-04
const payFetch = wrapFetchWithPayment(fetch, client)
const url = process.env.URL ?? 'https://penny-celo-fx.netlify.app/api/quote?from=USDT&to=NGN&amount=10'
const res = await payFetch(url, { headers: { accept: 'application/json' } })
console.log('status', res.status, (await res.text()).slice(0, 300))
const pr = res.headers.get('payment-required'); if (pr) { const d = JSON.parse(Buffer.from(pr, 'base64').toString('utf8')); console.log('err', d.error, JSON.stringify(d).slice(0,200)) }
const h = res.headers.get('payment-response')
if (h) console.log('settle', JSON.stringify(JSON.parse(Buffer.from(h, 'base64').toString('utf8'))))
