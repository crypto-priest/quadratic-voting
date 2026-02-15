use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("Poll is not active")]
    PollNotActive,
    #[msg("Amount must be greater than 0")]
    InvalidAmount,
    #[msg("Arithmetic overflow")]
    Overflow,
}
