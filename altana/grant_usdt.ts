// Second session for the EIP-3009 rail (Altana SDK 1.2.0 can't sign Celo's standard x402 'permit2', so wARS is out for now):
// calls USD₮ only, 0.05 USD₮/day cap, 10-day expiry; the token itself is the ERC-1271 signature checker. Saves session_usdt.json. GO=1.
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs'
import { generatePrivateKey } from 'viem/accounts'
import { signerFromPrivateKey, serializeSession } from '@altananetwork/sdk'
import { client, signer as admin, wallet } from './wallet.ts'
const USDT = '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e' as const
const SK = process.env.SESSION_KEYFILE!
if (!existsSync(SK)) { writeFileSync(SK, generatePrivateKey()); chmodSync(SK, 0o600) }
const permissions = { calls: [{ to: USDT }], spend: [{ limit: BigInt(process.env.CAP ?? '50000'), period: 'day' as const, token: USDT }] }
const expiry = Math.floor(Date.now() / 1000) + 10 * 86400
if (process.env.GO !== '1') { console.log('dry'); process.exit(0) }
const session = await client.grantSession({ wallet, signer: admin, sessionSigner: signerFromPrivateKey(readFileSync(SK, 'utf8').trim() as `0x${string}`), permissions, expiry, register: false } as any)
writeFileSync(new URL('./session_usdt.json', import.meta.url), JSON.stringify(serializeSession(session), null, 1))
console.log('grant tx', session.transactionHash)
const c = await client.approveSignatureChecker({ wallet, signer: admin, session, checker: USDT })
console.log('signature checker', c.status, c.transactionHash)
