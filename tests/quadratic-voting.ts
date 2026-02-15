import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { QuadraticVoting } from "../target/types/quadratic_voting";
import { assert } from "chai";

describe("quadratic-voting", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.quadraticVoting as Program<QuadraticVoting>;
  const pollId = new anchor.BN(1);
  const candidateName = "Alice";

  const [pollPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("poll"), pollId.toArrayLike(Buffer, "le", 8)],
    program.programId
  );

  const [candidatePda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("candidate"), pollPda.toBuffer(), Buffer.from(candidateName)],
    program.programId
  );

  const [vaultPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), pollPda.toBuffer()],
    program.programId
  );

  const [voterPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [
      Buffer.from("voter"),
      pollPda.toBuffer(),
      candidatePda.toBuffer(),
      provider.wallet.publicKey.toBuffer(),
    ],
    program.programId
  );

  it("initializes a poll", async () => {
    const slot = await provider.connection.getSlot();
    await program.methods
      .initializePoll(
        pollId,
        "Best programming language?",
        new anchor.BN(slot),
        new anchor.BN(slot + 1000)
      )
      .accountsPartial({
        signer: provider.wallet.publicKey,
        poll: pollPda,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const poll = await program.account.poll.fetch(pollPda);
    assert.ok(poll.pollId.eq(pollId));
    assert.equal(poll.description, "Best programming language?");
    assert.equal(poll.candidates.toNumber(), 0);
  });

  it("adds a candidate", async () => {
    await program.methods
      .initializeCandidate(candidateName, pollId)
      .accountsPartial({
        signer: provider.wallet.publicKey,
        poll: pollPda,
        candidate: candidatePda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const candidate = await program.account.candidate.fetch(candidatePda);
    assert.equal(candidate.candidateName, candidateName);
    assert.equal(candidate.candidateVotes.toNumber(), 0);

    const poll = await program.account.poll.fetch(pollPda);
    assert.equal(poll.candidates.toNumber(), 1);
  });

  it("votes and transfers correct quadratic cost", async () => {
    const amount = new anchor.BN(3);
    // cost = (0+3)^2 - 0^2 = 9 units * 10000 = 90000 lamports
    const expectedCost = 90000;

    const vaultBefore = await provider.connection.getBalance(vaultPda);

    await program.methods
      .vote(amount, pollId, candidateName)
      .accountsPartial({
        signer: provider.wallet.publicKey,
        poll: pollPda,
        candidate: candidatePda,
        voter: voterPda,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const vaultAfter = await provider.connection.getBalance(vaultPda);
    assert.equal(vaultAfter - vaultBefore, expectedCost);

    const candidate = await program.account.candidate.fetch(candidatePda);
    assert.equal(candidate.candidateVotes.toNumber(), 3);

    const voter = await program.account.voter.fetch(voterPda);
    assert.equal(voter.amount.toNumber(), 3);
  });

  it("votes again with incremental quadratic cost", async () => {
    const amount = new anchor.BN(2);
    // voter already has 3 votes, adding 2 more
    // cost = (3+2)^2 - 3^2 = 25 - 9 = 16 units * 10000 = 160000 lamports
    const expectedIncrementalCost = 160000;

    const vaultBefore = await provider.connection.getBalance(vaultPda);

    await program.methods
      .vote(amount, pollId, candidateName)
      .accountsPartial({
        signer: provider.wallet.publicKey,
        poll: pollPda,
        candidate: candidatePda,
        voter: voterPda,
        vault: vaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    const vaultAfter = await provider.connection.getBalance(vaultPda);
    assert.equal(vaultAfter - vaultBefore, expectedIncrementalCost);

    const candidate = await program.account.candidate.fetch(candidatePda);
    assert.equal(candidate.candidateVotes.toNumber(), 5);

    const voter = await program.account.voter.fetch(voterPda);
    assert.equal(voter.amount.toNumber(), 5);
  });

  it("fails to vote outside poll window", async () => {
    const expiredPollId = new anchor.BN(99);
    const [expiredPollPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("poll"), expiredPollId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    const [expiredCandidatePda] =
      anchor.web3.PublicKey.findProgramAddressSync(
        [
          Buffer.from("candidate"),
          expiredPollPda.toBuffer(),
          Buffer.from("Bob"),
        ],
        program.programId
      );

    const [expiredVaultPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), expiredPollPda.toBuffer()],
      program.programId
    );

    const [expiredVoterPda] = anchor.web3.PublicKey.findProgramAddressSync(
      [
        Buffer.from("voter"),
        expiredPollPda.toBuffer(),
        expiredCandidatePda.toBuffer(),
        provider.wallet.publicKey.toBuffer(),
      ],
      program.programId
    );

    await program.methods
      .initializePoll(
        expiredPollId,
        "Expired poll",
        new anchor.BN(0),
        new anchor.BN(1)
      )
      .accountsPartial({
        signer: provider.wallet.publicKey,
        poll: expiredPollPda,
        vault: expiredVaultPda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    await program.methods
      .initializeCandidate("Bob", expiredPollId)
      .accountsPartial({
        signer: provider.wallet.publicKey,
        poll: expiredPollPda,
        candidate: expiredCandidatePda,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .rpc();

    try {
      await program.methods
        .vote(new anchor.BN(1), expiredPollId, "Bob")
        .accountsPartial({
          signer: provider.wallet.publicKey,
          poll: expiredPollPda,
          candidate: expiredCandidatePda,
          voter: expiredVoterPda,
          vault: expiredVaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();
      assert.fail("should have failed");
    } catch (err) {
      assert.include(err.toString(), "PollNotActive");
    }
  });

  it("fails to vote with 0 amount", async () => {
    try {
      await program.methods
        .vote(new anchor.BN(0), pollId, candidateName)
        .accountsPartial({
          signer: provider.wallet.publicKey,
          poll: pollPda,
          candidate: candidatePda,
          voter: voterPda,
          vault: vaultPda,
          systemProgram: anchor.web3.SystemProgram.programId,
        })
        .rpc();
      assert.fail("should have failed");
    } catch (err) {
      assert.include(err.toString(), "InvalidAmount");
    }
  });
});
