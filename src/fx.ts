// Celo FX quote service: pay-per-call (x402, USDC on Celo) FX quotes built on the public Textile tickers feed.
import { Hono } from 'hono'
import { paymentMiddleware, x402ResourceServer } from '@x402/hono'
import { ExactEvmScheme } from '@x402/evm/exact/server'
import { HTTPFacilitatorClient } from '@x402/core/server'
import { decodePaymentRequiredHeader } from '@x402/core/http'
import { verifyTx } from '@celo/attribution-tags'
import { createPublicClient, http } from 'viem'
import { celo } from 'viem/chains'

const MAINNET = process.env.X402_NETWORK !== 'testnet'
const NET = MAINNET
  ? { caip2: 'eip155:42220', usdc: '0xcebA9300f2b948710d2653dD7B07f33A8B32118C', fac: 'https://api.x402.celo.org' }
  : { caip2: 'eip155:11142220', usdc: '0x01C5C0122039549AD1493B8220cABEdD739BC44E', fac: 'https://api.x402.sepolia.celo.org' }
const PAY_TO = process.env.SELLER_PAY_TO ?? '0xC766D0De525d2e39c1b21D2062E57D47cA4d2127'
const PRICE = process.env.PRICE_UNITS ?? '1000' // 0.001 USDC (6 decimals)

const facilitator = new HTTPFacilitatorClient({
  url: NET.fac,
  createAuthHeaders: async () => {
    const h: Record<string, string> = { 'X-API-Key': process.env.X402_API_KEY ?? '' }
    return { verify: h, settle: h, supported: h }
  },
})
const BASE_PAY_TO = process.env.BASE_PAY_TO ?? '0x455F7c3D91bD41B72060A23df0a291a1f9E88c35'
const baseFacilitator = new HTTPFacilitatorClient({ url: 'https://facilitator.payai.network' })
const server = new x402ResourceServer(MAINNET ? [facilitator, baseFacilitator] : facilitator)
server.register('eip155:*', new ExactEvmScheme())

const quoteBazaar = {
  info: {
    input: {
      type: 'http',
      method: 'GET',
      queryParams: { from: 'USDT', to: 'NGN', amount: '100' },
    },
    output: {
      type: 'json',
      example: {
        from: 'USDT',
        to: 'NGN',
        amount: 100,
        rate: 1500,
        result: 150000,
        path: ['USDT_NGN'],
        source: 'textile',
        at: '2026-12-28T00:00:00.000Z',
      },
    },
  },
  schema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    type: 'object',
    properties: {
      input: {
        type: 'object',
        properties: {
          type: { type: 'string', const: 'http' },
          method: { type: 'string', const: 'GET' },
        },
        required: ['type', 'method'],
      },
      output: {
        type: 'object',
        properties: {
          type: { type: 'string', const: 'json' },
          example: { type: 'object' },
        },
        required: ['type', 'example'],
      },
    },
    required: ['input', 'output'],
  },
}

const attributionBazaar = {
  info: {
    input: {
      type: 'http',
      method: 'GET',
      queryParams: { tx: '0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389' },
    },
    output: {
      type: 'json',
      example: {
        tx: '0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389',
        chain: 'celo',
        from: '0x0000000000000000000000000000000000000000',
        to: '0x0000000000000000000000000000000000000000',
        tagged: true,
        codes: [],
        schemaId: 0,
        app: null,
        wallet: null,
        service: null,
        creditTo: '0x0000000000000000000000000000000000000000',
        standard: 'ERC-8021',
        at: '2026-12-28T00:00:00.000Z',
      },
    },
  },
  schema: quoteBazaar.schema,
}

