// Market guard for the wARS -> USD₮ rebalance: before selling pesos on Textile FX, the agent buys Argentine
// USD/ARS market quotes (AR Data Agent, an outside x402 seller listed on buy) and pays for them in wARS.
// Rule: selling wARS at Textile's price must not be worse than the Argentine "cripto" dollar by more than MAX_DEV.
//   Textile price P (ARS per USD₮) higher than the market M means fewer dollars per peso, so hold if P > M * (1 + MAX_DEV).
// Modes: run directly to print the check (pays 15 wARS from KEYFILE's wallet: GO=1 required, else prints the 402 offer only).
//        QUOTES_JSON / TEXTILE_PRICE skip the network (offline tests).
import { readFileSync } from 'node:fs'

export const AR_URL = process.env.AR_URL ?? 'https://landingen24h.com/celo/ar/dolar?casa=all'
export const WARS = '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D'
// The seller we expect to pay (AR Data Agent's payTo in its 402, as listed on buy). Offers paying anyone else are refused.
export const AR_PAYTO = process.env.AR_PAYTO ?? '0xb6d00A148AD63Fd9CCDd484B687c6012bA1561E1'
export const AR_PRICE = '15000000000000000000' // 15 wARS (18 decimals), the seller's price when this was written; the cap below is 20

// Keeps only offers that pay wARS on Celo to the expected seller.
export function pickOffers(reqs: any[], payTo = AR_PAYTO): any[] {
  return reqs.filter((r) => String(r.asset).toLowerCase() === WARS.toLowerCase()
    && String(r.payTo).toLowerCase() === payTo.toLowerCase() && String(r.network ?? 'eip155:42220') === 'eip155:42220')
}

export type ArQuote = { casa: string; compra: number; venta: number }

export function marketRate(quotes: ArQuote[], prefer = ['cripto', 'bolsa', 'blue']): { casa: string; rate: number } | null {
  for (const c of prefer) {
    const q = quotes.find((x) => x.casa === c && x.venta > 0)
    if (q) return { casa: c, rate: q.venta }
  }
  return null
}

export function guard(textile: number, market: number, maxDev = 0.05): { ok: boolean; dev: number } {
  if (!(textile > 0) || !(market > 0)) return { ok: false, dev: NaN }
  const dev = textile / market - 1
  return { ok: dev <= maxDev, dev: Math.round(dev * 10000) / 10000 }
}

export async function textilePrice(): Promise<number> {
  if (process.env.TEXTILE_PRICE) return Number(process.env.TEXTILE_PRICE)
  const ts: any[] = await (await fetch('https://api.textilecredit.com/tickers')).json()
  const t = ts.find((x) => x.ticker_id === 'USDT_WARS')
  if (!t) throw new Error('USDT_WARS ticker missing')
  return Number(t.bid) // selling wARS for USD₮: the side we would hit
}

// Pays AR Data Agent in wARS over x402 (Permit2, gas sponsored by the Celo facilitator) and returns the quotes + settle tx.
export async function buyQuotes(): Promise<{ quotes: ArQuote[]; tx?: string }> {
  if (process.env.QUOTES_JSON) return { quotes: JSON.parse(process.env.QUOTES_JSON) }
  const { x402Client, wrapFetchWithPayment } = await import('@x402/fetch')
  const { ExactEvmScheme } = await import('@x402/evm/exact/client')
  const { privateKeyToAccount } = await import('viem/accounts')
  const raw = readFileSync(process.env.KEYFILE!, 'utf8').trim()
  const account = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
  const client = new x402Client((_v: any, reqs: any[]) => { const o = pickOffers(reqs); if (!o.length) throw new Error('no wARS offer to the expected seller'); return o[0] })
  client.register('eip155:*', new ExactEvmScheme(account, { rpcUrl: 'https://forno.celo.org' }))
  // wARS is not a default asset: opt it in with a cap (20 wARS), and only wARS, so the payment never falls back to dollars.
  client.setSpendControls({ allowedAssets: [{ network: 'eip155:42220', asset: WARS, maxAmountPerPayment: process.env.AR_CAP ?? '20000000000000000000' }] })
  client.registerPolicy((_v: any, reqs: any[]) => pickOffers(reqs))
  const res = await wrapFetchWithPayment(fetch, client)(AR_URL, { headers: { accept: 'application/json' } })
  if (res.status !== 200) throw new Error(`AR quotes: HTTP ${res.status}`)
  const body = await res.json()
  const h = res.headers.get('payment-response')
  const tx = h ? JSON.parse(Buffer.from(h, 'base64').toString('utf8')).transaction : undefined
  return { quotes: body.quotes, tx }
}

export async function check(maxDev = Number(process.env.MAX_DEV ?? '0.05')) {
  const [{ quotes, tx }, p] = await Promise.all([buyQuotes(), textilePrice()])
  const m = marketRate(quotes)
  if (!m) throw new Error('no usable AR market quote')
  return { textile: p, market: m.rate, casa: m.casa, ...guard(p, m.rate, maxDev), paidTx: tx }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.env.GO !== '1' && !process.env.QUOTES_JSON) {
    const r = await fetch(AR_URL, { headers: { accept: 'application/json' } })
    console.log('dry: AR quotes cost (402)', r.status, '- set GO=1 and KEYFILE to pay in wARS'); process.exit(0)
  }
  console.log(JSON.stringify(await check()))
}
