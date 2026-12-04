# Penny FX Quote (Celo, x402)

Pay-per-call FX quotes for Celo stablecoin corridors (USD₮/USDC to NGN, BRL, ARS, MXN, COP, ZAR, IDR, ...), priced from live Textile rates. Built for agents: one HTTP call, paid per request over x402, no account or API key needed.

- Live: https://penny-celo-fx.netlify.app/
- Demo video (2 min): https://penny-celo-fx.netlify.app/demo.mp4
- Terms and support: https://penny-celo-fx.netlify.app/terms
- ERC-8004 identity: agentId **10214** in the IdentityRegistry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` on Celo (registration tx `0xc25aedc60365d4a653ae7d3d5c31c8593b195898713af309e28de0ba6bf00e05`)
- Transactions are tagged with ERC-8021 attribution via `@celo/attribution-tags`.

## Endpoints

| Endpoint | Price | What it returns |
|---|---|---|
| `GET /api/pairs` | free | currencies and Textile pairs available right now |
| `GET /agent.json` | free | ERC-8004 registration file |
| `GET /api/quote?from=USDT&to=NGN&amount=10` | ~0.001 USD | `{from, to, amount, rate, result, path, source, at}`; routes direct, inverse, or crossed via USD₮ |
| `GET /api/attribution?tx=0x...` | ~0.001 USD | ERC-8021 tag check for a Celo mainnet tx: codes, app/wallet/service roles, who gets credit |

Bad input (missing amount, malformed tx hash) is rejected with a 400 *before* the payment step, so a broken request never costs anything.

## Ways to pay (x402 v2, `exact` scheme)

The 402 response offers five options; the buyer's client picks one:

| Network | Asset | Amount per call |
|---|---|---|
| Celo | USDC | 0.001 |
| Celo | USD₮ | 0.001 |
| Celo | wARS (Permit2) | 2 wARS |
| Celo | wBRL (Permit2) | 0.006 wBRL |
| Base | USDC | 0.001 |

Celo payments settle through the Celo x402 facilitator (`api.x402.celo.org`); for the Permit2 local-currency options the facilitator sponsors the EIP-2612 permit (extension `eip2612GasSponsoring`), so a buyer holding only wARS or wBRL needs no CELO for gas. Base USDC uses the PayAI facilitator.

Try it (returns the 402 payment requirements as JSON):

```
curl -s -H 'Accept: application/json' 'https://penny-celo-fx.netlify.app/api/quote?from=USDT&to=NGN&amount=10'
```

Pay and fetch with the reference buyer (`@x402/fetch`):

```
KEYFILE=./buyer.hex npx tsx src/buyer.ts
```

Pay in a local stablecoin instead (the wallet needs only the token, no CELO):

```
KEYFILE=./buyer.hex PAY_ASSET=0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D npx tsx src/buyer.ts   # wARS
```

Two things a client needs for the Permit2 options, both in `src/buyer.ts`: (1) opt the token in to the client's spend controls (`client.setSpendControls({ allowedAssets: [{ network, asset, maxAmountPerPayment }] })`); `@x402/core` otherwise drops non-default assets silently and falls back to USDC; (2) give `ExactEvmScheme` an RPC (`{ rpcUrl }`) so it can read the Permit2 allowance and sign the EIP-2612 permit that the facilitator sponsors.

## Textile FX treasury

Revenue arrives in several currencies. The agent rebalances its float between USD₮ and local stablecoins on Textile FX (RFQ v2, keyless with an EIP-712 TakerControl proof), with the attribution tag on the swap tx. First tagged conversion: 1.1 USD₮ -> 1,910.73 wARS, Celo tx `0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389` (`src/textile_swap.ts`).

### Reproduce a Textile FX conversion

```
# preview + firm RFQ only (prints the quote, sends nothing):
KEY_FILE=./celo_key.hex SELL=0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e BUY=0x0DC4F92879B7670e5f4e4e6e3c801D229129D90D AMT=1100000 npx tsx src/textile_swap.ts
# execute it (approve if needed, swap with the attribution suffix, then submit the tx hash to Textile):
GO=1 KEY_FILE=./celo_key.hex SELL=... BUY=... AMT=1100000 npx tsx src/textile_swap.ts
```

`SELL`/`BUY` are token addresses (defaults: USD₮ -> wARS), `AMT` is in the sell token's base units (1100000 = 1.1 USD₮). The script prints `preview`, `request` (the firm quote), `approve tx` if an allowance was needed, `swap tx <hash> success`, and Textile's `submit` response. The script refuses any approval larger than 2x `AMT` (never unlimited). The first run is on Celo mainnet: [0x615226a3...](https://celoscan.io/tx/0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389). Check its attribution suffix with the paid checker (`/api/attribution?tx=...`) or locally with `verifyTx` from `@celo/attribution-tags`.

## Onchain evidence (Celo mainnet)

- ERC-8004 registration: `0xc25aedc60365d4a653ae7d3d5c31c8593b195898713af309e28de0ba6bf00e05`
- Textile FX conversion (tagged): `0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389`
- The agent as a buyer: it pays for its own Celo RPC on [buy](https://usebuy.ai/) (Chainstack route, 0.01 USD₮ per batch over x402) to read its float before rebalancing (`src/treasury_check.ts`). First paid call: `0xcae61b5ce337b7a82e5afd5a6e34ab9ef663e036970fca62b4c1ac125946c2f2`
- x402 settlement self-test from my own test wallet (a test, not a user): `0x944c3e17f495ad882a8f481cf6f6acd56940351e1b1977847271e0023e60b599`
- Local-currency payment to an outside seller: before selling wARS on Textile FX the agent buys Argentine USD/ARS market quotes from AR Data Agent (an independent x402 seller listed on buy) and pays 15 wARS per check (`src/ar_market.ts`). Payments: [0xd9db15b2...](https://celoscan.io/tx/0xd9db15b272ad5252a782c64e6cae9b6784a9f9a4e9035d28767fe33c3a73c27b), [0x38e116c5...](https://celoscan.io/tx/0x38e116c5f89ae28c565650cc130a2ad1f55d6f141f0ff45781b773e0a2f6e393) (Textile bid 1746.67 vs cripto dollar 1742.95 ARS, +0.21%, inside the 5% guard).
- Gasless wARS payment, self-test from my own test wallet holding 2+ wARS and 0 CELO (Permit2 + sponsored EIP-2612 permit; a test, not a user): [0xc4d37e17...](https://celoscan.io/tx/0xc4d37e1794c973800a17da82b2063ed70168f8f00cfe7218804390eb29e60897)

Status, honestly: the service is live and paid calls settle end to end, but there are no outside paying users yet. If you build on a Celo corridor and want FX quotes for your agent, open an issue and I'll help you integrate.

## Files

- `src/fx.ts` Hono app: x402 middleware (`@x402/hono`), Textile rate lookup, attribution checker, ERC-8004 registration file.
- `src/lambda.ts` / `src/netlify.ts` Netlify Functions adapter. `src/local.ts` local dev server.
- `src/buyer.ts` reference buyer using `@x402/fetch` (reads its key from `KEYFILE`).
- `src/rebalance.ts` is the loop: paid balance read on buy, then a threshold rule (wARS above 1500 is sold down to 500 for USD₮ on Textile FX; dry unless `GO_SWAP=1`; before a sale it runs the market guard in `src/ar_market.ts`, which pays an outside seller in wARS for Argentine quotes and holds if Textile's bid is more than 5% worse than the cripto dollar; `BALANCES_JSON` tests the rule offline). First autonomous run: paid read [0xd7d2d844...](https://celoscan.io/tx/0xd7d2d8442ce55494621665d7c9ca2b8fac5002fa68ee2b193dd0e5507dc87b47), then sold 1750 wARS for 1.0027 USD₮ on Textile FX, swap [0x5612cf01...](https://celoscan.io/tx/0x5612cf01e75407dddafb7f59a79a32398dd146eb3d1b9cf18bcf464ff070561c). `src/treasury_check.ts` reads the agent's CELO/USD₮/USDC/wARS/wBRL balances through paid Chainstack RPC on buy. `src/register8004.ts` one-time ERC-8004 registration. `src/textile_swap.ts` Textile RFQ conversion.
- `src/bridge_permit.ts`, `src/bridge_relay.ts`, `src/fundbuyer.ts` treasury helpers (dry run unless `GO=1`; keys read from `KEY_FILE`).

## Run

```
npm install
npx tsx src/local.ts          # needs X402_API_KEY for the Celo facilitator
```

Tests (Node 23+): `npm test` runs 13 tests: the wARS market guard, the rebalance rule (incl. Textile's RFQ minimum), rate routing (direct, inverse, crossed via USD₮, unknown/zero-priced pairs) on a fixed ticker snapshot, bad input rejected before the payment step, the unpaid 402, and the ERC-8004 file and terms page.

Build for Netlify: `npx esbuild src/lambda.ts --bundle --platform=node --target=node20 --format=cjs --outfile=build/fx.js`.

MIT licensed.
