// Create (once) a test-buyer key in secrets and send it 0.02 USDT from the agent EOA. Prints only addresses/tx.
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs'
import { createWalletClient, createPublicClient, http, parseAbi, getAddress } from 'viem'
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts'
import { celo } from 'viem/chains'
import { withAttribution } from '@celo/attribution-tags'
const BK = process.env.BUYER_KEY_FILE ?? 'celo_testbuyer_key.hex'
if (!existsSync(BK)) { writeFileSync(BK, generatePrivateKey()); chmodSync(BK, 0o600) }
const buyer = privateKeyToAccount(readFileSync(BK, 'utf8').trim() as `0x${string}`)
const raw = readFileSync(process.env.KEY_FILE ?? 'celo_key.hex', 'utf8').trim()
const agent = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
const USDT = getAddress('0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e')
const abi = parseAbi(['function transfer(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)'])
const pub = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') })
console.log('agent', agent.address, 'buyer', buyer.address)
console.log('agent USDT', await pub.readContract({ address: USDT, abi, functionName: 'balanceOf', args: [agent.address] }))
const w = createWalletClient({ account: agent, chain: celo, transport: http('https://forno.celo.org') }).extend(withAttribution('celo_3b6782d3d9e3'))
const tx = await w.writeContract({ address: (process.env.TOKEN ?? USDT) as `0x${string}`, abi, functionName: 'transfer', args: [buyer.address, BigInt(process.env.AMT ?? '20000')] })
console.log('tx', tx)
const rc = await pub.waitForTransactionReceipt({ hash: tx })
console.log('status', rc.status, 'buyer USDT', await pub.readContract({ address: USDT, abi, functionName: 'balanceOf', args: [buyer.address] }))
