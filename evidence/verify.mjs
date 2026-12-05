// Re-checks every tx in evidence/onchain.json against a public Celo RPC.
// Usage: node evidence/verify.mjs [rpcUrl ...]   (Node 18+, no dependencies)
// Public RPCs drop requests under load, so each call rotates through several endpoints.
import { readFileSync } from "node:fs";
const RPCS = process.argv.length > 2 ? process.argv.slice(2)
  : ["https://forno.celo.org", "https://rpc.ankr.com/celo", "https://celo.drpc.org"];
const ev = JSON.parse(readFileSync(new URL("./onchain.json", import.meta.url)));
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const TOKENS = {
  "0x48065fbbe25f71c9282ddf5e1cd6d6a887483d5e": ["USDT", 6],
  "0xceba9300f2b948710d2653dd7b07f33a8b32118c": ["USDC", 6],
  "0x0dc4f92879b7670e5f4e4e6e3c801d229129d90d": ["wARS", 18],
};
const tagHex = Buffer.from(ev.attribution_tag).toString("hex");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function rpcOnce(url, method, params) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15000) });
  const j = await r.json(); if (j.error) throw new Error(j.error.message); return j.result;
}
// null from one node can mean "rate-limited", so try the next endpoint before giving up
async function rpc(method, params) {
  for (let a = 0; a < 3 * RPCS.length; a++) {
    if (a >= RPCS.length) await sleep(1000 * a);
    try { const res = await rpcOnce(RPCS[a % RPCS.length], method, params); if (res) return res; } catch (e) { /* next */ }
  }
  return null;
}
const addr = (t) => "0x" + t.slice(26);
let bad = 0;
for (const run of ev.runs) {
  // public RPCs rate-limit bursts and answer null; retry before calling a tx missing
  const tx = await rpc("eth_getTransactionByHash", [run.tx]);
  const rc = await rpc("eth_getTransactionReceipt", [run.tx]);
  await sleep(500);
  if (!tx || !rc) { console.log(`MISSING  ${run.id} ${run.tx}`); bad++; continue; }
  const blk = await rpc("eth_getBlockByNumber", [rc.blockNumber, false]);
  const when = blk ? new Date(parseInt(blk.timestamp, 16) * 1000).toISOString() : "(block time n/a)";
  const ok = rc.status === "0x1";
  const tagged = tx.input.toLowerCase().includes(tagHex);
  const moves = rc.logs.filter((l) => l.topics[0] === TRANSFER && l.topics.length === 3).map((l) => {
    const [sym, dec] = TOKENS[l.address.toLowerCase()] || [l.address.slice(0, 10), 18];
    return `${Number(BigInt(l.data)) / 10 ** dec} ${sym} ${addr(l.topics[1]).slice(0, 8)}->${addr(l.topics[2]).slice(0, 8)}`;
  });
  const tagNote = run.expect_tag ? (tagged ? "tag:yes" : "tag:MISSING") : (tagged ? "tag:yes" : "tag:n/a");
  if (!ok || (run.expect_tag && !tagged)) bad++;
  console.log(`${ok ? "OK      " : "FAILED  "} ${run.id.padEnd(22)} ${when} from ${tx.from.slice(0, 8)} ${tagNote} | ${moves.join("; ") || "no ERC-20 transfer"}`);
  console.log(`         ${ev.explorer}${run.tx}`);
}
console.log(bad ? `\n${bad} problem(s)` : `\nall ${ev.runs.length} transactions verified`);
process.exit(bad ? 1 : 0);
