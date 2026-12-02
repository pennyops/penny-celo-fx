// One-time: register Penny FX Quote in the ERC-8004 IdentityRegistry on Celo mainnet (attribution-tagged).
import { readFileSync } from 'node:fs'
import { createWalletClient, createPublicClient, http, parseAbi, getAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { celo } from 'viem/chains'
import { withAttribution } from '@celo/attribution-tags'
const REG = getAddress('0x8004A169FB4a3325136EB29fA0ceB6D2e539a432')
const URI = 'https://penny-celo-fx.netlify.app/agent.json'
const raw = readFileSync((process.env.KEY_FILE ?? 'celo_key.hex'), 'utf8').trim()
const agent = privateKeyToAccount((raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`)
const abi = parseAbi(['function register(string agentURI) returns (uint256)', 'function balanceOf(address) view returns (uint256)'])
const pub = createPublicClient({ chain: celo, transport: http('https://forno.celo.org') })
console.log('agent', agent.address, 'already owns', await pub.readContract({ address: REG, abi, functionName: 'balanceOf', args: [agent.address] }))
if (process.env.GO !== '1') process.exit(0)
const w = createWalletClient({ account: agent, chain: celo, transport: http('https://forno.celo.org') }).extend(withAttribution('celo_3b6782d3d9e3'))
const tx = await w.writeContract({ address: REG, abi, functionName: 'register', args: [URI] })
console.log('tx', tx)
const rc = await pub.waitForTransactionReceipt({ hash: tx })
const T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
for (const l of rc.logs) if (l.address.toLowerCase() === REG.toLowerCase() && l.topics[0] === T) console.log('agentId', BigInt(l.topics[3]!).toString())
console.log('status', rc.status, 'block', rc.blockNumber)
