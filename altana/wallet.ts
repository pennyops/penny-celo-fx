// Penny's Altana smart agentic wallet on Celo: prints the wallet address and fee currencies. Admin key read from KEYFILE.
import { readFileSync } from 'node:fs'
import { createClient, CELO, signerFromPrivateKey } from '@altananetwork/sdk'
// CELO_ONLY=1 drops the SDK's 'provisionAlso: Ethereum' step (relay returned 'price unavailable for eth' on 2026-12-04).
const NET = process.env.CELO_ONLY === '1' ? { ...CELO, provisionAlso: [] } : CELO
export const client = createClient({ chains: [NET as typeof CELO], appCode: ['penny_fx', 'celo_3b6782d3d9e3'] })
export const signer = signerFromPrivateKey(readFileSync(process.env.KEYFILE!, 'utf8').trim() as `0x${string}`)
export const wallet = await client.createWallet({ signer })
if (import.meta.url === `file://${process.argv[1]}`) {
  console.log('wallet', wallet.address)
  try { console.log('fees', JSON.stringify(await (client as any).feeCurrencies({ chainId: 42220 }), (_k, v) => typeof v === 'bigint' ? v.toString() : v).slice(0, 600)) } catch (e: any) { console.log('fees ERR', e.message?.slice(0, 200)) }
}
