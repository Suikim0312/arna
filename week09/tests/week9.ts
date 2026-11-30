import { expect } from "chai";
import { BN } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import { getAccount, getAssociatedTokenAddressSync, getMint, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { setup, newMint, initVault, fundedUser, sig, info, expectError } from "./helpers";
import type { Program } from "@anchor-lang/core";
import type { LiquidityVault } from "../target/types/liquidity_vault";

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

describe("week 9: deposit (localnet)", () => {
  const { connection, payer, program } = setup();
  const D = 10n ** 6n;
  let mint: PublicKey;
  let v: Awaited<ReturnType<typeof initVault>>;

  before(async () => {
    mint = await newMint(connection, payer, 6);
    v = await initVault(program, payer, mint);
    info("underlying mint", mint.toBase58());
    info("vault PDA", v.vault.toBase58());
    sig("initialize_vault", v.sig);
  });

  it("first deposit mints shares 1:1", async () => {
    const a = await fundedUser(connection, payer, mint, 1_000n * D);
    const s = await deposit(program, a.user, mint, v, a.ata, 1_000n * D);
    sig("deposit_A_1000", s);
    const shares = await getAccount(connection, getAssociatedTokenAddressSync(v.shareMint, a.user.publicKey));
    expect(shares.amount).to.eq(1_000n * D);
    expect((await getAccount(connection, v.vaultAta)).amount).to.eq(1_000n * D);
    info("user A shares", shares.amount);
  });

  it("second deposit uses amount * total_shares / total_deposited", async () => {
    // ratio here is still 1:1 (no yield yet); non-1:1 ratios and rounding are covered by Rust unit tests (calc_shares)
    const b = await fundedUser(connection, payer, mint, 500n * D);
    const s = await deposit(program, b.user, mint, v, b.ata, 500n * D);
    sig("deposit_B_500", s);
    const shares = await getAccount(connection, getAssociatedTokenAddressSync(v.shareMint, b.user.publicKey));
    // total_shares=1000, total_deposited=1000 -> 500*1000/1000 = 500
    expect(shares.amount).to.eq(500n * D);
    const vault = await program.account.vault.fetch(v.vault);
    expect(vault.totalDeposited.toString()).to.eq((1_500n * D).toString());
    expect((await getMint(connection, v.shareMint)).supply).to.eq(1_500n * D);
    info("user B shares", shares.amount);
    info("vault.total_deposited", vault.totalDeposited.toString());
  });

  it("rejects zero amount with ZeroAmount", async () => {
    const c = await fundedUser(connection, payer, mint, 10n * D);
    const msg = await expectError(deposit(program, c.user, mint, v, c.ata, 0n), "ZeroAmount");
    info("deposit 0", "rejected: ZeroAmount");
    expect(msg).to.contain("ZeroAmount");
  });

  it("rejects deposit larger than balance (token program error)", async () => {
    const c = await fundedUser(connection, payer, mint, 1n * D);
    await expectError(deposit(program, c.user, mint, v, c.ata, 2n * D), "insufficient funds");
    info("deposit > balance", "rejected: insufficient funds");
  });

  it("rejects deposit from someone else's token account", async () => {
    const owner = await fundedUser(connection, payer, mint, 10n * D);
    const thief = await fundedUser(connection, payer, mint, 0n);
    await expectError(deposit(program, thief.user, mint, v, owner.ata, 1n * D), "ConstraintTokenOwner");
    info("deposit from foreign ATA", "rejected: ConstraintTokenOwner");
  });
});
