import { expect } from "chai";
import { PublicKey } from "@solana/web3.js";
import { getAccount, getAssociatedTokenAddressSync, getMint } from "@solana/spl-token";
import { setup, newMint, initVault, fundedUser, sig, info, expectError, deposit, withdraw } from "./helpers";

describe("week 10: withdraw via CPI with PDA signer (localnet)", () => {
  const { connection, payer, program } = setup();
  const D = 10n ** 6n;
  let mint: PublicKey;
  let v: Awaited<ReturnType<typeof initVault>>;
  let a: Awaited<ReturnType<typeof fundedUser>>;
  let b: Awaited<ReturnType<typeof fundedUser>>;
  const bal = async (ata: PublicKey) => (await getAccount(connection, ata)).amount;
  const shareAta = (owner: PublicKey) => getAssociatedTokenAddressSync(v.shareMint, owner);

  before(async () => {
    mint = await newMint(connection, payer, 6);
    v = await initVault(program, payer, mint);
    sig("initialize_vault", v.sig);
    info("underlying mint", mint.toBase58());
    info("vault PDA", v.vault.toBase58());
    a = await fundedUser(connection, payer, mint, 1_000n * D);
    b = await fundedUser(connection, payer, mint, 400n * D);
    sig("deposit_A_1000", await deposit(program, a.user, mint, v, a.ata, 1_000n * D));
    sig("deposit_B_400", await deposit(program, b.user, mint, v, b.ata, 400n * D));
  });

  it("partial withdraw: A burns 300 shares and gets 300 tokens back", async () => {
    const s = await withdraw(program, a.user, mint, v, a.ata, 300n * D);
    sig("withdraw_A_partial_300", s);
    expect(await bal(a.ata)).to.eq(300n * D);
    expect(await bal(shareAta(a.user.publicKey))).to.eq(700n * D);
    expect(await bal(v.vaultAta)).to.eq(1_100n * D);
    const vault = await program.account.vault.fetch(v.vault);
    expect(vault.totalDeposited.toString()).to.eq((1_100n * D).toString());
    info("A tokens / shares", `${await bal(a.ata)} / ${await bal(shareAta(a.user.publicKey))}`);
    info("vault ATA balance", await bal(v.vaultAta));
  });

  it("full withdraw: B burns all 400 shares", async () => {
    const s = await withdraw(program, b.user, mint, v, b.ata, 400n * D);
    sig("withdraw_B_full_400", s);
    expect(await bal(b.ata)).to.eq(400n * D);
    expect(await bal(shareAta(b.user.publicKey))).to.eq(0n);
    expect((await getMint(connection, v.shareMint)).supply).to.eq(700n * D);
    info("B tokens / shares", `${await bal(b.ata)} / 0`);
    info("share supply", (await getMint(connection, v.shareMint)).supply);
  });

  it("foreign user cannot burn someone else's shares", async () => {
    // B signs, but passes A's share account
    await expectError(
      withdraw(program, b.user, mint, v, b.ata, 100n * D, shareAta(a.user.publicKey)),
      "ConstraintTokenOwner",
    );
    info("B withdraws with A's shares", "rejected: ConstraintTokenOwner");
  });

  it("cannot withdraw more shares than owned", async () => {
    await expectError(withdraw(program, a.user, mint, v, a.ata, 701n * D), "InsufficientShares");
    info("A withdraws 701 (has 700)", "rejected: InsufficientShares");
  });

  it("zero withdraw is rejected", async () => {
    await expectError(withdraw(program, a.user, mint, v, a.ata, 0n), "ZeroAmount");
    info("withdraw 0", "rejected: ZeroAmount");
  });

  it("A withdraws the rest -> vault empty", async () => {
    const s = await withdraw(program, a.user, mint, v, a.ata, 700n * D);
    sig("withdraw_A_rest_700", s);
    expect(await bal(a.ata)).to.eq(1_000n * D);
    expect(await bal(v.vaultAta)).to.eq(0n);
    const vault = await program.account.vault.fetch(v.vault);
    expect(vault.totalDeposited.toNumber()).to.eq(0);
    info("vault ATA / total_deposited", `${await bal(v.vaultAta)} / ${vault.totalDeposited}`);
  });
});
