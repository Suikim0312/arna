import { expect } from "chai";
import { getAccount, getMint } from "@solana/spl-token";
import { setup, newMint, initVault, sig, info, RPC_URL } from "./helpers";

describe("week 8: initialize_vault (localnet)", () => {
  const { connection, payer, program } = setup();

  it("creates Vault PDA, share mint (authority = PDA) and vault ATA", async () => {
    info("RPC", RPC_URL);
    info("program", program.programId.toBase58());
    const mint = await newMint(connection, payer, 6);
    info("underlying mint", mint.toBase58());

    const v = await initVault(program, payer, mint);
    sig("initialize_vault", v.sig);
    info("vault PDA", v.vault.toBase58());
    info("share mint PDA", v.shareMint.toBase58());
    info("vault ATA", v.vaultAta.toBase58());

    const vault = await program.account.vault.fetch(v.vault);
    expect(vault.authority.toBase58()).to.eq(payer.publicKey.toBase58());
    expect(vault.mint.toBase58()).to.eq(mint.toBase58());
    expect(vault.shareMint.toBase58()).to.eq(v.shareMint.toBase58());
    expect(vault.totalDeposited.toNumber()).to.eq(0);
    info("vault.bump / share_bump", `${vault.bump} / ${vault.shareBump}`);

    const shareMint = await getMint(connection, v.shareMint);
    expect(shareMint.mintAuthority!.toBase58()).to.eq(v.vault.toBase58());
    expect(shareMint.decimals).to.eq(6);
    expect(shareMint.supply).to.eq(0n);
    info("share mint authority", shareMint.mintAuthority!.toBase58());

    const ata = await getAccount(connection, v.vaultAta);
    expect(ata.owner.toBase58()).to.eq(v.vault.toBase58());
    info("vault ATA owner", ata.owner.toBase58());
  });

  it("rejects second initialize for the same mint", async () => {
    const mint = await newMint(connection, payer, 6);
    await initVault(program, payer, mint);
    let failed = false;
    try { await initVault(program, payer, mint); } catch { failed = true; }
    expect(failed).to.eq(true);
    info("re-init same mint", "rejected (account already in use)");
  });
});
