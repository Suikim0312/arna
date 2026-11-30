// Week 13: open a Raydium CLMM position FROM VAULT FUNDS via CPI (liquidity_vault::open_position).
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAccount, getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { ctx, header, info, sig, loadState, saveState, pk, printLogs, run } from "./common";
import { clmmProgram, sqrtPriceAtTick, liquidityFromAmount0, personalPositionPda } from "./raydium";
import { vaultAddrs, initVault, deposit, openVaultPosition } from "./vault";

run(async () => {
  const { connection, payer, provider, vaultProgram: p } = ctx();
  const clmm: any = clmmProgram(provider);
  const st = loadState();
  const pool = pk(st, "pool"), mint0 = pk(st, "mint0"), mint1 = pk(st, "mint1");
  const D = 10n ** 6n;
  header("week 13: CLMM position from vault funds (CPI)");
  const a = vaultAddrs(p.programId, mint0);
  info("program", p.programId.toBase58());
  info("vault (underlying = pool token0)", a.vault.toBase58());
  info("position_owner PDA", a.positionOwner.toBase58());

  if (!(await connection.getAccountInfo(a.vault))) sig("initialize_vault(mint0)", await initVault(p, payer.publicKey, mint0));
  sig("deposit_10000_token0", await deposit(p, payer, mint0, 10_000n * D));
  const bal = async () => (await getAccount(connection, a.vaultAta)).amount;
  info("vault ATA token0 before", await bal());

  let ps: any = await clmm.account.poolState.fetch(pool);
  const spacing = ps.tickSpacing, tick = ps.tickCurrent;
  const tickLower = 4200, tickUpper = 6000; // fully above current tick -> token0 only
  info("pool tick_current / spacing", `${tick} / ${spacing}`);
  info("range", `[${tickLower}, ${tickUpper}] (above price -> only token0)`);
  const amount0 = 4_000n * D;
  const L = liquidityFromAmount0(sqrtPriceAtTick(tickLower), sqrtPriceAtTick(tickUpper), amount0);
  const amount0Max = (amount0 * 101n) / 100n;
  info("liquidity (client calc)", L);
  info("amount0_max", amount0Max);

  // security check: a stranger cannot move vault funds into a position
  const stranger = Keypair.generate();
  await connection.confirmTransaction(await connection.requestAirdrop(stranger.publicKey, LAMPORTS_PER_SOL), "confirmed");
  try {
    await openVaultPosition(p, stranger, mint0, mint1, pool, spacing, tickLower, tickUpper, L, amount0Max);
    throw new Error("stranger open_position unexpectedly succeeded");
  } catch (e: any) {
    const code = e?.error?.errorCode?.code ?? String(e?.message).slice(0, 120);
    info("open_position by stranger", `rejected: ${code}`);
    if (code !== "Unauthorized") throw e;
  }

  const r = await openVaultPosition(p, payer, mint0, mint1, pool, spacing, tickLower, tickUpper, L, amount0Max);
  sig("open_position_vault_cpi", r.sig);
  await printLogs(connection, r.sig, /Program log: (Instruction: (OpenPosition|TransferChecked|OpenPositionWithToken22Nft)|open_position)|Program (EsjwB|DRay)\w* (invoke|consumed|success)/);

  const vp: any = await p.account.vaultPosition.fetch(r.vaultPosition);
  const pp: any = await clmm.account.personalPositionState.fetch(personalPositionPda(r.nft));
  ps = await clmm.account.poolState.fetch(pool);
  info("vault ATA token0 after", await bal());
  info("VaultPosition PDA", r.vaultPosition.toBase58());
  info("position NFT (Token-2022)", r.nft.toBase58());
  const nftAta = getAssociatedTokenAddressSync(r.nft, a.positionOwner, true, TOKEN_2022_PROGRAM_ID);
  info("NFT balance of position_owner", (await getAccount(connection, nftAta, "confirmed", TOKEN_2022_PROGRAM_ID)).amount);
  info("vault_position.amount0_deployed", vp.amount0Deployed.toString());
  info("vault_position.liquidity", vp.liquidity.toString());
  info("raydium personal_position", `ticks [${pp.tickLowerIndex}, ${pp.tickUpperIndex}] liquidity ${pp.liquidity}`);
  info("pool liquidity (active range only)", ps.liquidity.toString());
  const vault: any = await p.account.vault.fetch(a.vault);
  info("vault.total_deposited (accounting)", vault.totalDeposited.toString());

  saveState({
    vaultMint: mint0.toBase58(), vault: a.vault.toBase58(), positionOwner: a.positionOwner.toBase58(),
    vaultPositionNft: r.nft.toBase58(), vaultPosition: r.vaultPosition.toBase58(), vaultPositionSig: r.sig,
  });
});
