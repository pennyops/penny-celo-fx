// Grant the agent a capped, expiring Altana session on Celo for x402 data buys in wARS, then set up the Permit2 rail.
// Session key: secrets file SESSION_KEYFILE (created once). Serialized session (no secret): session.json. GO=1 to send.
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs'
import { generatePrivateKey } from 'viem/accounts'
import { signerFromPrivateKey, serializeSession, PERMIT2_ADDRESS } from '@altananetwork/sdk'
import { client, signer as admin, wallet } from './wallet.ts'
export const WARS = '0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D' as const
const SK = process.env.SESSION_KEYFILE!
if (!existsSync(SK)) { writeFileSync(SK, generatePrivateKey()); chmodSync(SK, 0o600) }
const permissions = {
  calls: [{ to: WARS }],
  spend: [{ limit: BigInt(process.env.CAP ?? '20000000000000000000'), period: 'day' as const, token: WARS }], // 20 wARS/day
}
const expiry = Math.floor(Date.now() / 1000) + Number(process.env.DAYS ?? '10') * 86400
console.log('wallet', wallet.address, 'cap wARS/day', permissions.spend[0].limit.toString(), 'expiry', new Date(expiry * 1000).toISOString())
if (process.env.GO !== '1') { console.log('dry: GO=1 to grant'); process.exit(0) }
const session = await client.grantSession({ wallet, signer: admin, sessionSigner: signerFromPrivateKey(readFileSync(SK, 'utf8').trim() as `0x${string}`), permissions, expiry, ...(process.env.REGISTER === '1' ? {} : { register: false }) })
writeFileSync(new URL('./session.json', import.meta.url), JSON.stringify(serializeSession(session), null, 1))
console.log('grant tx', session.transactionHash)
const a = await client.approveTokenForPermit2({ wallet, signer: admin, token: WARS, amount: BigInt(process.env.P2_AMT ?? '45000000000000000000') })
console.log('permit2 approve', a.status, a.transactionHash)
const c = await client.approveSignatureChecker({ wallet, signer: admin, session, checker: PERMIT2_ADDRESS })
console.log('signature checker', c.status, c.transactionHash)
