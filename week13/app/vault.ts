// liquidity_vault client helpers (PDAs, deposit/withdraw, CLMM position via CPI)
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY, ComputeBudgetProgram } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { BN, Program } from "@anchor-lang/core";
import type { LiquidityVault } from "../target/types/liquidity_vault";
import {
  CLMM_PROGRAM_ID, poolVaultPda, tickArrayPda, tickArrayStart, protocolPositionPda, personalPositionPda, toBN,
} from "./raydium";

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function vaultAddrs(programId: PublicKey, mint: PublicKey) {
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), mint.toBuffer()], programId);
  const [shareMint] = PublicKey.findProgramAddressSync([Buffer.from("shares"), vault.toBuffer()], programId);
  const [positionOwner] = PublicKey.findProgramAddressSync([Buffer.from("position_owner"), vault.toBuffer()], programId);
  return { vault, shareMint, positionOwner, vaultAta: getAssociatedTokenAddressSync(mint, vault, true) };
}
export const vaultPositionPda = (programId: PublicKey, vault: PublicKey, nftMint: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from("vault_position"), vault.toBuffer(), nftMint.toBuffer()], programId)[0];

export async function initVault(p: Program<LiquidityVault>, authority: PublicKey, mint: PublicKey) {
  const a = vaultAddrs(p.programId, mint);
  return p.methods.initializeVault().accountsPartial({
    authority, mint, vault: a.vault, shareMint: a.shareMint, vaultTokenAccount: a.vaultAta,
    tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
  }).rpc();
}

export async function deposit(p: Program<LiquidityVault>, user: Keypair, mint: PublicKey, amount: bigint) {
  const a = vaultAddrs(p.programId, mint);
  return p.methods.deposit(new BN(amount.toString())).accountsPartial({
    user: user.publicKey, mint, vault: a.vault, shareMint: a.shareMint, vaultTokenAccount: a.vaultAta,
    userTokenAccount: getAssociatedTokenAddressSync(mint, user.publicKey),
    userShareAccount: getAssociatedTokenAddressSync(a.shareMint, user.publicKey),
    tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
  }).signers([user]).rpc();
}

export async function withdraw(p: Program<LiquidityVault>, user: Keypair, mint: PublicKey, shares: bigint) {
  const a = vaultAddrs(p.programId, mint);
  return p.methods.withdraw(new BN(shares.toString())).accountsPartial({
    user: user.publicKey, mint, vault: a.vault, shareMint: a.shareMint, vaultTokenAccount: a.vaultAta,
    userTokenAccount: getAssociatedTokenAddressSync(mint, user.publicKey),
    userShareAccount: getAssociatedTokenAddressSync(a.shareMint, user.publicKey),
    tokenProgram: TOKEN_PROGRAM_ID,
  }).signers([user]).rpc();
}

export async function openVaultPosition(
  p: Program<LiquidityVault>, authority: Keypair, mint0: PublicKey, mint1: PublicKey, pool: PublicKey,
  spacing: number, tickLower: number, tickUpper: number, liquidity: bigint, amount0Max: bigint,
  rentLamports = 50_000_000n,
) {
  const a = vaultAddrs(p.programId, mint0);
  const nft = Keypair.generate();
  const lowerStart = tickArrayStart(tickLower, spacing), upperStart = tickArrayStart(tickUpper, spacing);
  const sig = await p.methods
    .openPosition(tickLower, tickUpper, lowerStart, upperStart, toBN(liquidity), toBN(amount0Max), toBN(0n), toBN(rentLamports))
    .accountsPartial({
      authority: authority.publicKey, vault: a.vault, mint: mint0, mint1, vaultTokenAccount: a.vaultAta,
      positionOwner: a.positionOwner,
      ownerTokenAccount0: getAssociatedTokenAddressSync(mint0, a.positionOwner, true),
      ownerTokenAccount1: getAssociatedTokenAddressSync(mint1, a.positionOwner, true),
      vaultPosition: vaultPositionPda(p.programId, a.vault, nft.publicKey),
      clmmProgram: CLMM_PROGRAM_ID, positionNftMint: nft.publicKey,
      positionNftAccount: getAssociatedTokenAddressSync(nft.publicKey, a.positionOwner, true, TOKEN_2022_PROGRAM_ID),
      poolState: pool, protocolPosition: protocolPositionPda(pool, tickLower, tickUpper),
      tickArrayLower: tickArrayPda(pool, lowerStart), tickArrayUpper: tickArrayPda(pool, upperStart),
      personalPosition: personalPositionPda(nft.publicKey),
      tokenVault0: poolVaultPda(pool, mint0), tokenVault1: poolVaultPda(pool, mint1),
      rent: SYSVAR_RENT_PUBKEY, systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID, tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    })
    .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 })])
    .signers([authority, nft])
    .rpc();
  return { sig, nft: nft.publicKey, vaultPosition: vaultPositionPda(p.programId, a.vault, nft.publicKey) };
}

export async function decreaseVaultPosition(
  p: Program<LiquidityVault>, authority: Keypair, mint0: PublicKey, mint1: PublicKey, pool: PublicKey,
  spacing: number, nftMint: PublicKey, liquidity: bigint, min0 = 0n, min1 = 0n,
) {
  const a = vaultAddrs(p.programId, mint0);
  const vp = vaultPositionPda(p.programId, a.vault, nftMint);
  const pos: any = await p.account.vaultPosition.fetch(vp);
  const lowerStart = tickArrayStart(pos.tickLower, spacing), upperStart = tickArrayStart(pos.tickUpper, spacing);
  return p.methods
    .decreasePosition(toBN(liquidity), toBN(min0), toBN(min1))
    .accountsPartial({
      authority: authority.publicKey, vault: a.vault, mint: mint0, mint1, vaultTokenAccount: a.vaultAta,
      vaultTokenAccount1: getAssociatedTokenAddressSync(mint1, a.vault, true),
      positionOwner: a.positionOwner,
      ownerTokenAccount0: getAssociatedTokenAddressSync(mint0, a.positionOwner, true),
      ownerTokenAccount1: getAssociatedTokenAddressSync(mint1, a.positionOwner, true),
      vaultPosition: vp, clmmProgram: CLMM_PROGRAM_ID,
      positionNftAccount: getAssociatedTokenAddressSync(nftMint, a.positionOwner, true, TOKEN_2022_PROGRAM_ID),
      personalPosition: personalPositionPda(nftMint), poolState: pool,
      protocolPosition: protocolPositionPda(pool, pos.tickLower, pos.tickUpper),
      tokenVault0: poolVaultPda(pool, mint0), tokenVault1: poolVaultPda(pool, mint1),
      tickArrayLower: tickArrayPda(pool, lowerStart), tickArrayUpper: tickArrayPda(pool, upperStart),
      tokenProgram: TOKEN_PROGRAM_ID, tokenProgram2022: TOKEN_2022_PROGRAM_ID, memoProgram: MEMO,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })
    .preInstructions([ComputeBudgetProgram.setComputeUnitLimit({ units: 800_000 })])
    .signers([authority])
    .rpc();
}
