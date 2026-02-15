use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::errors::ErrorCode;
use crate::state::{Candidate, Poll, Voter};

const BASE_PRICE: u64 = 10_000; // lamports per unit cost

#[derive(Accounts)]
#[instruction(amount: u64, poll_id: u64, candidate_name: String)]
pub struct Vote<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,

    #[account(
        seeds = [b"poll", poll_id.to_le_bytes().as_ref()],
        bump = poll.bump,
    )]
    pub poll: Account<'info, Poll>,

    #[account(
        mut,
        seeds = [b"candidate", poll.key().as_ref(), candidate_name.as_bytes()],
        bump = candidate.bump,
    )]
    pub candidate: Account<'info, Candidate>,

    #[account(
        init_if_needed,
        payer = signer,
        space = 8 + Voter::INIT_SPACE,
        seeds = [b"voter", poll.key().as_ref(), candidate.key().as_ref(), signer.key().as_ref()],
        bump,
    )]
    pub voter: Account<'info, Voter>,

    /// CHECK: vault PDA used only to hold SOL
    #[account(
        mut,
        seeds = [b"vault", poll.key().as_ref()],
        bump,
    )]
    pub vault: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<Vote>,
    amount: u64,
    _poll_id: u64,
    _candidate_name: String,
) -> Result<()> {
    require!(amount > 0, ErrorCode::InvalidAmount);

    let clock = Clock::get()?;
    let current_slot = clock.slot;
    let poll = &ctx.accounts.poll;

    require!(
        current_slot >= poll.poll_start && current_slot <= poll.poll_end,
        ErrorCode::PollNotActive
    );

    let voter = &mut ctx.accounts.voter;
    let old_amount = voter.amount;
    let new_amount = old_amount.checked_add(amount).ok_or(ErrorCode::Overflow)?;

    // Quadratic cost: (old + new)^2 - old^2
    let new_sq = new_amount.checked_mul(new_amount).ok_or(ErrorCode::Overflow)?;
    let old_sq = old_amount.checked_mul(old_amount).ok_or(ErrorCode::Overflow)?;
    let cost_units = new_sq.checked_sub(old_sq).ok_or(ErrorCode::Overflow)?;
    let cost_lamports = cost_units.checked_mul(BASE_PRICE).ok_or(ErrorCode::Overflow)?;

    // Transfer SOL from voter to vault
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.signer.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        ),
        cost_lamports,
    )?;

    voter.amount = new_amount;
    voter.bump = ctx.bumps.voter;

    let candidate = &mut ctx.accounts.candidate;
    candidate.candidate_votes = candidate
        .candidate_votes
        .checked_add(amount)
        .ok_or(ErrorCode::Overflow)?;

    Ok(())
}
