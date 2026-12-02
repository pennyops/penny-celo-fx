import app from './fx.js'
const r1 = await app.fetch(new Request('http://x/'))
console.log(r1.status, await r1.text())
const r2 = await app.fetch(new Request('http://x/api/quote?from=USDT&to=NGN&amount=10', { headers: { accept: 'application/json' } }))
console.log(r2.status, (await r2.text()).slice(0, 4000))
