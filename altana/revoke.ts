// Revoke a session key (admin signer), so the agent is stopped. Reads the serialized session (SESSION_JSON, no secret). GO=1.
import { readFileSync } from 'node:fs'
import { client, signer as admin, wallet } from './wallet.ts'
const s = JSON.parse(readFileSync(new URL(process.env.SESSION_JSON ?? './session.json', import.meta.url), 'utf8'))
console.log('revoking session key', s.publicKey.slice(0, 20) + '...', 'on wallet', wallet.address)
if (process.env.GO !== '1') { console.log('dry'); process.exit(0) }
const r: any = await client.revokeSession({ wallet, signer: admin, session: s.publicKey })
console.log('revoke tx', r.transactionHash, r.status ?? '')