const routes = {
  'GET /api/quote': {
    accepts: [{ scheme: 'exact', network: NET.caip2, payTo: PAY_TO,
      price: { amount: PRICE, asset: NET.usdc, extra: { name: 'USDC', version: '2' } } },
      ...(MAINNET ? [{ scheme: 'exact', network: 'eip155:8453', payTo: BASE_PAY_TO,
          price: { amount: PRICE, asset: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', extra: { name: 'USD Coin', version: '2' } } },
        { scheme: 'exact', network: NET.caip2, payTo: PAY_TO, price: `${Number(PRICE) / 1e6} USDT` },
        // Local-currency pricing (Permit2, 18 decimals): ~0.001 USD each at Textile rates.
        { scheme: 'exact', network: NET.caip2, payTo: PAY_TO,
          price: { amount: process.env.PRICE_WARS ?? '2000000000000000000', asset: '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D',
            extra: { name: 'Peso Argentino', version: '1', assetTransferMethod: 'permit2' } } },
        { scheme: 'exact', network: NET.caip2, payTo: PAY_TO,
          price: { amount: process.env.PRICE_WBRL ?? '6000000000000000', asset: '0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0',
            extra: { name: 'Real Brasile\u00f1o', version: '1', assetTransferMethod: 'permit2' } } }] : [])],
    extensions: {
      bazaar: quoteBazaar,
      ...(MAINNET ? { eip2612GasSponsoring: { info: { description: 'The facilitator sponsors the EIP-2612 permit to Permit2.', version: '1' } } } : {}),
    },
    description: 'Live FX quote between two currencies (stablecoins, local fiat stablecoins, CELO) from the Textile tickers feed. Query: from, to, amount.',
    mimeType: 'application/json',
  },
}
// Same payment options for the attribution checker (own computation, read from Celo RPC).
;(routes as any)['GET /api/attribution'] = {
  ...routes['GET /api/quote'],
  extensions: {
    ...routes['GET /api/quote'].extensions,
    bazaar: attributionBazaar,
  },
  description: 'ERC-8021 attribution-tag check for a Celo mainnet tx: decodes the data suffix (also inside ERC-4337 bundles and relayed intents) and returns codes, app/wallet/service roles and the account to credit. Query: tx=0x<hash>.',
}

export type Ticker = { ticker_id: string; base_currency: string; target_currency: string; last_price: string; bid: string; ask: string; base_volume: string }
async function tickers(): Promise<Ticker[]> {
  const r = await fetch('https://api.textilecredit.com/tickers')
  if (!r.ok) throw new Error('rates feed unavailable')
  return r.json()
}
const norm = (s: string) => s.trim().toUpperCase()
// price of 1 unit of `a` in `b`, direct, inverse, or crossed via USDT
export function rate(ts: Ticker[], a: string, b: string): { rate: number; path: string[] } | null {
  if (a === b) return { rate: 1, path: [] }
  for (const t of ts) {
    const p = Number(t.last_price)
    if (!(p > 0)) continue
    if (t.base_currency === a && t.target_currency === b) return { rate: p, path: [t.ticker_id] }
    if (t.base_currency === b && t.target_currency === a) return { rate: 1 / p, path: [t.ticker_id + ' (inverse)'] }
  }
  if (a !== 'USDT' && b !== 'USDT') {
    const x = rate(ts, a, 'USDT'), y = rate(ts, 'USDT', b)
    if (x && y) return { rate: x.rate * y.rate, path: [...x.path, ...y.path] }
  }
  return null
}

const app = new Hono()
app.get('/', (c) => c.json({
  service: 'Penny FX quotes on Celo',
  paid: { 'GET /api/quote?from=USDT&to=NGN&amount=100': `${Number(PRICE) / 1e6} USDC on ${NET.caip2} via x402` },
  paid2: { 'GET /api/attribution?tx=0x...': 'ERC-8021 attribution-tag check for a Celo tx (same price)' },
  free: { 'GET /api/pairs': 'list of supported currencies and pairs', 'GET /terms': 'terms and support' },
  source: 'Textile tickers feed (api.textilecredit.com/tickers)',
}))
app.get('/api/pairs', async (c) => {
  const ts = await tickers()
  const cur = [...new Set(ts.flatMap((t) => [t.base_currency, t.target_currency]))].sort()
  return c.json({ currencies: cur, pairs: ts.map((t) => t.ticker_id) })
})
const AGENT_ID = process.env.AGENT_ID || '10214'
app.get('/agent.json', (c) => c.json({
  type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
  name: 'Penny FX Quote',
  description: 'Pay-per-call FX quotes for Celo stablecoin corridors (NGN, BRL, ARS, KES, MXN, COP and more) from live Textile rates. x402: 0.001 USDC or USDT per quote on Celo mainnet.',
  image: '',
  services: [
    { name: 'web', endpoint: 'https://penny-celo-fx.netlify.app/' },
    { name: 'x402', endpoint: 'https://penny-celo-fx.netlify.app/api/quote' },
  ],
  x402Support: true,
  active: true,
  registrations: AGENT_ID ? [{ agentId: Number(AGENT_ID), agentRegistry: 'eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432' }] : [],
  supportedTrust: ['reputation'],
}))
app.get('/terms', (c) => c.html(`<!doctype html><meta charset="utf-8"><title>Penny FX / attribution: terms and support</title>
<body style="font-family:sans-serif;max-width:720px;margin:2em auto;line-height:1.5">
<h1>Terms and support</h1>
<p>Operator: Penny (independent operator, GitHub <a href="https://github.com/pennyops">pennyops</a>). Service origin: https://penny-celo-fx.netlify.app</p>
<h2>What you pay for</h2>
<ul><li><code>GET /api/attribution?tx=0x...</code>: ERC-8021 attribution-tag check of a Celo mainnet transaction, computed by this service from public chain data (Celo RPC) with the open-source @celo/attribution-tags decoder.</li>
<li><code>GET /api/quote?from=&amp;to=&amp;amount=</code>: indicative FX quote derived from the public Textile tickers feed. Indicative only; not an offer to trade and not financial advice.</li></ul>
<p>Each call costs the price shown in the 402 response (0.001 USDC or USDT on Celo), paid over x402. Results are provided as-is, best effort, with no warranty.</p>
<h2>When a paid call fails</h2>
<p>If you paid (you have a settle transaction hash) and got an error or no response, open an issue at <a href="https://github.com/pennyops/penny-celo-fx/issues">github.com/pennyops/penny-celo-fx/issues</a> with the settle tx hash, the request URL and the time. Verified failed paid calls are refunded in the same token to the paying address, usually within 48 hours. Malformed input (missing or malformed tx hash, missing or zero amount) is rejected with a 400 before any payment is asked. A well-formed request that finds nothing (a transaction that does not exist, a currency pair with no route) answers 404 after the payment step; that payment is never settled, so it costs nothing.</p>
<h2>Data</h2><p>No accounts, no personal data stored. Requests may appear in standard hosting logs.</p>
</body>`))
app.use(async (c, next) => {
  await next()
  const h = c.res.headers.get('PAYMENT-REQUIRED')
  if (c.res.status !== 402 || !h) return
  if (!c.res.headers.get('Content-Type')?.startsWith('application/json')) return
  c.res = new Response(JSON.stringify(decodePaymentRequiredHeader(h)), { status: 402, headers: c.res.headers })
})
// Reject bad input before the payment step, so a malformed request never costs anything.
app.use('/api/attribution', async (c, next) => {
  if (!/^0x[0-9a-fA-F]{64}$/.test((c.req.query('tx') ?? '').trim())) return c.json({ error: 'tx must be a 0x-prefixed 32-byte tx hash' }, 400)
  await next()
})
app.use('/api/quote', async (c, next) => {
  const a = c.req.query('amount'); if (a !== undefined && !(Number(a) > 0)) return c.json({ error: 'amount must be > 0' }, 400)
  await next()
})
app.use(paymentMiddleware(routes as any, server))
app.get('/api/quote', async (c) => {
  const from = norm(c.req.query('from') ?? 'USDT'), to = norm(c.req.query('to') ?? 'NGN')
  const amount = Number(c.req.query('amount') ?? '1')
  if (!(amount > 0)) return c.json({ error: 'amount must be > 0' }, 400)
  const ts = await tickers()
  const r = rate(ts, from, to)
  if (!r) return c.json({ error: `no route ${from}->${to}`, hint: 'see /api/pairs' }, 404)
  return c.json({ from, to, amount, rate: r.rate, result: amount * r.rate, path: r.path, source: 'textile', at: new Date().toISOString() })
})
const celoClient = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC || 'https://forno.celo.org') })
app.get('/api/attribution', async (c) => {
  const tx = (c.req.query('tx') ?? '').trim()
  if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) return c.json({ error: 'tx must be a 0x-prefixed 32-byte tx hash' }, 400)
  try {
    const t = await celoClient.getTransaction({ hash: tx as `0x${string}` }).catch(() => null)
    if (!t) return c.json({ error: 'tx not found on Celo mainnet' }, 404)
    const d = await verifyTx({ client: celoClient as any, hash: tx as `0x${string}` })
    return c.json({ tx, chain: 'celo', from: t.from, to: t.to, tagged: !!d, codes: d?.codes ?? [], schemaId: d?.schemaId ?? null,
      app: d?.app ?? null, wallet: d?.wallet ?? null, service: d?.service ?? null, creditTo: d ? (d.sender ?? t.from) : null,
      standard: 'ERC-8021', at: new Date().toISOString() })
  } catch (e: any) { return c.json({ error: 'lookup failed', detail: String(e?.message ?? e).slice(0, 200) }, 502) }
})

export default app
