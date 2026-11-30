// Week 12: swap through the Raydium CLMM pool from week 11.
// A fresh pool has zero liquidity, so first the payer opens a wallet position around the current price,
// then swaps token0->token1 and token1->token0. Amounts are read from real tx data (SwapEvent + token balances).
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, ComputeBudgetProgram } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { ctx, header, info, sig, loadState, saveState, pk, printLogs, tokenDelta, run } from "./common";
import {
  clmmProgram, poolVaultPda, observationPda, bitmapExtPda, tickArrayPda, tickArrayStart, protocolPositionPda,
  personalPositionPda, sqrtPriceAtTick, amountsForLiquidity, toBN, priceFromSqrtX64, AMM_CONFIG,
} from "./raydium";

const Q64 = 1n << 64n;

export async function openWalletPosition(
  clmm: any, payer: Keypair, pool: PublicKey, mint0: PublicKey, mint1: PublicKey,
  tickLower: number, tickUpper: number, amount0Desired: bigint, amount1Desired: bigint,
) {
  const ps: any = await clmm.account.poolState.fetch(pool);
  const spacing = ps.tickSpacing;
  const sp = BigInt(ps.sqrtPriceX64.toString());
  const sa = sqrtPriceAtTick(tickLower), sb = sqrtPriceAtTick(tickUpper);
  const L0 = (amount0Desired * ((sp * sb) / Q64)) / (sb - sp);
  const L1 = (amount1Desired * Q64) / (sp - sa);
  const L = L0 < L1 ? L0 : L1;
  const need = amountsForLiquidity(sp, sa, sb, L);
  const max0 = (need.amount0 * 102n) / 100n + 10n, max1 = (need.amount1 * 102n) / 100n + 10n;
  const lowerStart = tickArrayStart(tickLower, spacing), upperStart = tickArrayStart(tickUpper, spacing);
  const nft = Keypair.generate();
  const s = await clmm.methods
    .openPositionWithToken22Nft(tickLower, tickUpper, lowerStart, upperStart, toBN(L), toBN(max0), toBN(max1), false, null)
    .accountsPartial({
      payer: payer.publicKey, positionNftOwner: payer.publicKey, positionNftMint: nft.publicKey,
      positionNftAccount: getAssociatedTokenAddressSync(nft.publicKey, payer.publicKey, false, TOKEN_2022_PROGRAM_ID),
      poolState: pool, protocolPosition: protocolPositionPda(pool, tickLower, tickUpper),
      tickArrayLower: tickArrayPda(pool, lowerStart), tickArrayUpper: tickArrayPda(pool, upperStart),
      personalPosition: personalPositionPda(nft.publicKey),
      tokenAccount0: getAssociatedTokenAddressSync(mint0, payer.publicKey),
      tokenAccount1: getAssociatedTokenAddressSync(mint1, payer.publicKey),
      tokenVault0: poolVaultPda(pool, mint0), tokenVault1: poolVaultPda(pool, mint1),
      rent: SYSVAR_RENT_PUBKEY, systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID, tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      vault0Mint: mint0, vault1Mint: mint1,
    })
    .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 })])
    .signers([nft])
    .rpc();
  return { sig: s, nft: nft.publicKey, liquidity: L, max0, max1, lowerStart, upperStart };
}

async function swap(
  clmm: any, connection: any, payer: Keypair, pool: PublicKey, inMint: PublicKey, outMint: PublicKey,
  amountIn: bigint, minOut: bigint, tickArrays: PublicKey[],
) {
  const s = await clmm.methods
    .swapV2(toBN(amountIn), toBN(minOut), toBN(0n), true)
    .accountsPartial({
      payer: payer.publicKey, ammConfig: AMM_CONFIG, poolState: pool,
      inputTokenAccount: getAssociatedTokenAddressSync(inMint, payer.publicKey),
      outputTokenAccount: getAssociatedTokenAddressSync(outMint, payer.publicKey),
      inputVault: poolVaultPda(pool, inMint), outputVault: poolVaultPda(pool, outMint),
      observationState: observationPda(pool), tokenProgram: TOKEN_PROGRAM_ID, tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      inputVaultMint: inMint, outputVaultMint: outMint,
    })
    .remainingAccounts([bitmapExtPda(pool), ...tickArrays].map((p) => ({ pubkey: p, isSigner: false, isWritable: true })))
    .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 })])
    .rpc();
  return s;
}

