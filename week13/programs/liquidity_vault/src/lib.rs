use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Burn, Mint, MintTo, Token, TokenAccount, TransferChecked},
};
use anchor_lang::solana_program::program::invoke_signed;

declare_id!("EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs");

pub const VAULT_SEED: &[u8] = b"vault";
pub const SHARES_SEED: &[u8] = b"shares";

#[program]
pub mod liquidity_vault {
    use super::*;

    /// Week 8: create Vault PDA (seeds = ["vault", mint]), share mint (authority = vault PDA)
    /// and the vault token account (ATA owned by the vault PDA).
    pub fn initialize_vault(ctx: Context<InitializeVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;
        vault.authority = ctx.accounts.authority.key();
        vault.mint = ctx.accounts.mint.key();
        vault.share_mint = ctx.accounts.share_mint.key();
        vault.total_deposited = 0;
        vault.bump = ctx.bumps.vault;
        vault.share_bump = ctx.bumps.share_mint;
        msg!(
            "vault initialized: mint={} share_mint={} vault_ata={}",
            vault.mint,
            vault.share_mint,
            ctx.accounts.vault_token_account.key()
        );
        Ok(())
    }

    /// Week 9: user deposits `amount` of the underlying token into the vault ATA (owned by the PDA)
    /// and receives share tokens: first deposit 1:1, then amount * total_shares / total_deposited.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        let total_shares = ctx.accounts.share_mint.supply;
        let total_deposited = ctx.accounts.vault.total_deposited;
        let shares = calc_shares(amount, total_shares, total_deposited)?;
        require!(shares > 0, VaultError::ZeroShares);

        // 1) user -> vault ATA (user signs)
        token::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.user_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault_token_account.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;

