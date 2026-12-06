// Tagged Textile FX RFQ swap on Celo from the agent EOA. DRY (preview only) unless GO=1.
// Env: SELL (token addr, default USDT), BUY (default wARS), AMT (atomic sellAmount, default 1100000 = 1.1 USDT)
import crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createWalletClient, createPublicClient, http, toHex, decodeFunctionData, parseAbi, getAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { celo } from 'viem/chains'
import { withAttribution } from '@celo/attribution-tags'
const API = 'https://api.textilecredit.com/v2'
const SELL = getAddress(process.env.SELL ?? '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e')
const BUY = getAddress(process.env.BUY ?? '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D')
const AMT = process.env.AMT ?? '1100000'
const raw = readFileSync(process.env.KEY_FILE ?? 'celo_key.hex', 'utf8').trim()
const acct = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
const body = { chainId: 42220, sellToken: SELL, buyToken: BUY, sellAmount: AMT }
const post = async (p: string, b: object, claim?: string) => { const r = await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(claim ? { 'X-Rfq-Claim': claim } : {}) }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json() as any } }
console.log('preview', JSON.stringify((await post('/rfq/preview', body)).j.data))
if (process.env.GO !== '1') process.exit(0)
const nonce = toHex(crypto.randomBytes(32)), issuedAt = Date.now()
const signature = await acct.signTypedData({ domain: { name: 'Textile Taker Control', version: '1', chainId: 42220 },
  types: { TakerControl: [{ name: 'taker', type: 'address' }, { name: 'chainId', type: 'uint256' }, { name: 'nonce', type: 'bytes32' }, { name: 'issuedAt', type: 'uint256' }] },
  primaryType: 'TakerControl', message: { taker: acct.address, chainId: 42220n, nonce, issuedAt: BigInt(issuedAt) } })
const q = await post('/rfq/request', { ...body, taker: acct.address, takerProof: { nonce, issuedAt, signature } })
console.log('request', q.status, JSON.stringify(q.j).slice(0, 600))
const d = q.j.data; if (!d || !d.transactions) process.exit(1)
const pub = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') })
// FEE_CURRENCY: optional Celo fee-abstraction adapter (USD₮ adapter 0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72 per docs.celo.org fee-currencies) to pay gas without CELO.
const FEE = process.env.FEE_CURRENCY ? { feeCurrency: getAddress(process.env.FEE_CURRENCY) } : {}
const w = createWalletClient({ account: acct, chain: celo, transport: http('https://forno.celo.org') }).extend(withAttribution('celo_3b6782d3d9e3'))
const ap = d.transactions.approval
if (ap) {
  const f = decodeFunctionData({ abi: parseAbi(['function approve(address,uint256)']), data: ap.data })
  console.log('approve', ap.to, f.args[0], f.args[1].toString())
  if (getAddress(ap.to) !== SELL || f.args[1] > BigInt(AMT) * 2n) throw new Error('approval not tight, refusing')
  const t = await w.sendTransaction({ to: ap.to, data: ap.data, value: 0n, ...FEE } as any); console.log('approve tx', t, (await pub.waitForTransactionReceipt({ hash: t })).status)
}
const sw = d.transactions.swap
if (BigInt(sw.value ?? 0) !== 0n) throw new Error('swap has value')
const tx = await w.sendTransaction({ to: sw.to, data: sw.data, value: 0n, ...FEE } as any)
const rc = await pub.waitForTransactionReceipt({ hash: tx }); console.log('swap tx', tx, rc.status)
console.log('rfq', d.rfqId, 'claim token present', !!d.claimToken)
console.log('submit', JSON.stringify((await post(`/rfq/${d.rfqId}/submit`, { txHash: tx }, d.claimToken)).j).slice(0, 300))
