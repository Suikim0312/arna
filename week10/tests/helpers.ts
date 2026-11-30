import * as anchor from "@anchor-lang/core";
import { Program, AnchorProvider, Wallet, BN } from "@anchor-lang/core";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, createMint, getAssociatedTokenAddressSync,
  getOrCreateAssociatedTokenAccount, mintTo,
} from "@solana/spl-token";
import fs from "fs";
import os from "os";
import path from "path";
import idl from "../target/idl/liquidity_vault.json";
import type { LiquidityVault } from "../target/types/liquidity_vault";

export const RPC_URL = process.env.RPC_URL ?? process.env.ANCHOR_PROVIDER_URL ?? "http://127.0.0.1:8999";
export const WALLET =
  process.env.WALLET ?? process.env.ANCHOR_WALLET ?? path.join(os.homedir(), "solana-builders-3/keys/main.json");

export const loadKeypair = (p: string) =>
  Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));

export function setup() {
  const connection = new Connection(RPC_URL, "confirmed");
  const payer = loadKeypair(WALLET);
  const provider = new AnchorProvider(connection, new Wallet(payer), { commitment: "confirmed" });
  anchor.setProvider(provider);
  const program = new Program<LiquidityVault>(idl as LiquidityVault, provider);
  return { connection, payer, provider, program };
}

export const sig = (label: string, s: string) => console.log(`      SIG ${label.padEnd(30)} ${s}`);
export const info = (label: string, v: unknown) => console.log(`      ${label.padEnd(34)} ${v}`);

export function vaultPdas(programId: PublicKey, mint: PublicKey) {
  const [vault] = PublicKey.findProgramAddressSync([Buffer.from("vault"), mint.toBuffer()], programId);
  const [shareMint] = PublicKey.findProgramAddressSync([Buffer.from("shares"), vault.toBuffer()], programId);
  const vaultAta = getAssociatedTokenAddressSync(mint, vault, true);
  return { vault, shareMint, vaultAta };
}

export async function fundedUser(connection: Connection, payer: Keypair, mint: PublicKey, amount: bigint) {
  const user = Keypair.generate();
  const s = await connection.requestAirdrop(user.publicKey, 2 * LAMPORTS_PER_SOL);
  await connection.confirmTransaction(s, "confirmed");
  const ata = await getOrCreateAssociatedTokenAccount(connection, payer, mint, user.publicKey);
  if (amount > 0n) await mintTo(connection, payer, mint, ata.address, payer, amount);
  return { user, ata: ata.address };
}

export async function newMint(connection: Connection, payer: Keypair, decimals = 6) {
  return createMint(connection, payer, payer.publicKey, null, decimals);
}

export async function initVault(program: Program<LiquidityVault>, payer: Keypair, mint: PublicKey) {
  const p = vaultPdas(program.programId, mint);
  const s = await program.methods
    .initializeVault()
    .accountsPartial({
      authority: payer.publicKey, mint, vault: p.vault, shareMint: p.shareMint, vaultTokenAccount: p.vaultAta,
      tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .rpc();
  return { ...p, sig: s };
}

export async function expectError(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e: any) {
    const msg = String(e?.error?.errorCode?.code ?? e?.message ?? e) + " " + (e?.logs ?? []).join("\n");
    if (msg.includes(code)) return msg;
    throw new Error(`expected error ${code}, got: ${msg.slice(0, 400)}`);
  }
  throw new Error(`expected error ${code}, but tx succeeded`);
}

export async function deposit(
  program: Program<LiquidityVault>, user: Keypair, mint: PublicKey,
  v: { vault: PublicKey; shareMint: PublicKey; vaultAta: PublicKey }, userAta: PublicKey, amount: bigint,
) {
  return program.methods
    .deposit(new BN(amount.toString()))
    .accountsPartial({
      user: user.publicKey, mint, vault: v.vault, shareMint: v.shareMint, vaultTokenAccount: v.vaultAta,
      userTokenAccount: userAta,
      userShareAccount: getAssociatedTokenAddressSync(v.shareMint, user.publicKey),
      tokenProgram: TOKEN_PROGRAM_ID, associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
    })
    .signers([user])
    .rpc();
}

export async function withdraw(
  program: Program<LiquidityVault>, user: Keypair, mint: PublicKey,
  v: { vault: PublicKey; shareMint: PublicKey; vaultAta: PublicKey }, userAta: PublicKey, shares: bigint,
  userShareAccount = getAssociatedTokenAddressSync(v.shareMint, user.publicKey),
) {
  return program.methods
    .withdraw(new BN(shares.toString()))
    .accountsPartial({
      user: user.publicKey, mint, vault: v.vault, shareMint: v.shareMint, vaultTokenAccount: v.vaultAta,
      userTokenAccount: userAta, userShareAccount, tokenProgram: TOKEN_PROGRAM_ID,
    })
    .signers([user])
    .rpc();
}