        // 2) mint shares to user (vault PDA signs)
        let mint_key = ctx.accounts.mint.key();
        let seeds: &[&[u8]] = &[VAULT_SEED, mint_key.as_ref(), &[ctx.accounts.vault.bump]];
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_share_account.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[seeds],
            ),
            shares,
        )?;

        let vault = &mut ctx.accounts.vault;
        vault.total_deposited = vault
            .total_deposited
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;
        msg!(
            "deposit: amount={} shares_minted={} total_deposited={} total_shares={}",
            amount,
            shares,
            vault.total_deposited,
            total_shares.checked_add(shares).ok_or(VaultError::MathOverflow)?
        );
        Ok(())
    }

    /// Week 10: burn `shares` (user signs) and send amount = shares * total_deposited / total_shares
    /// from the vault ATA back to the user via invoke_signed with the vault PDA seeds.
    pub fn withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
        require!(shares > 0, VaultError::ZeroAmount);
        let total_shares = ctx.accounts.share_mint.supply;
        let total_deposited = ctx.accounts.vault.total_deposited;
        require!(shares <= ctx.accounts.user_share_account.amount, VaultError::InsufficientShares);
        let amount = calc_withdraw_amount(shares, total_shares, total_deposited)?;
        require!(amount > 0, VaultError::ZeroAmount);
        require!(
            amount <= ctx.accounts.vault_token_account.amount,
            VaultError::InsufficientLiquidity
        );

        // 1) burn user's shares (user is the authority of his share account)
        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Burn {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    from: ctx.accounts.user_share_account.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            shares,
        )?;

        // 2) vault ATA -> user, signed by the vault PDA (explicit invoke_signed)
        let mint_key = ctx.accounts.mint.key();
        let bump = [ctx.accounts.vault.bump];
        let seeds: &[&[u8]] = &[VAULT_SEED, mint_key.as_ref(), &bump];
        let ix = token::spl_token::instruction::transfer_checked(
            &ctx.accounts.token_program.key(),
            &ctx.accounts.vault_token_account.key(),
            &mint_key,
            &ctx.accounts.user_token_account.key(),
            &ctx.accounts.vault.key(),
            &[],
            amount,
            ctx.accounts.mint.decimals,
        )?;
        invoke_signed(
            &ix,
            &[
                ctx.accounts.vault_token_account.to_account_info(),
                ctx.accounts.mint.to_account_info(),
                ctx.accounts.user_token_account.to_account_info(),
                ctx.accounts.vault.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
            ],
            &[seeds],
        )?;

        let vault = &mut ctx.accounts.vault;
        vault.total_deposited = vault
            .total_deposited
            .checked_sub(amount)
            .ok_or(VaultError::MathOverflow)?;
        msg!(
            "withdraw: shares_burned={} amount={} total_deposited={} total_shares={}",
            shares,
            amount,
            vault.total_deposited,
            total_shares - shares
        );
        Ok(())
    }

    /// Week 13: open a Raydium CLMM position from vault funds (vault authority only).
    /// vault ATA --(vault PDA signs)--> position_owner ATA --(position_owner PDA signs, CPI)--> Raydium pool.
    /// Unused token0 is returned to the vault ATA after the CPI.
    #[allow(clippy::too_many_arguments)]
    pub fn open_position(
        ctx: Context<OpenPosition>,
        tick_lower: i32,
        tick_upper: i32,
        tick_array_lower_start: i32,
        tick_array_upper_start: i32,
        liquidity: u128,
        amount_0_max: u64,
        amount_1_max: u64,
        rent_lamports: u64,
    ) -> Result<()> {
        require!(liquidity > 0 && amount_0_max > 0, VaultError::ZeroAmount);
        require!(
            amount_0_max <= ctx.accounts.vault_token_account.amount,
            VaultError::InsufficientLiquidity
        );
        check_pool(&ctx.accounts.pool_state, &ctx.accounts.mint.key(), &ctx.accounts.mint1.key())?;

        let mint_key = ctx.accounts.mint.key();
        let vault_key = ctx.accounts.vault.key();
        let vault_bump = [ctx.accounts.vault.bump];
        let vault_seeds: &[&[u8]] = &[VAULT_SEED, mint_key.as_ref(), &vault_bump];
        let owner_bump = [ctx.bumps.position_owner];
        let owner_seeds: &[&[u8]] = &[POSITION_OWNER_SEED, vault_key.as_ref(), &owner_bump];

        // 1) vault ATA -> position_owner ATA (vault PDA signs)
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.owner_token_account_0.to_account_info(),
                    authority: ctx.accounts.vault.to_account_info(),
                },
                &[vault_seeds],
            ),
            amount_0_max,
            ctx.accounts.mint.decimals,
        )?;

        // 2) authority funds position_owner with SOL for Raydium rent (NFT mint, position, tick arrays)
        if rent_lamports > 0 {
            anchor_lang::system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.key(),
                    anchor_lang::system_program::Transfer {
                        from: ctx.accounts.authority.to_account_info(),
                        to: ctx.accounts.position_owner.to_account_info(),
                    },
                ),
                rent_lamports,
            )?;
        }

        // 3) CPI: Raydium open_position_with_token22_nft, payer/owner = position_owner PDA
        let a = &ctx.accounts;
        let mut data = raydium::IX_OPEN_POSITION_T22.to_vec();
        data.extend_from_slice(&tick_lower.to_le_bytes());
        data.extend_from_slice(&tick_upper.to_le_bytes());
        data.extend_from_slice(&tick_array_lower_start.to_le_bytes());
        data.extend_from_slice(&tick_array_upper_start.to_le_bytes());
        data.extend_from_slice(&liquidity.to_le_bytes());
        data.extend_from_slice(&amount_0_max.to_le_bytes());
        data.extend_from_slice(&amount_1_max.to_le_bytes());
        data.push(0); // with_metadata = false
        data.push(0); // base_flag = None
        let infos = vec![
            a.position_owner.to_account_info(),
            a.position_owner.to_account_info(),
            a.position_nft_mint.to_account_info(),
            a.position_nft_account.to_account_info(),
            a.pool_state.to_account_info(),
            a.protocol_position.to_account_info(),
            a.tick_array_lower.to_account_info(),
            a.tick_array_upper.to_account_info(),
            a.personal_position.to_account_info(),
            a.owner_token_account_0.to_account_info(),
            a.owner_token_account_1.to_account_info(),
            a.token_vault_0.to_account_info(),
            a.token_vault_1.to_account_info(),
            a.rent.to_account_info(),
            a.system_program.to_account_info(),
            a.token_program.to_account_info(),
            a.associated_token_program.to_account_info(),
            a.token_program_2022.to_account_info(),
            a.mint.to_account_info(),
            a.mint1.to_account_info(),
        ];
        let flags: [(bool, bool); 20] = [
            (true, true), (false, false), (true, true), (true, false), (true, false), (false, false),
            (true, false), (true, false), (true, false), (true, false), (true, false), (true, false),
            (true, false), (false, false), (false, false), (false, false), (false, false), (false, false),
            (false, false), (false, false),
        ];
        let metas = infos.iter().zip(flags.iter()).map(|(ai, (w, s))| meta(ai, *w, *s)).collect();
        let ix = anchor_lang::solana_program::instruction::Instruction {
            program_id: raydium::CLMM_PROGRAM_ID,
            accounts: metas,
            data,
        };
        let mut cpi_infos = infos.clone();
        cpi_infos.push(a.clmm_program.to_account_info());
        invoke_signed(&ix, &cpi_infos, &[owner_seeds])?;

        // 4) return unused token0 to the vault
        ctx.accounts.owner_token_account_0.reload()?;
        let leftover = ctx.accounts.owner_token_account_0.amount;
        if leftover > 0 {
            token::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.key(),
                    TransferChecked {
                        from: ctx.accounts.owner_token_account_0.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.vault_token_account.to_account_info(),
                        authority: ctx.accounts.position_owner.to_account_info(),
                    },
                    &[owner_seeds],
                ),
                leftover,
                ctx.accounts.mint.decimals,
            )?;
        }
        let deployed = amount_0_max - leftover;

        let p = &mut ctx.accounts.vault_position;
        p.vault = vault_key;
        p.pool = ctx.accounts.pool_state.key();
        p.nft_mint = ctx.accounts.position_nft_mint.key();
        p.tick_lower = tick_lower;
        p.tick_upper = tick_upper;
        p.liquidity = liquidity;
        p.amount0_deployed = deployed;
        p.bump = ctx.bumps.vault_position;
        msg!(
            "open_position: nft={} ticks=[{}, {}] liquidity={} amount0_deployed={} returned={}",
            p.nft_mint, tick_lower, tick_upper, liquidity, deployed, leftover
        );
        Ok(())
    }

    /// Week 13/14: remove `liquidity` from the vault's CLMM position (CPI decrease_liquidity_v2,
    /// position_owner PDA signs) and move the received tokens back to the vault ATAs.
    pub fn decrease_position(
        ctx: Context<DecreasePosition>,
        liquidity: u128,
        amount_0_min: u64,
        amount_1_min: u64,
    ) -> Result<()> {
        require!(liquidity > 0, VaultError::ZeroAmount);
        require!(liquidity <= ctx.accounts.vault_position.liquidity, VaultError::InsufficientShares);
        check_pool(&ctx.accounts.pool_state, &ctx.accounts.mint.key(), &ctx.accounts.mint1.key())?;
        let vault_key = ctx.accounts.vault.key();
        let owner_bump = [ctx.bumps.position_owner];
        let owner_seeds: &[&[u8]] = &[POSITION_OWNER_SEED, vault_key.as_ref(), &owner_bump];
        let before0 = ctx.accounts.owner_token_account_0.amount;
        let before1 = ctx.accounts.owner_token_account_1.amount;

        let a = &ctx.accounts;
        let mut data = raydium::IX_DECREASE_LIQUIDITY_V2.to_vec();
        data.extend_from_slice(&liquidity.to_le_bytes());
        data.extend_from_slice(&amount_0_min.to_le_bytes());
        data.extend_from_slice(&amount_1_min.to_le_bytes());
        let infos = vec![
            a.position_owner.to_account_info(),
            a.position_nft_account.to_account_info(),
            a.personal_position.to_account_info(),
            a.pool_state.to_account_info(),
            a.protocol_position.to_account_info(),
            a.token_vault_0.to_account_info(),
            a.token_vault_1.to_account_info(),
            a.tick_array_lower.to_account_info(),
            a.tick_array_upper.to_account_info(),
            a.owner_token_account_0.to_account_info(),
            a.owner_token_account_1.to_account_info(),
            a.token_program.to_account_info(),
            a.token_program_2022.to_account_info(),
            a.memo_program.to_account_info(),
            a.mint.to_account_info(),
            a.mint1.to_account_info(),
        ];
        let flags: [(bool, bool); 16] = [
            (false, true), (false, false), (true, false), (true, false), (false, false), (true, false),
            (true, false), (true, false), (true, false), (true, false), (true, false), (false, false),
            (false, false), (false, false), (false, false), (false, false),
        ];
        let metas = infos.iter().zip(flags.iter()).map(|(ai, (w, s))| meta(ai, *w, *s)).collect();
        let ix = anchor_lang::solana_program::instruction::Instruction {
            program_id: raydium::CLMM_PROGRAM_ID,
            accounts: metas,
            data,
        };
        let mut cpi_infos = infos.clone();
        cpi_infos.push(a.clmm_program.to_account_info());
        invoke_signed(&ix, &cpi_infos, &[owner_seeds])?;

        ctx.accounts.owner_token_account_0.reload()?;
        ctx.accounts.owner_token_account_1.reload()?;
        let got0 = ctx.accounts.owner_token_account_0.amount - before0;
        let got1 = ctx.accounts.owner_token_account_1.amount - before1;
        // move everything held by position_owner back to the vault ATAs
        for (from, to, mint, amt) in [
            (
                ctx.accounts.owner_token_account_0.to_account_info(),
                ctx.accounts.vault_token_account.to_account_info(),
                &ctx.accounts.mint,
                ctx.accounts.owner_token_account_0.amount,
            ),
            (
                ctx.accounts.owner_token_account_1.to_account_info(),
                ctx.accounts.vault_token_account_1.to_account_info(),
                &ctx.accounts.mint1,
                ctx.accounts.owner_token_account_1.amount,
            ),
        ] {
            if amt > 0 {
                token::transfer_checked(
                    CpiContext::new_with_signer(
                        ctx.accounts.token_program.key(),
                        TransferChecked {
                            from,
                            mint: mint.to_account_info(),
                            to,
                            authority: ctx.accounts.position_owner.to_account_info(),
                        },
                        &[owner_seeds],
                    ),
                    amt,
                    mint.decimals,
                )?;
            }
        }
        let p = &mut ctx.accounts.vault_position;
        p.liquidity -= liquidity;
        msg!(
            "decrease_position: liquidity_removed={} liquidity_left={} received0={} received1={}",
            liquidity, p.liquidity, got0, got1
        );
        Ok(())
    }
}

