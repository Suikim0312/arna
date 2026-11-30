// Utility: print real token balance deltas of the wallet for a given signature (from tx meta).
// usage: npx tsx app/tx-deltas.ts <SIG> <MINT>...
import { PublicKey } from "@solana/web3.js";
import { ctx, tokenDelta, run } from "./common";
run(async () => {
  const { connection, payer } = ctx();
  const [s, ...mints] = process.argv.slice(2);
  const tx = await connection.getTransaction(s, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  console.log(`  deltas for ${s}`);
  for (const m of mints) console.log(`  wallet delta ${m}: ${tokenDelta(tx, payer.publicKey, new PublicKey(m))}`);
});
