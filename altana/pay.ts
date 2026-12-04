// The agent pays an outside x402 seller in wARS from its Altana wallet, signing with its capped session key (ERC-1271, Permit2 rail).
// Restores the session from session.json (no secret) + SESSION_KEYFILE. Prints the HTTP status, a body snippet and the settle tx.
import { readFileSync } from 'node:fs'
import { deserializeSession, signerFromPrivateKey } from '@altananetwork/sdk'
import { client } from './wallet.ts'
const URL_ = process.env.URL ?? 'https://landingen24h.com/celo/ar/dolar?casa=all'
const session = deserializeSession(JSON.parse(readFileSync(new URL(process.env.SESSION_JSON ?? './session.json', import.meta.url), 'utf8')), signerFromPrivateKey(readFileSync(process.env.SESSION_KEYFILE!, 'utf8').trim() as `0x${string}`))
// ONLY_ASSET: narrow the seller's 402 offer to one token before the SDK picks (it takes the first eip3009 option).
if (process.env.ONLY_ASSET) {
  const only = process.env.ONLY_ASSET.toLowerCase(), real = globalThis.fetch
  globalThis.fetch = (async (u: any, i: any) => {
    const r = await real(u, i)
    const h = r.headers.get('payment-required')
    if (r.status !== 402 || !h) return r
    const d = JSON.parse(Buffer.from(h, 'base64').toString('utf8'))
    d.accepts = d.accepts.filter((a: any) => String(a.asset).toLowerCase() === only)
    const hs = new Headers(r.headers); hs.set('payment-required', Buffer.from(JSON.stringify(d)).toString('base64'))
    return new Response(await r.text(), { status: 402, headers: hs })
  }) as any
}
try {
  const res = await client.fetchWithX402({ session, url: URL_, preferRail: "permit2", chainId: 42220, init: { headers: { accept: 'application/json' } } } as any)
  console.log('status', res.status, (await res.text()).slice(0, 200))
  const h = res.headers.get('payment-response') ?? res.headers.get('x-payment-response')
  if (h) console.log('settle', Buffer.from(h, 'base64').toString('utf8').slice(0, 300))
} catch (e: any) { console.log('REFUSED', e.code ?? '', String(e.message).slice(0, 300)) }