// ---------------------------------------------------------------------------------------------
// Week 13: Raydium CLMM position from vault funds (CPI, raw instructions built from Raydium IDL)
// ---------------------------------------------------------------------------------------------
pub mod raydium {
    use anchor_lang::prelude::*;
    pub const CLMM_PROGRAM_ID: Pubkey = pubkey!("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH");
    pub const TOKEN_2022_ID: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
    pub const MEMO_ID: Pubkey = pubkey!("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
    pub const IX_OPEN_POSITION_T22: [u8; 8] = [77, 255, 174, 82, 125, 29, 201, 46];
    pub const IX_DECREASE_LIQUIDITY_V2: [u8; 8] = [58, 127, 188, 62, 79, 82, 196, 96];
    /// PoolState layout: disc(8) bump(1) amm_config(32) owner(32) token_mint_0(32) token_mint_1(32)
    pub const POOL_MINT0_OFFSET: usize = 73;
    pub const POOL_MINT1_OFFSET: usize = 105;
}

pub const POSITION_OWNER_SEED: &[u8] = b"position_owner";
pub const VAULT_POSITION_SEED: &[u8] = b"vault_position";

fn meta(ai: &AccountInfo, writable: bool, signer: bool) -> AccountMeta {
    if writable {
        AccountMeta::new(ai.key(), signer)
    } else {
        AccountMeta::new_readonly(ai.key(), signer)
    }
}

/// checks that `pool` is a Raydium CLMM pool whose token0 == vault mint and token1 == `mint1`
fn check_pool(pool: &AccountInfo, mint0: &Pubkey, mint1: &Pubkey) -> Result<()> {
    require_keys_eq!(*pool.owner, raydium::CLMM_PROGRAM_ID, VaultError::InvalidPool);
    let data = pool.try_borrow_data()?;
    require!(data.len() >= raydium::POOL_MINT1_OFFSET + 32, VaultError::InvalidPool);
    let m0 = Pubkey::try_from(&data[raydium::POOL_MINT0_OFFSET..raydium::POOL_MINT0_OFFSET + 32]).unwrap();
    let m1 = Pubkey::try_from(&data[raydium::POOL_MINT1_OFFSET..raydium::POOL_MINT1_OFFSET + 32]).unwrap();
    require_keys_eq!(m0, *mint0, VaultError::InvalidPool);
    require_keys_eq!(m1, *mint1, VaultError::InvalidPool);
    Ok(())
}

#[account]
#[derive(InitSpace)]
pub struct VaultPosition {
    pub vault: Pubkey,
    pub pool: Pubkey,
    pub nft_mint: Pubkey,
    pub tick_lower: i32,
    pub tick_upper: i32,
    pub liquidity: u128,
    pub amount0_deployed: u64,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct OpenPosition<'info> {
    /// vault manager: pays rent, must be vault.authority
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, mint.key().as_ref()],
        bump = vault.bump,
        has_one = authority @ VaultError::Unauthorized,
        has_one = mint,
    )]
    pub vault: Box<Account<'info, Vault>>,
    /// vault underlying = pool token0
    pub mint: Box<Account<'info, Mint>>,
    /// pool token1
    pub mint1: Box<Account<'info, Mint>>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = vault)]
    pub vault_token_account: Box<Account<'info, TokenAccount>>,
    /// data-less PDA that owns the position and pays Raydium rent (a PDA with data cannot pay)
    #[account(mut, seeds = [POSITION_OWNER_SEED, vault.key().as_ref()], bump)]
    pub position_owner: SystemAccount<'info>,
    #[account(
        init_if_needed, payer = authority,
        associated_token::mint = mint, associated_token::authority = position_owner,
    )]
    pub owner_token_account_0: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed, payer = authority,
        associated_token::mint = mint1, associated_token::authority = position_owner,
    )]
    pub owner_token_account_1: Box<Account<'info, TokenAccount>>,
    #[account(
        init, payer = authority, space = 8 + VaultPosition::INIT_SPACE,
        seeds = [VAULT_POSITION_SEED, vault.key().as_ref(), position_nft_mint.key().as_ref()], bump,
    )]
    pub vault_position: Box<Account<'info, VaultPosition>>,
    /// CHECK: Raydium CLMM program (address checked)
    #[account(address = raydium::CLMM_PROGRAM_ID)]
    pub clmm_program: UncheckedAccount<'info>,
    /// new keypair for the position NFT (Token-2022), signs the tx
    #[account(mut)]
    pub position_nft_mint: Signer<'info>,
    /// CHECK: created by Raydium (ATA of position_owner for the NFT, Token-2022)
    #[account(mut)]
    pub position_nft_account: UncheckedAccount<'info>,
    /// CHECK: owner + mints verified in check_pool; Raydium verifies the rest
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium (deprecated protocol position PDA)
    pub protocol_position: UncheckedAccount<'info>,
    /// CHECK: verified/created by Raydium
    #[account(mut)]
    pub tick_array_lower: UncheckedAccount<'info>,
    /// CHECK: verified/created by Raydium
    #[account(mut)]
    pub tick_array_upper: UncheckedAccount<'info>,
    /// CHECK: created by Raydium (PDA ["position", nft_mint])
    #[account(mut)]
    pub personal_position: UncheckedAccount<'info>,
    /// CHECK: pool vault, verified by Raydium
    #[account(mut)]
    pub token_vault_0: UncheckedAccount<'info>,
    /// CHECK: pool vault, verified by Raydium
    #[account(mut)]
    pub token_vault_1: UncheckedAccount<'info>,
    pub rent: Sysvar<'info, Rent>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    /// CHECK: Token-2022 program (address checked)
    #[account(address = raydium::TOKEN_2022_ID)]
    pub token_program_2022: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct DecreasePosition<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [VAULT_SEED, mint.key().as_ref()],
        bump = vault.bump,
        has_one = authority @ VaultError::Unauthorized,
        has_one = mint,
    )]
    pub vault: Box<Account<'info, Vault>>,
    pub mint: Box<Account<'info, Mint>>,
    pub mint1: Box<Account<'info, Mint>>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = vault)]
    pub vault_token_account: Box<Account<'info, TokenAccount>>,
    #[account(
        init_if_needed, payer = authority,
        associated_token::mint = mint1, associated_token::authority = vault,
    )]
    pub vault_token_account_1: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [POSITION_OWNER_SEED, vault.key().as_ref()], bump)]
    pub position_owner: SystemAccount<'info>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = position_owner)]
    pub owner_token_account_0: Box<Account<'info, TokenAccount>>,
    #[account(mut, associated_token::mint = mint1, associated_token::authority = position_owner)]
    pub owner_token_account_1: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [VAULT_POSITION_SEED, vault.key().as_ref(), vault_position.nft_mint.as_ref()],
        bump = vault_position.bump,
        has_one = vault,
        constraint = vault_position.pool == pool_state.key() @ VaultError::InvalidPool,
    )]
    pub vault_position: Box<Account<'info, VaultPosition>>,
    /// CHECK: address checked
    #[account(address = raydium::CLMM_PROGRAM_ID)]
    pub clmm_program: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    pub position_nft_account: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    #[account(mut)]
    pub personal_position: UncheckedAccount<'info>,
    /// CHECK: owner + mints verified in check_pool
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    pub protocol_position: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    #[account(mut)]
    pub token_vault_0: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    #[account(mut)]
    pub token_vault_1: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    #[account(mut)]
    pub tick_array_lower: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium
    #[account(mut)]
    pub tick_array_upper: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
    /// CHECK: address checked
    #[account(address = raydium::TOKEN_2022_ID)]
    pub token_program_2022: UncheckedAccount<'info>,
    /// CHECK: address checked
    #[account(address = raydium::MEMO_ID)]
    pub memo_program: UncheckedAccount<'info>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// amount = floor(shares * total_deposited / total_shares) — rounds down in favour of the vault
