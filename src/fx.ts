// Celo FX quote service: pay-per-call (x402, USDC on Celo) FX quotes built on the public Textile tickers feed.
import { Hono } from 'hono'
import { paymentMiddleware, x402ResourceServer } from '@x402/hono'
import { ExactEvmScheme } from '@x402/evm/exact/server'
import { HTTPFacilitatorClient } from '@x402/core/server'
import { decodePaymentRequiredHeader } from '@x402/core/http'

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
const server = new x402ResourceServer(facilitator)
server.register('eip155:*', new ExactEvmScheme())

const routes = {
  'GET /api/quote': {
    accepts: [{ scheme: 'exact', network: NET.caip2, payTo: PAY_TO,
      price: { amount: PRICE, asset: NET.usdc, extra: { name: 'USDC', version: '2' } } },
      ...(MAINNET ? [{ scheme: 'exact', network: NET.caip2, payTo: PAY_TO, price: `${Number(PRICE) / 1e6} USDT` },
        // Local-currency pricing (Permit2, 18 decimals): ~0.001 USD each at Textile rates.
        { scheme: 'exact', network: NET.caip2, payTo: PAY_TO,
          price: { amount: process.env.PRICE_WARS ?? '2000000000000000000', asset: '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D',
            extra: { name: 'Peso Argentino', version: '1', assetTransferMethod: 'permit2' } } },
        { scheme: 'exact', network: NET.caip2, payTo: PAY_TO,
          price: { amount: process.env.PRICE_WBRL ?? '6000000000000000', asset: '0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0',
            extra: { name: 'Real Brasile\u00f1o', version: '1', assetTransferMethod: 'permit2' } } }] : [])],
    ...(MAINNET ? { extensions: { eip2612GasSponsoring: { info: { description: 'The facilitator sponsors the EIP-2612 permit to Permit2.', version: '1' } } } } : {}),
    description: 'Live FX quote between two currencies (stablecoins, local fiat stablecoins, CELO) from the Textile tickers feed. Query: from, to, amount.',
    mimeType: 'application/json',
  },
}

type Ticker = { ticker_id: string; base_currency: string; target_currency: string; last_price: string; bid: string; ask: string; base_volume: string }
async function tickers(): Promise<Ticker[]> {
  const r = await fetch('https://api.textilecredit.com/tickers')
  if (!r.ok) throw new Error('rates feed unavailable')
  return r.json()
}
const norm = (s: string) => s.trim().toUpperCase()
// price of 1 unit of `a` in `b`, direct, inverse, or crossed via USDT
function rate(ts: Ticker[], a: string, b: string): { rate: number; path: string[] } | null {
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
  free: { 'GET /api/pairs': 'list of supported currencies and pairs' },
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
app.use(async (c, next) => {
  await next()
  const h = c.res.headers.get('PAYMENT-REQUIRED')
  if (c.res.status !== 402 || !h) return
  if (!c.res.headers.get('Content-Type')?.startsWith('application/json')) return
  c.res = new Response(JSON.stringify(decodePaymentRequiredHeader(h)), { status: 402, headers: c.res.headers })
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

export default app
