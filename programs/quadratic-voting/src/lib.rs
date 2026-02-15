use anchor_lang::prelude::*;

declare_id!("AybhH7AJz4csfD3DqiKd5U4KMckiP1NKAyQXB23ECmkB");

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

#[program]
pub mod quadratic_voting {
    use super::*;

    pub fn initialize_poll(
        ctx: Context<InitializePoll>,
        poll_id: u64,
        description: String,
        poll_start: u64,
        poll_end: u64,
    ) -> Result<()> {
        instructions::initialize_poll::handler(ctx, poll_id, description, poll_start, poll_end)
    }

    pub fn initialize_candidate(
        ctx: Context<InitializeCandidate>,
        candidate_name: String,
        poll_id: u64,
    ) -> Result<()> {
        instructions::initialize_candidate::handler(ctx, candidate_name, poll_id)
    }

    pub fn vote(
        ctx: Context<Vote>,
        amount: u64,
        poll_id: u64,
        candidate_name: String,
    ) -> Result<()> {
        instructions::vote::handler(ctx, amount, poll_id, candidate_name)
    }
}