pub fn calc_withdraw_amount(shares: u64, total_shares: u64, total_deposited: u64) -> Result<u64> {
    require!(total_shares > 0, VaultError::InsufficientShares);
    let amount = (shares as u128)
        .checked_mul(total_deposited as u128)
        .ok_or(VaultError::MathOverflow)?
        .checked_div(total_shares as u128)
        .ok_or(VaultError::MathOverflow)?;
    u64::try_from(amount).map_err(|_| error!(VaultError::MathOverflow))
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, mint.key().as_ref()],
        bump = vault.bump,
        has_one = mint,
        has_one = share_mint,
    )]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub share_mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = user,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = share_mint,
        token::authority = user,
    )]
    pub user_share_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

/// shares = amount (first deposit) or floor(amount * total_shares / total_deposited)
pub fn calc_shares(amount: u64, total_shares: u64, total_deposited: u64) -> Result<u64> {
    if total_shares == 0 || total_deposited == 0 {
        return Ok(amount);
    }
    let shares = (amount as u128)
        .checked_mul(total_shares as u128)
        .ok_or(VaultError::MathOverflow)?
        .checked_div(total_deposited as u128)
        .ok_or(VaultError::MathOverflow)?;
    u64::try_from(shares).map_err(|_| error!(VaultError::MathOverflow))
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        mut,
        seeds = [VAULT_SEED, mint.key().as_ref()],
        bump = vault.bump,
        has_one = mint,
        has_one = share_mint,
    )]
    pub vault: Account<'info, Vault>,
    #[account(mut)]
    pub share_mint: Account<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = vault,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = user,
    )]
    pub user_token_account: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = share_mint,
        associated_token::authority = user,
    )]
    pub user_share_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init,
        payer = authority,
        space = 8 + Vault::INIT_SPACE,
        seeds = [VAULT_SEED, mint.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, Vault>,
    #[account(
        init,
        payer = authority,
        seeds = [SHARES_SEED, vault.key().as_ref()],
        bump,
        mint::decimals = mint.decimals,
        mint::authority = vault,
    )]
    pub share_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = authority,
        associated_token::mint = mint,
        associated_token::authority = vault,
    )]
    pub vault_token_account: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[account]
