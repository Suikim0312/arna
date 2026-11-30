// Shared client config. All settings via env, defaults = LOCALNET.
//   RPC_URL  (default http://127.0.0.1:8999)
//   WALLET   (default ~/solana-builders-3/keys/main.json)
//   STATE    (default app/state.localnet.json — addresses created by previous steps)
import fs from "fs";
import os from "os";
import path from "path";
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, TransactionSignature } from "@solana/web3.js";
import vaultIdl from "../target/idl/liquidity_vault.json";
import type { LiquidityVault } from "../target/types/liquidity_vault";

export const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:8999";
export const WALLET = process.env.WALLET ?? path.join(os.homedir(), "solana-builders-3/keys/main.json");
export const STATE_FILE = process.env.STATE ?? path.join(__dirname, "state.localnet.json");
export const NETWORK = /127\.0\.0\.1|localhost/.test(RPC_URL) ? "localnet" : RPC_URL;

export const loadKeypair = (p: string) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));

export function ctx() {
  const connection = new Connection(RPC_URL, "confirmed");
  const payer = loadKeypair(WALLET);
  const provider = new AnchorProvider(connection, new Wallet(payer), { commitment: "confirmed" });
  const vaultProgram = new Program<LiquidityVault>(vaultIdl as LiquidityVault, provider);
  return { connection, payer, provider, vaultProgram };
}

export type State = Record<string, string>;
export const loadState = (): State => (fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) : {});
export function saveState(patch: State) {
  const s = { ...loadState(), ...patch };
  fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2) + "\n");
  return s;
}
export const pk = (s: State, k: string) => {
  if (!s[k]) throw new Error(`state key "${k}" missing in ${STATE_FILE} — run previous step first`);
  return new PublicKey(s[k]);
};

export const info = (k: string, v: unknown) => console.log(`  ${k.padEnd(30)} ${v}`);
export const sig = (k: string, s: string) => console.log(`  SIG ${k.padEnd(26)} ${s}`);
export const header = (t: string) => console.log(`\n=== ${t} [${NETWORK}]`);

/** Print the real on-chain program logs of a transaction (filtered to interesting lines). */
export async function printLogs(connection: Connection, s: TransactionSignature, filter?: RegExp) {
  const tx = await connection.getTransaction(s, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  const logs = tx?.meta?.logMessages ?? [];
  for (const l of logs) if (!filter || filter.test(l)) console.log(`    | ${l}`);
  return tx;
}

/** Token balance delta of `owner` for `mint` within a tx, from pre/post token balances (real on-chain data). */
export function tokenDelta(tx: any, owner: PublicKey, mint: PublicKey): bigint {
  const f = (arr: any[]) =>
    BigInt(arr?.find((b) => b.owner === owner.toBase58() && b.mint === mint.toBase58())?.uiTokenAmount.amount ?? "0");
  return f(tx.meta.postTokenBalances) - f(tx.meta.preTokenBalances);
}

export async function run(main: () => Promise<void>) {
  try {
    await main();
  } catch (e: any) {
    console.error("\nERROR:", e?.message ?? e);
    if (e?.logs) for (const l of e.logs) console.error("    | " + l);
    if (typeof e?.getLogs === "function") {
      try { for (const l of await e.getLogs()) console.error("    | " + l); } catch {}
    }
    process.exit(1);
  }
}
