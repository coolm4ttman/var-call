-- Every vote is one row. Changing your mind adds a row; the latest row per fan wins.
-- The API creates this table on first use, so you don't need to run this by hand.
CREATE TABLE IF NOT EXISTS fan_votes
(
    room      String,                    -- the TV's room code
    round     String,                    -- new for every decision loaded
    decision  LowCardinality(String),    -- id from src/decisions.ts
    voter     String,
    choice    Int8,                      -- 0 or 1 (the decision's two options), or -1 for a withdrawn vote
    simulated UInt8,                     -- 1 = simulated crowd
    ts        DateTime64(3) DEFAULT now64(3)
)
ENGINE = MergeTree
ORDER BY (room, round, voter, ts);

-- What each TV is showing, saved twice a second so phones in its room can fetch it.
CREATE TABLE IF NOT EXISTS room_state
(
    room  String,
    state String,                        -- JSON, see State in src/game.ts
    ts    DateTime64(3) DEFAULT now64(3)
)
ENGINE = MergeTree
ORDER BY (room, ts)
TTL toDateTime(ts) + INTERVAL 1 HOUR;
