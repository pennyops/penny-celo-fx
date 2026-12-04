// Rebalance loop: read the float (treasury_check.ts, paid RPC on buy) -> threshold rule -> Textile FX swap (textile_swap.ts).
// Rule: local-currency revenue above a ceiling goes back to USD₮, keeping a small working balance for wARS-priced payouts.
//   wARS > WARS_MAX (default 1500)  ->  sell (wARS - WARS_KEEP) (default keep 500) for USD₮ on Textile FX.
// Modes: default = read balances (pays 0.01 USD₮ on buy) and print the plan only.
//        GO_SWAP=1 = also execute the swap (textile_swap.ts with GO=1, attribution tag on the tx).
//        Before a GO_SWAP sale the agent runs the market guard (src/ar_market.ts): it buys Argentine USD/ARS quotes from an
//        outside x402 seller, paying 15 wARS, and holds if Textile's wARS bid is > MAX_DEV (5%) worse than the cripto dollar.
//        MARKET_CHECK=0 skips it.
//        BALANCES_JSON='{"wARS":"2000"}' = skip the paid read (offline test of the rule).
import { execFileSync } from 'node:child_process'
import { parseUnits } from 'viem'
import { check as marketCheck } from './ar_market.ts'

const WARS = '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D'
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e'
const MAX = Number(process.env.WARS_MAX ?? '1500'), KEEP = Number(process.env.WARS_KEEP ?? '500')
// Textile FX rejects RFQs below its minimum (1747 wARS on Dec 4 2026): raise the sell to the minimum if the balance allows, else hold.
const MIN_SELL = Number(process.env.WARS_MIN_SELL ?? '1750')
const here = new URL('.', import.meta.url).pathname

export function plan(wars: number, max = MAX, keep = KEEP, min = 0): { sell: number } | null {
  if (!(wars > max) || keep >= wars) return null
  const sell = Math.floor((wars - keep) * 100) / 100
  if (sell >= min) return { sell }
  return wars >= min ? { sell: min } : null
}

function balances(): Record<string, string> {
  if (process.env.BALANCES_JSON) return JSON.parse(process.env.BALANCES_JSON)
  const out = execFileSync('node', [here + 'treasury_check.ts'], { env: { ...process.env, GO: '1' }, encoding: 'utf8' })
  process.stdout.write(out)
  const b: Record<string, string> = {}
  for (const line of out.split('\n')) { const m = line.match(/^(CELO|USDT|USDC|wARS|wBRL) ([0-9.]+)$/); if (m) b[m[1]] = m[2] }
  if (!('wARS' in b)) throw new Error('balance read failed')
  return b
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const b = balances()
  const p = plan(Number(b.wARS), MAX, KEEP, MIN_SELL)
  if (!p) { console.log(`hold: wARS ${b.wARS} <= ceiling ${MAX}`); process.exit(0) }
  const amt = parseUnits(String(p.sell), 18).toString()
  console.log(`plan: sell ${p.sell} wARS -> USDT on Textile FX (keep ${KEEP})`)
  if (process.env.GO_SWAP !== '1') { console.log('dry: set GO_SWAP=1 to execute'); process.exit(0) }
  if (process.env.MARKET_CHECK !== '0') {
    const m = await marketCheck()
    console.log(`market guard: Textile ${m.textile} vs ${m.casa} ${m.market} ARS/USD (dev ${m.dev}), quotes paid in wARS tx ${m.paidTx ?? '-'}`)
    if (!m.ok) { console.log('hold: Textile price too far from the Argentine market'); process.exit(0) }
  }
  execFileSync('node', [here + 'textile_swap.ts'], { env: { ...process.env, GO: '1', SELL: WARS, BUY: USDT, AMT: amt }, stdio: 'inherit' })
}
