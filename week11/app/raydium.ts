// Raydium CLMM helpers built from the on-chain IDL (raydium/clmm_idl.json, fetched from devnet).
import { AnchorProvider, Program, BN, Idl } from "@anchor-lang/core";
import { PublicKey } from "@solana/web3.js";
import clmmIdl from "../raydium/clmm_idl.json";

export const CLMM_PROGRAM_ID = new PublicKey("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"); // Raydium docs, devnet
// AmmConfig index 0 on devnet: tick_spacing 60, trade fee 2500 (0.25%) — cloned into localnet
export const AMM_CONFIG = new PublicKey(process.env.AMM_CONFIG ?? "CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu");
export const TICK_ARRAY_SIZE = 60;
const Q64 = 1n << 64n;

export const clmmProgram = (provider: AnchorProvider) => new Program(clmmIdl as Idl, provider);

const i32be = (n: number) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const pda = (seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, CLMM_PROGRAM_ID)[0];

export const poolPda = (mint0: PublicKey, mint1: PublicKey, cfg = AMM_CONFIG) =>
  pda([Buffer.from("pool"), cfg.toBuffer(), mint0.toBuffer(), mint1.toBuffer()]);
export const poolVaultPda = (pool: PublicKey, mint: PublicKey) =>
  pda([Buffer.from("pool_vault"), pool.toBuffer(), mint.toBuffer()]);
export const observationPda = (pool: PublicKey) => pda([Buffer.from("observation"), pool.toBuffer()]);
export const bitmapExtPda = (pool: PublicKey) =>
  pda([Buffer.from("pool_tick_array_bitmap_extension"), pool.toBuffer()]);
export const tickArrayPda = (pool: PublicKey, start: number) =>
  pda([Buffer.from("tick_array"), pool.toBuffer(), i32be(start)]);
export const protocolPositionPda = (pool: PublicKey, lower: number, upper: number) =>
  pda([Buffer.from("position"), pool.toBuffer(), i32be(lower), i32be(upper)]);
export const personalPositionPda = (nftMint: PublicKey) => pda([Buffer.from("position"), nftMint.toBuffer()]);

export const tickArrayStart = (tick: number, spacing: number) => {
  const span = spacing * TICK_ARRAY_SIZE;
  return Math.floor(tick / span) * span;
};

/** mints must be ordered: mint0 < mint1 by raw bytes */
export const sortMints = (a: PublicKey, b: PublicKey): [PublicKey, PublicKey] =>
  Buffer.compare(a.toBuffer(), b.toBuffer()) < 0 ? [a, b] : [b, a];

function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = n, y = (x + 1n) / 2n;
  while (y < x) { x = y; y = (x + n / x) / 2n; }
  return x;
}
/** sqrt_price_x64 = sqrt(price) * 2^64, price = token1 per token0 given as num/den (same decimals) */
export const sqrtPriceX64FromFraction = (num: bigint, den: bigint) => isqrt((num << 128n) / den);
export const priceFromSqrtX64 = (sp: bigint) => Number((sp * sp * 1_000_000n) >> 128n) / 1_000_000;

// --- liquidity math (same formulas as Raydium/Uniswap v3), all in bigint ---
export const sqrtPriceAtTick = (tick: number): bigint => {
  // float is fine for choosing amounts; Raydium recomputes exact values on-chain
  const v = Math.sqrt(Math.pow(1.0001, tick));
  return BigInt(Math.floor(v * 2 ** 32)) * (1n << 32n);
};
/** liquidity from amount0 for a range fully above current price (only token0 needed) */
export const liquidityFromAmount0 = (sa: bigint, sb: bigint, amount0: bigint) =>
  (amount0 * ((sa * sb) / Q64)) / (sb - sa);
/** liquidity from amount1 for a range fully below current price (only token1 needed) */
export const liquidityFromAmount1 = (sa: bigint, sb: bigint, amount1: bigint) => (amount1 * Q64) / (sb - sa);
/** amounts needed for liquidity L at current price sp within [sa, sb] */
export function amountsForLiquidity(sp: bigint, sa: bigint, sb: bigint, L: bigint) {
  if (sp <= sa) return { amount0: (L * Q64 * (sb - sa)) / sa / sb, amount1: 0n };
  if (sp >= sb) return { amount0: 0n, amount1: (L * (sb - sa)) / Q64 };
  return { amount0: (L * Q64 * (sb - sp)) / sp / sb, amount1: (L * (sp - sa)) / Q64 };
}
export const toBN = (x: bigint) => new BN(x.toString());
