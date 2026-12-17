-- Every vote is one row. Changing a vote adds a row; the latest row per voter wins.
-- The API creates this table on first use, so you don't need to run this by hand.
CREATE TABLE IF NOT EXISTS votes
(
    room      String,                    -- the TV's room code
    round     String,                    -- new for every decision loaded
    decision  LowCardinality(String),    -- id from src/decisions.ts
    question  UInt8,                     -- 0 = What will VAR decide?  1 = What's the right call?
    voter     String,
    choice    Int8,                      -- 0 or 1, or -1 for a withdrawn vote
    stake     UInt16,                    -- points
    simulated UInt8,                     -- 1 = simulated crowd
    ts        DateTime64(3) DEFAULT now64(3)
)
ENGINE = MergeTree
ORDER BY (room, round, question, voter, ts);
