# Penny FX Quote (Celo, x402)

Pay-per-call FX quotes for Celo stablecoin corridors (USDT/USDC to NGN, BRL, ARS, KES, MXN, COP, ...), priced from live Textile rates.

- Live: https://penny-celo-fx.netlify.app/
- Paid endpoint: `GET /api/quote?from=USDT&to=NGN&amount=10` (x402, 0.001 USDC or USDT on Celo mainnet, settled through the Celo x402 facilitator `api.x402.celo.org`)
- Free: `GET /api/pairs`, `GET /agent.json`
- ERC-8004 identity: agentId **10214** in the IdentityRegistry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` on Celo (registration tx `0xc25aedc60365d4a653ae7d3d5c31c8593b195898713af309e28de0ba6bf00e05`)
- Transactions are tagged with ERC-8021 attribution via `@celo/attribution-tags`.

## Textile FX treasury
The agent moves float between USD₮ and local stablecoins on Textile FX (RFQ v2, keyless with an EIP-712 TakerControl proof). First tagged conversion: 1.1 USD₮ -> 1,910.73 wARS, Celo tx `0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389` (`src/textile_swap.ts`).

## Files
- `src/fx.ts` Hono app: x402 middleware (`@x402/hono`), Textile rate lookup, ERC-8004 registration file.
- `src/lambda.ts` / `src/netlify.ts` Netlify Functions adapter. `src/local.ts` local dev server.
- `src/buyer.ts` reference buyer using `@x402/fetch` (reads its key from `KEYFILE`).
- `src/register8004.ts` one-time ERC-8004 registration.

## Run
```
npm install
npx tsx src/local.ts          # needs X402_API_KEY for the facilitator
KEYFILE=./buyer.hex npx tsx src/buyer.ts
```
Build for Netlify: `npx esbuild src/lambda.ts --bundle --platform=node --target=node20 --format=cjs --outfile=build/fx.js`.

MIT licensed.
