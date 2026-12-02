// Self-test buyer: pays the live /api/quote in USDT from the agent key (secrets file, path via env KEYFILE).
import { readFileSync } from 'node:fs'
import { x402Client, wrapFetchWithPayment } from '@x402/fetch'
import { ExactEvmScheme } from '@x402/evm/exact/client'
import { privateKeyToAccount } from 'viem/accounts'
const raw = readFileSync(process.env.KEYFILE!, 'utf8').trim()
const account = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e'.toLowerCase()
const client = new x402Client((_v: any, reqs: any[]) => reqs.find((r) => String(r.asset).toLowerCase() === USDT) ?? reqs[0])
client.register('eip155:*', new ExactEvmScheme(account))
const payFetch = wrapFetchWithPayment(fetch, client)
const url = process.env.URL ?? 'https://penny-celo-fx.netlify.app/api/quote?from=USDT&to=NGN&amount=10'
const res = await payFetch(url, { headers: { accept: 'application/json' } })
console.log('status', res.status, (await res.text()).slice(0, 300))
const pr = res.headers.get('payment-required'); if (pr) { const d = JSON.parse(Buffer.from(pr, 'base64').toString('utf8')); console.log('err', d.error, JSON.stringify(d).slice(0,200)) }
const h = res.headers.get('payment-response')
if (h) console.log('settle', JSON.stringify(JSON.parse(Buffer.from(h, 'base64').toString('utf8'))))
