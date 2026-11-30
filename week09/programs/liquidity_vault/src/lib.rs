use anchor_lang::prelude::*;
use anchor_spl::{
    associated_token::AssociatedToken,
    token::{self, Mint, MintTo, Token, TokenAccount, TransferChecked},
};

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
}