#[derive(InitSpace)]
pub struct Vault {
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub share_mint: Pubkey,
    pub total_deposited: u64,
    pub bump: u8,
    pub share_bump: u8,
}

#[error_code]
pub enum VaultError {
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Deposit too small: would mint zero shares")]
    ZeroShares,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Not enough shares")]
    InsufficientShares,
    #[msg("Vault token account does not hold enough tokens (funds may be in a CLMM position)")]
    InsufficientLiquidity,
    #[msg("Only the vault authority can manage CLMM positions")]
    Unauthorized,
    #[msg("Pool is not a Raydium CLMM pool for (vault mint, mint1)")]
    InvalidPool,
}

#[cfg(test)]
mod tests {
    use super::calc_shares;
    #[test]
    fn first_deposit_is_one_to_one() {
        assert_eq!(calc_shares(1_000, 0, 0).unwrap(), 1_000);
    }
    #[test]
    fn proportional_and_rounds_down() {
        assert_eq!(calc_shares(500, 1_000, 2_000).unwrap(), 250);
        assert_eq!(calc_shares(1, 1_000, 3_000).unwrap(), 0);
    }
    #[test]
    fn huge_values_do_not_overflow_u128() {
        assert_eq!(calc_shares(u64::MAX, u64::MAX, u64::MAX).unwrap(), u64::MAX);
        assert!(calc_shares(u64::MAX, u64::MAX, 1).is_err());
    }
    #[test]
    fn withdraw_amount_rounds_down() {
        use super::calc_withdraw_amount;
        assert_eq!(calc_withdraw_amount(250, 1_000, 2_000).unwrap(), 500);
        assert_eq!(calc_withdraw_amount(1, 3, 2).unwrap(), 0);
        assert!(calc_withdraw_amount(1, 0, 0).is_err());
    }
}
