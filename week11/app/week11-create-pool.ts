// Week 11: create a Raydium CLMM pool for two own tokens (client-side, Raydium program cloned from devnet).
import { SystemProgram, SYSVAR_RENT_PUBKEY } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { ctx, header, info, sig, saveState, printLogs, run, NETWORK } from "./common";
import {
  AMM_CONFIG, CLMM_PROGRAM_ID, clmmProgram, poolPda, poolVaultPda, observationPda, bitmapExtPda,
  sortMints, sqrtPriceX64FromFraction, priceFromSqrtX64, toBN,
} from "./raydium";

run(async () => {
  const { connection, payer, provider } = ctx();
  const clmm = clmmProgram(provider);
  header("week 11: Raydium CLMM create_pool");
  info("CLMM program", CLMM_PROGRAM_ID.toBase58());
  info("AmmConfig", AMM_CONFIG.toBase58());
  const cfg: any = await (clmm.account as any).ammConfig.fetch(AMM_CONFIG);
  info("config tick_spacing / fee", `${cfg.tickSpacing} / ${cfg.tradeFeeRate} (1e-6)`);

  // two own tokens, 6 decimals, 10M each to the payer
  const D = 10n ** 6n;
  const mA = await createMint(connection, payer, payer.publicKey, null, 6);
  const mB = await createMint(connection, payer, payer.publicKey, null, 6);
  const [mint0, mint1] = sortMints(mA, mB);
  for (const m of [mint0, mint1]) {
    const ata = await getOrCreateAssociatedTokenAccount(connection, payer, m, payer.publicKey);
    sig(`mintTo 10M ${m.toBase58().slice(0, 6)}`, await mintTo(connection, payer, m, ata.address, payer, 10_000_000n * D));
  }
  info("token_mint_0", mint0.toBase58());
  info("token_mint_1", mint1.toBase58());

  // initial price: 1.5 token1 per token0 (same decimals)
  const sqrtPriceX64 = sqrtPriceX64FromFraction(3n, 2n);
  const pool = poolPda(mint0, mint1);
  const s = await clmm.methods
    .createPool(toBN(sqrtPriceX64), toBN(0n))
    .accountsPartial({
      poolCreator: payer.publicKey, ammConfig: AMM_CONFIG, poolState: pool,
      tokenMint0: mint0, tokenMint1: mint1,
      tokenVault0: poolVaultPda(pool, mint0), tokenVault1: poolVaultPda(pool, mint1),
      observationState: observationPda(pool), tickArrayBitmap: bitmapExtPda(pool),
      tokenProgram0: TOKEN_PROGRAM_ID, tokenProgram1: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId, rent: SYSVAR_RENT_PUBKEY,
    })
    .rpc();
  sig("create_pool", s);
  await printLogs(connection, s, /Program (log|data|DRay)/);

  const ps: any = await (clmm.account as any).poolState.fetch(pool);
  const sp = BigInt(ps.sqrtPriceX64.toString());
  info("pool id", pool.toBase58());
  info("tick_spacing", ps.tickSpacing);
  info("sqrt_price_x64 (sent)", sqrtPriceX64);
  info("sqrt_price_x64 (on-chain)", sp);
  info("price token1/token0", priceFromSqrtX64(sp));
  info("tick_current", ps.tickCurrent);
  info("liquidity", ps.liquidity.toString());
  info("vault_0 / vault_1", `${ps.tokenVault0.toBase58()} / ${ps.tokenVault1.toBase58()}`);

  saveState({
    network: NETWORK, mint0: mint0.toBase58(), mint1: mint1.toBase58(), pool: pool.toBase58(),
    ammConfig: AMM_CONFIG.toBase58(), tickSpacing: String(ps.tickSpacing),
    sqrtPriceX64Initial: sp.toString(), createPoolSig: s,
  });
});