function decodeSwapEvent(clmm: any, tx: any) {
  for (const l of tx?.meta?.logMessages ?? []) {
    if (!l.startsWith("Program data: ")) continue;
    try {
      const ev = clmm.coder.events.decode(l.slice("Program data: ".length));
      if (ev?.name === "SwapEvent" || ev?.name === "swapEvent") return ev.data;
    } catch {}
  }
  return null;
}

run(async () => {
  const { connection, payer, provider } = ctx();
  const clmm: any = clmmProgram(provider);
  const st = loadState();
  const pool = pk(st, "pool"), mint0 = pk(st, "mint0"), mint1 = pk(st, "mint1");
  const D = 10n ** 6n;
  header("week 12: swap through Raydium CLMM pool");
  let ps: any = await clmm.account.poolState.fetch(pool);
  info("pool", pool.toBase58());
  info("tick_current / liquidity (before)", `${ps.tickCurrent} / ${ps.liquidity}`);

  // 1) liquidity from the wallet: range [2820, 5280] around tick 4054 (multiples of tick_spacing 60)
  const pos = await openWalletPosition(clmm, payer, pool, mint0, mint1, 2820, 5280, 100_000n * D, 150_000n * D);
  sig("open_position_wallet", pos.sig);
  await printLogs(connection, pos.sig, /Program log: (Instruction|.*liquidity)|consumed/i);
  info("position NFT (Token-2022)", pos.nft.toBase58());
  info("liquidity", pos.liquidity);
  info("tick arrays", `${pos.lowerStart}, ${pos.upperStart}`);
  ps = await clmm.account.poolState.fetch(pool);
  info("pool liquidity (after position)", ps.liquidity.toString());
  const taLow = tickArrayPda(pool, pos.lowerStart), taUp = tickArrayPda(pool, pos.upperStart);

  // 2) swap 1 000 token0 -> token1 (price goes down: current array first, then lower one)
  const in0 = 1_000n * D;
  const minOut1 = (in0 * 3n / 2n) * 90n / 100n; // 10% slippage guard vs. price 1.5
  const s1 = await swap(clmm, connection, payer, pool, mint0, mint1, in0, minOut1, [taUp, taLow]);
  sig("swap_v2_token0_to_token1", s1);
  const tx1 = await printLogs(connection, s1, /Program log: Instruction|consumed/);
  const ev1 = decodeSwapEvent(clmm, tx1);
  info("token0 delta (wallet)", tokenDelta(tx1, payer.publicKey, mint0));
  info("token1 delta (wallet)", tokenDelta(tx1, payer.publicKey, mint1));
  if (ev1) info("SwapEvent amount0 / amount1", `${ev1.amount0} / ${ev1.amount1} zero_for_one=${ev1.zeroForOne}`);
  ps = await clmm.account.poolState.fetch(pool);
  info("price after / tick", `${priceFromSqrtX64(BigInt(ps.sqrtPriceX64.toString()))} / ${ps.tickCurrent}`);

  // 3) swap 1 000 token1 -> token0 (price goes up)
  const in1 = 1_000n * D;
  const minOut0 = (in1 * 2n / 3n) * 90n / 100n;
  const s2 = await swap(clmm, connection, payer, pool, mint1, mint0, in1, minOut0, [taUp]);
  sig("swap_v2_token1_to_token0", s2);
  const tx2 = await printLogs(connection, s2, /Program log: Instruction|consumed/);
  const ev2 = decodeSwapEvent(clmm, tx2);
  info("token1 delta (wallet)", tokenDelta(tx2, payer.publicKey, mint1));
  info("token0 delta (wallet)", tokenDelta(tx2, payer.publicKey, mint0));
  if (ev2) info("SwapEvent amount0 / amount1", `${ev2.amount0} / ${ev2.amount1} zero_for_one=${ev2.zeroForOne}`);
  ps = await clmm.account.poolState.fetch(pool);
  info("price after / tick", `${priceFromSqrtX64(BigInt(ps.sqrtPriceX64.toString()))} / ${ps.tickCurrent}`);

  saveState({ walletPositionNft: pos.nft.toBase58(), walletPositionSig: pos.sig, swap01Sig: s1, swap10Sig: s2 });
});
