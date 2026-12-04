// Treasury check: the agent reads its own float (CELO + stablecoin balances) before deciding on a Textile FX rebalance.
// RPC is bought per request on buy (usebuy.ai, Chainstack Celo route, 0.01 per batch) and paid over x402 from the agent wallet.
// Key file path via env KEY_FILE. Dry run (prints the 402 offer only) unless GO=1.
import { readFileSync } from 'node:fs'
import { x402Client, wrapFetchWithPayment } from '@x402/fetch'
import { ExactEvmSchemeV1 } from '@x402/evm/exact/v1/client'
import { ExactEvmScheme } from '@x402/evm/exact/client'
import { privateKeyToAccount } from 'viem/accounts'
import { encodeFunctionData, formatUnits, parseAbi } from 'viem'

const URL = 'https://gateway.usebuy.ai/chainstack/celo'
const raw = readFileSync(process.env.KEY_FILE ?? 'celo_key.hex', 'utf8').trim()
const account = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
const TOKENS: [string, string, number][] = [
  ['USDT', '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', 6],
  ['USDC', '0xcebA9300f2b948710d2653dD7B07f33A8B32118C', 6],
  ['wARS', '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D', 18],
  ['wBRL', '0xD76f5Faf6888e24D9F04Bf92a0c8B921FE4390e0', 18],
]
const abi = parseAbi(['function balanceOf(address) view returns (uint256)'])
const batch = [
  { jsonrpc: '2.0', id: 0, method: 'eth_getBalance', params: [account.address, 'latest'] },
  ...TOKENS.map(([, t], i) => ({ jsonrpc: '2.0', id: i + 1, method: 'eth_call',
    params: [{ to: t, data: encodeFunctionData({ abi, functionName: 'balanceOf', args: [account.address] }) }, 'latest'] })),
]
const init = { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(batch) }
if (process.env.GO !== '1') {
  const r = await fetch(URL, init)
  console.log('dry run, status', r.status, (await r.text()).slice(0, 200))
  process.exit(0)
}
const USDT = TOKENS[0][1].toLowerCase()
const client = new x402Client((_v: any, reqs: any[]) => reqs.find((r) => String(r.asset).toLowerCase() === USDT) ?? reqs[0])
client.register('eip155:*', new ExactEvmScheme(account)) // buy sends v2 in the PAYMENT-REQUIRED header
client.registerV1('celo', new ExactEvmSchemeV1(account)) // and v1 in the body
const res = await wrapFetchWithPayment(fetch, client)(URL, init)
console.log('status', res.status)
const out = await res.json() as any[]
const byId = new Map(out.map((x) => [x.id, x.result]))
console.log('wallet', account.address)
console.log('CELO', formatUnits(BigInt(byId.get(0) ?? '0x0'), 18))
TOKENS.forEach(([n, , d], i) => console.log(n, formatUnits(BigInt(byId.get(i + 1) ?? '0x0'), d)))
const h = res.headers.get('x-payment-response') ?? res.headers.get('payment-response')
if (h) console.log('settle', Buffer.from(h, 'base64').toString('utf8').slice(0, 300))
