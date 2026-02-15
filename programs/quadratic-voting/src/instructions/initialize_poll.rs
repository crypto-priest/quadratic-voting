use anchor_lang::prelude::*;
use anchor_lang::system_program;

use crate::state::Poll;

#[derive(Accounts)]
#[instruction(poll_id: u64)]
pub struct InitializePoll<'info> {
    #[account(mut)]
    pub signer: Signer<'info>,

    #[account(
        init,
        payer = signer,
        space = 8 + Poll::INIT_SPACE,
        seeds = [b"poll", poll_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub poll: Account<'info, Poll>,

    /// CHECK: vault PDA that only holds SOL
    #[account(
        mut,
        seeds = [b"vault", poll.key().as_ref()],
        bump,
    )]
    pub vault: SystemAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(
    ctx: Context<InitializePoll>,
    poll_id: u64,
    description: String,
    poll_start: u64,
    poll_end: u64,
) -> Result<()> {
    let rent = Rent::get()?;
    let rent_exempt_min = rent.minimum_balance(0);

    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.signer.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
            },
        ),
        rent_exempt_min,
    )?;

    let poll = &mut ctx.accounts.poll;
    poll.poll_id = poll_id;
    poll.description = description;
    poll.poll_start = poll_start;
    poll.poll_end = poll_end;
    poll.candidates = 0;
    poll.bump = ctx.bumps.poll;
    Ok(())
}
