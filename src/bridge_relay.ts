// Bridge a small USDC amount Base -> USDT on Celo (agent EOA) via Relay. DRY unless GO=1. Prints only addresses/tx.
import { readFileSync } from 'node:fs'
import { createWalletClient, createPublicClient, http, decodeFunctionData, parseAbi, getAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { base } from 'viem/chains'
const FROM = getAddress('0xA80e8bE67A82b09FDC2cA68b06a140a7b4952359')
const TO = getAddress('0xC766D0De525d2e39c1b21D2062E57D47cA4d2127')
const AMT = process.env.AMT ?? '1500000'
const cands: string[] = []
try { cands.push(readFileSync(process.env.BASE_KEY_FILE ?? 'base_key.hex', 'utf8').trim()) } catch {}
try { const j = JSON.parse(readFileSync(process.env.WALLET_JSON ?? 'evm_wallet.json', 'utf8')); for (const v of Object.values(j)) if (typeof v === 'string' && /^(0x)?[0-9a-fA-F]{64}$/.test(v)) cands.push(v) } catch {}
const acct = cands.map(k => privateKeyToAccount((k.startsWith('0x') ? k : `0x${k}`) as `0x${string}`)).find(a => a.address === FROM)
if (!acct) { console.log('no key for', FROM); process.exit(1) }
const q = await (await fetch('https://api.relay.link/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
  user: FROM, recipient: TO, originChainId: 8453, destinationChainId: 42220,
  originCurrency: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', destinationCurrency: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', amount: AMT, tradeType: 'EXACT_INPUT' }) })).json() as any
console.log('out', q.details.currencyOut.amountFormatted, 'recipient', q.details.recipient)
if (getAddress(q.details.recipient) !== TO) throw new Error('recipient mismatch')
const pub = createPublicClient({ chain: base, transport: http('https://mainnet.base.org') })
const w = createWalletClient({ account: acct, chain: base, transport: http('https://mainnet.base.org') })
for (const s of q.steps) for (const it of s.items) {
  const d = it.data
  if (s.id === 'approve') {
    const f = decodeFunctionData({ abi: parseAbi(['function approve(address,uint256)']), data: d.data })
    console.log('approve', d.to, f.args[0], f.args[1].toString())
    if (getAddress(d.to) !== getAddress('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913') || f.args[1] !== BigInt(AMT)) throw new Error('approve not exact')
  } else console.log(s.id, 'to', d.to, 'value', d.value, 'datalen', d.data.length)
  if (BigInt(d.value ?? 0) !== 0n) throw new Error('nonzero value')
  if (process.env.GO !== '1') continue
  const tx = await w.sendTransaction({ to: d.to, data: d.data, value: 0n, chain: base })
  const rc = await pub.waitForTransactionReceipt({ hash: tx })
  console.log(s.id, 'tx', tx, rc.status)
}
