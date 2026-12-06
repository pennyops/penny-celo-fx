// Gasless Relay bridge: 0x455F (Base USDC) -> agent EOA (Celo USDT). Signs ONE EIP-3009 ReceiveWithAuthorization after strict checks. DRY unless GO=1.
import { readFileSync } from 'node:fs'
import { getAddress } from 'viem'
import { mnemonicToAccount } from 'viem/accounts'
const FROM = getAddress('0x455F7c3D91bD41B72060A23df0a291a1f9E88c35'), TO = getAddress('0xC766D0De525d2e39c1b21D2062E57D47cA4d2127')
const USDC = getAddress('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'), AMT = process.env.AMT ?? '1500000'
const j = JSON.parse(readFileSync(process.env.WALLET_JSON ?? 'evm_wallet.json', 'utf8'))
const acct = mnemonicToAccount(j.mnemonic, { path: j.path })
if (acct.address !== FROM) throw new Error('key mismatch')
const q = await (await fetch('https://api.relay.link/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
  user: FROM, recipient: TO, originChainId: 8453, destinationChainId: 42220, originCurrency: USDC,
  destinationCurrency: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e', amount: AMT, tradeType: 'EXACT_INPUT', usePermit: true }) })).json() as any
if (getAddress(q.details.recipient) !== TO) throw new Error('recipient mismatch')
console.log('out USDT', q.details.currencyOut.amountFormatted)
for (const s of q.steps) for (const it of s.items) {
  const sg = it.data.sign, m = sg.value
  console.log(s.id, 'domain', sg.domain.name, sg.domain.chainId, sg.domain.verifyingContract, 'primary', sg.primaryType, 'from', m.from, 'to', m.to, 'value', String(m.value), 'validBefore', String(m.validBefore))
  if (getAddress(sg.domain.verifyingContract) !== USDC || Number(sg.domain.chainId) !== 8453 || sg.primaryType !== 'ReceiveWithAuthorization'
      || getAddress(m.from) !== FROM || String(m.value) !== AMT) throw new Error('sign payload failed checks')
  console.log('post', it.data.post?.endpoint)
  if (process.env.GO !== '1') continue
  const sig = await acct.signTypedData({ domain: sg.domain, types: sg.types, primaryType: sg.primaryType, message: m })
  const ep = it.data.post.endpoint
  const r = await fetch(`https://api.relay.link${ep}${ep.includes('?') ? '&' : '?'}signature=${sig}`, { method: it.data.post.method ?? 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(it.data.post.body ?? {}) })
  console.log('posted', r.status, (await r.text()).slice(0, 300))
  console.log('check', it.check?.endpoint)
}
