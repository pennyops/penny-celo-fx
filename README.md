# Penny FX Quote (Celo, x402)

[![test](https://github.com/pennyops/penny-celo-fx/actions/workflows/test.yml/badge.svg)](https://github.com/pennyops/penny-celo-fx/actions/workflows/test.yml)

Pay-per-call FX quotes for Celo stablecoin corridors (USD₮/USDC to NGN, BRL, ARS, MXN, COP, ZAR, IDR, ...), priced from live Textile rates. Built for agents: one HTTP call, paid per request over x402, no account or API key needed.

Why it helps: an agent that needs a local-currency price normally signs up for an FX data API and manages a key. Here it pays per quote (0.001 USDC/USD₮, or 2 wARS) with no account. When the agent itself converts on Textile FX, the protocol fee on each of its swaps was 0.02% (0.35 wARS on a 1,750 wARS sale, 0.00022 USD₮ on a 1.1 USD₮ buy), settled in one Celo transaction; `node evidence/verify.mjs` shows those transfers. For scale: the World Bank puts the global average cost of sending a $200 remittance at 6.36% ([Remittance Prices Worldwide](https://remittanceprices.worldbank.org/), Q3 2025). That figure covers the whole transfer, including cash-out. The comparable part here, the stablecoin FX leg on Celo, cost 0.02% plus gas. Cash-out to a local bank is not part of this project.

- Live: https://penny-celo-fx.netlify.app/
- Demo video (2 min): https://penny-celo-fx.netlify.app/demo.mp4
- Terms and support: https://penny-celo-fx.netlify.app/terms
- ERC-8004 identity: agentId **10214** in the IdentityRegistry `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` on Celo (registration tx `0xc25aedc60365d4a653ae7d3d5c31c8593b195898713af309e28de0ba6bf00e05`)
- Transactions are tagged with ERC-8021 attribution via `@celo/attribution-tags`.

**Evidence at a glance** (details and tx links further down):
- Rebalance loop (run on demand; nothing in this repo schedules it): `src/rebalance.ts` reads balances (paid x402 call), then sells wARS above a threshold on Textile FX after a market check; first run is linked under [Files](#files).
- Tagged local-currency payments to an independent recipient: the agent pays AR Data Agent (an outside x402 seller) in wARS, see [Onchain evidence](#onchain-evidence-celo-mainnet).
- Textile FX conversion you can reproduce: [Reproduce a Textile FX conversion](#reproduce-a-textile-fx-conversion).
- Altana capped, revocable session wallet: grant, pay, revoke txs in [Altana](#altana-smart-agentic-wallet-capped-revocable-spending).
- Quality: 17 offline tests + `npm audit` (0 production vulnerabilities) run in GitHub Actions on every push.
- Every transaction cited here is re-checkable: `node evidence/verify.mjs` reads all 14 from public Celo RPCs (rotating forno, Ankr and dRPC, since one node alone rate-limits) and prints status, sender, token transfers and whether the calldata carries the attribution tag (list: `evidence/onchain.json`, last output: `evidence/last_run.txt`). GitHub Actions also runs it on every push, so a broken claim fails CI.
- Named outside paying user: none yet (stated honestly below).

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

Or pay in USDC on Base (settled by the PayAI facilitator; self-test Dec 5: [0x1dde58f5...](https://basescan.org/tx/0x1dde58f55ce95d8daef12d138db8d9604ce8de6a435d7d053e465b3efdd1d55c)):

```
KEYFILE=./buyer.hex PAY_NETWORK=eip155:8453 PAY_ASSET=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 PAY_CAP=2000 RPC=https://mainnet.base.org npx tsx src/buyer.ts
```

Two things a client needs for the Permit2 options, both in `src/buyer.ts`: (1) opt the token in to the client's spend controls (`client.setSpendControls({ allowedAssets: [{ network, asset, maxAmountPerPayment }] })`); `@x402/core` otherwise drops non-default assets silently and falls back to USDC; (2) give `ExactEvmScheme` an RPC (`{ rpcUrl }`) so it can read the Permit2 allowance and sign the EIP-2612 permit that the facilitator sponsors.

## Altana smart agentic wallet (capped, revocable spending)

The agent's data purchases can run from an [Altana](https://docs.altana.network/) smart wallet on Celo, `0xaE8C1E1cf19F414617e9abEed5B1347C61d4c270`, through a session key the admin grants with a token allowlist, a daily spend cap and an expiry. The admin key never signs payments; the session key signs x402 authorizations (ERC-1271) and can be revoked at any time. Code: `altana/` (`wallet.ts`, `grant_usdt.ts`, `pay.ts`, `revoke.ts`; keys read from files given by env, never in the repo). `pay.ts` and `revoke.ts` default to `session.json` (the wARS session); for the USD₮ session below run them with `SESSION_JSON=session_usdt.json`.

Run on Celo mainnet, Dec 4 2026:

1. Session granted: calls USD₮ only, 0.05 USD₮ per day, 10-day expiry: [0xa51b3141...](https://celoscan.io/tx/0xa51b3141fd8a754cdbbec0553942d53450be86d7e5fd08b1493d288819cf1625), signature checker approved: [0x9b426fe8...](https://celoscan.io/tx/0x9b426fe8f3a888732ca62fc6aca0c45a31eeddebfed0ac468f6ba9ced07bb07a)
2. The session pays an outside x402 seller (AR Data Agent, Argentine USD/ARS quotes, 0.01 USD₮): HTTP 200, settlement [0x69fa46f9...](https://celoscan.io/tx/0x69fa46f950c37c521580c22afa7e53fcc8e037c3387319eb081591c7da057a88)
3. Admin revokes the session: [0x801fe75c...](https://celoscan.io/tx/0x801fe75c647399edf7f4b34764629fd6bb088c121f5ba22fe59b3eb4a2021b34)
4. The same agent call right after is refused before signing: the account no longer accepts that session key.

Findings while building it (Altana SDK 1.2.0): `createWallet` on `CELO` also provisions on Ethereum (`provisionAlso`), and the relay answered `price unavailable for asset eth`, so `wallet.ts` drops that step with `CELO_ONLY=1`; `fetchWithX402` filters out Celo's standard x402 v2 `permit2` offers (it signs `eip3009` and B402 `permit2-exact` only), so wARS/wBRL can't be paid from a session yet; and it takes the first `eip3009` offer, so `pay.ts` narrows the 402 to one token (`ONLY_ASSET`).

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

Re-check all of these yourself: `node evidence/verify.mjs [rpcUrl]` (Node 18+, no dependencies; defaults to https://forno.celo.org). It exits non-zero if any tx is missing, failed, or lacks the tag where one is expected.

- ERC-8004 registration: `0xc25aedc60365d4a653ae7d3d5c31c8593b195898713af309e28de0ba6bf00e05`
- Textile FX conversion (tagged): `0x615226a3b32a677d41d47a1858da960e976449b8877617cd2cc7521b6fa31389`
- The agent as a buyer: it pays for its own Celo RPC on [buy](https://usebuy.ai/) (Chainstack route, 0.01 USD₮ per batch over x402) to read its float before rebalancing (`src/treasury_check.ts`). First paid call: `0xcae61b5ce337b7a82e5afd5a6e34ab9ef663e036970fca62b4c1ac125946c2f2`; it runs once a day (Dec 6: [0x7e64065e...](https://celoscan.io/tx/0x7e64065e99b5b0a4572ea89e3766ac171e01ee78336d9f34d8a4caacab7361b2); Dec 5: [0x07b116eb...](https://celoscan.io/tx/0x07b116ebbbdaaeda74f7968fec8cf9bd5ef864c064f63ae853c350fcafed0193))
- x402 settlement self-test from my own test wallet (a test, not a user): `0x944c3e17f495ad882a8f481cf6f6acd56940351e1b1977847271e0023e60b599`
- Local-currency payment to an outside seller: before selling wARS on Textile FX the agent buys Argentine USD/ARS market quotes from AR Data Agent (an independent x402 seller listed on buy) and pays 15 wARS per check (`src/ar_market.ts`). Payments: [0xd9db15b2...](https://celoscan.io/tx/0xd9db15b272ad5252a782c64e6cae9b6784a9f9a4e9035d28767fe33c3a73c27b), [0x38e116c5...](https://celoscan.io/tx/0x38e116c5f89ae28c565650cc130a2ad1f55d6f141f0ff45781b773e0a2f6e393) (Textile bid 1746.67 vs cripto dollar 1742.95 ARS, +0.21%, inside the 5% guard).
- Gasless wARS payment, self-test from my own test wallet holding 2+ wARS and 0 CELO (Permit2 + sponsored EIP-2612 permit; a test, not a user): [0xc4d37e17...](https://celoscan.io/tx/0xc4d37e1794c973800a17da82b2063ed70168f8f00cfe7218804390eb29e60897)

Discovery: OpenAPI 3.1 document with x402 payment info at [/openapi.json](https://penny-celo-fx.netlify.app/openapi.json) (source: `openapi.json`); listed on [x402scan](https://www.x402scan.com/server/2b5948c6-ade9-4265-8aaa-5e4cdb1137a8) since Dec 5. The attribution check is also listed in the Celo `buy` registry ([registry/providers/penny/celo-attribution](https://github.com/celo-org/buy-skill/tree/main/registry/providers/penny/celo-attribution), merged Dec 6), so agents using `@celo/buy` can find and pay it.

Status, honestly: the service is live and paid calls settle end to end, but there are no outside paying users yet. If you build on a Celo corridor and want FX quotes for your agent, open an issue and I'll help you integrate.

## Files

- `src/fx.ts` Hono app: x402 middleware (`@x402/hono`), Textile rate lookup, attribution checker, ERC-8004 registration file.
- `src/lambda.ts` / `src/netlify.ts` Netlify Functions adapter. `src/local.ts` local dev server.
- `src/buyer.ts` reference buyer using `@x402/fetch` (reads its key from `KEYFILE`).
- `src/rebalance.ts` is the loop: paid balance read on buy, then a threshold rule (wARS above 1500 is sold down to 500 for USD₮ on Textile FX; dry unless `GO_SWAP=1`; before a sale it runs the market guard in `src/ar_market.ts`, which pays an outside seller in wARS for Argentine quotes and holds if Textile's bid is more than 5% worse than the cripto dollar; `BALANCES_JSON` tests the rule offline). First run (started by hand): paid read [0xd7d2d844...](https://celoscan.io/tx/0xd7d2d8442ce55494621665d7c9ca2b8fac5002fa68ee2b193dd0e5507dc87b47), then sold 1750 wARS for 1.0027 USD₮ on Textile FX, swap [0x5612cf01...](https://celoscan.io/tx/0x5612cf01e75407dddafb7f59a79a32398dd146eb3d1b9cf18bcf464ff070561c). `src/treasury_check.ts` reads the agent's CELO/USD₮/USDC/wARS/wBRL balances through paid Chainstack RPC on buy. `src/register8004.ts` one-time ERC-8004 registration. `src/textile_swap.ts` Textile RFQ conversion.
- `src/bridge_permit.ts`, `src/bridge_relay.ts`, `src/fundbuyer.ts` treasury helpers (dry run unless `GO=1`; keys read from files named by env vars, see Configuration).

## Run

```
npm install
npx tsx src/local.ts          # needs X402_API_KEY for the Celo facilitator
```

Tests (Node 23.6+): `npm test` runs 17 tests (also on every push in GitHub Actions, together with `npm audit --omit=dev`, which reports 0 vulnerabilities): the wARS market guard, offline end-to-end runs of the rebalance and market-guard CLIs, the rebalance rule (incl. Textile's RFQ minimum), rate routing (direct, inverse, crossed via USD₮, unknown/zero-priced pairs) on a fixed ticker snapshot, bad input rejected before the payment step, the unpaid 402, and the ERC-8004 file and terms page.

## Configuration (environment variables)

Every script is a dry run unless its `GO` flag is set. Keys are always read from a file path, never from the environment itself.

| Variable | Used by | Default / meaning |
|---|---|---|
| `X402_API_KEY` | `fx.ts` | API key for the Celo x402 facilitator (server only) |
| `X402_NETWORK` | `fx.ts` | `testnet` switches to Celo Sepolia; anything else = mainnet |
| `SELLER_PAY_TO` / `BASE_PAY_TO` | `fx.ts` | payee on Celo (`0xC766...2127`) / on Base (`0x455F...8c35`) |
| `PRICE_UNITS` / `PRICE_WARS` / `PRICE_WBRL` | `fx.ts` | per-call price: 1000 (0.001 USDC/USD₮), 2 wARS, 0.006 wBRL (in base units) |
| `AGENT_ID`, `CELO_RPC` | `fx.ts` | ERC-8004 id (10214); RPC for the attribution checker (forno) |
| `KEYFILE` | `buyer.ts`, `ar_market.ts` | path to the paying key (hex) |
| `KEY_FILE` | `treasury_check.ts`, `textile_swap.ts`, `register8004.ts`, `fundbuyer.ts` | path to the agent key (hex; default `celo_key.hex`) |
| `BUYER_KEY_FILE`, `WALLET_JSON`, `BASE_KEY_FILE` | `fundbuyer.ts`, bridge helpers | test-buyer key (created if missing), wallet JSON and Base key used by the bridge scripts |
| `URL`, `PAY_ASSET`, `PAY_NETWORK`, `PAY_CAP`, `RPC`, `SVC_CODE` | `buyer.ts` | endpoint; asset pin (USD₮); network (`eip155:42220`, or `eip155:8453` for Base); max per payment; RPC; optional builder code |
| `GO` | `treasury_check.ts`, `textile_swap.ts`, `ar_market.ts`, helpers, `register8004.ts` | `1` = actually send / pay |
| `GO_SWAP`, `MARKET_CHECK` | `rebalance.ts` | `GO_SWAP=1` executes the sale; `MARKET_CHECK=0` skips the AR market guard (not recommended) |
| `WARS_MAX`, `WARS_KEEP`, `WARS_MIN_SELL` | `rebalance.ts` | sell when wARS > 1500, down to 500, minimum sale 1750 |
| `BALANCES_JSON`, `QUOTES_JSON`, `TEXTILE_PRICE` | `rebalance.ts`, `ar_market.ts` | offline fixtures used by the tests instead of live calls |
| `AR_URL`, `AR_PAYTO`, `AR_CAP`, `MAX_DEV` | `ar_market.ts` | outside AR data seller, its payee (`0xb6d0...61E1`), per-payment cap (20 wARS), max deviation (5%) |
| `SELL`, `BUY`, `AMT`, `FEE_CURRENCY` | `textile_swap.ts` | token pair, amount in base units, optional fee currency |
| `TO`, `TOKEN`, `CELO_AMT`, `WARS_AMT` | `fundaltana.ts` | funding the Altana smart wallet |

Build for Netlify: `npx esbuild src/lambda.ts --bundle --platform=node --target=node20 --format=cjs --outfile=build/fx.js`.

MIT licensed.
