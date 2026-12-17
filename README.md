# VAR Call

Football fans vote on real, controversial VAR decisions while the clip plays. They bet points on two questions, "What will VAR decide?" and "What's the right call?", then see VAR's decision against what fans say.

Live at https://var-call.vercel.app

| Address | What it is |
| --- | --- |
| `/` | Solo phone version with a simulated crowd, labelled as simulated |
| `/#tv` | The big screen: clip, QR code, live percentages, result |
| `/#room-xxxxxx` | A phone that joined by scanning the TV's QR code |

## Run it

You need Node 20 or newer.

```bash
npm install
npm run dev
```

Open the address it prints. Always use the dev server: clips don't play from `file://`.

Votes are kept in ClickHouse. To use yours locally, put its address and password in `.env.local` (see `.env.example`, or run `vercel env pull`). Without them the dev server keeps votes in memory, which is fine for working on the screens. `http://localhost:5173/api/health` says which one is in use.

To try the TV with phones on your own machine, open `/#tv` in one window and copy the QR code's address (`/#room-xxxxxx`) into another. For real phones the TV has to be on an address they can reach, such as a Vercel preview.

## Test it

```bash
npm test                      # unit tests: odds, payouts, refunds, vote counting. Also runs the real queries if .env.local has a ClickHouse
npx playwright install chromium   # once
npm run test:e2e              # browser tests: a TV and phones through full rounds
```

The browser tests use a fake YouTube player, a local MQTT broker and votes kept in memory, so they don't touch YouTube, the public brokers or ClickHouse. That also means they can't prove real clips play. After changing `src/player.ts` or a clip, check it in a real browser.

## How it's laid out

| File | What's in it |
| --- | --- |
| `src/decisions.ts` | The nine decisions |
| `src/game.ts` | Phases, votes, odds, payouts. Pure functions, no DOM |
| `src/player.ts` | The YouTube clip player and the white VAR screen that covers it |
| `src/link.ts` | How the TV's state reaches phones |
| `src/votes.ts` | Sends votes and fetches the live count from the API |
| `api/` | Vercel functions: `vote` stores a vote, `tick` returns the live count, `_store.ts` holds the ClickHouse queries |
| `db/schema.sql` | The one ClickHouse table. Created automatically on first use |
| `src/tv.ts`, `src/phone.ts` | The two screens |
| `src/main.ts` | Works out which screen this is and runs the round |
| `reference/index.html` | The original single-file app this was moved from |

The rules, briefly:

- Phases go ready > check > shut > decide > over.
- Phones can vote as soon as they join. "Start the check" on the TV only starts the countdown. Votes can be changed until it closes.
- Odds are pooled with no cut: total points / points on that side. Stakes are 50, 100, 250 or 500. Everyone starts on 1,000 points and goes back to 1,000 if they drop below 50.
- "Fans say" counts people, not points.
- The TV is in charge and sends its state every 500ms. If two TV tabs are open in one browser, only the last used one sends.

## How the live data works

Every vote is a row in the ClickHouse `votes` table. Changing a vote adds a row, and the latest row per person wins.

- Phones (and the solo player) post votes to `/api/vote`, and try again every 2s if one didn't get through.
- Twice a second the TV (or the solo page) posts to `/api/tick`, which returns people and points per option from one ClickHouse query. The TV puts those numbers in the state it sends to phones.
- The simulated crowd is generated inside ClickHouse: each tick can ask for a burst of voters, inserted with one `INSERT ... SELECT FROM numbers(n)`. Those rows are flagged `simulated = 1`, and the screens say when a simulated crowd is included.
- When the countdown ends the TV takes one last count, so votes that arrive after closing are stored but never counted.

## Add a decision

Add one entry to `DECISIONS` in `src/decisions.ts`. Every field is explained on the `Decision` type at the top of that file.

```ts
{ id: 'saka', name: 'Saka', kind: 'Penalty', home: 'ARS', away: 'CHE', score: '1 - 1', minute: "74'",
  caption: 'Checking possible penalty - foul', what: 'Saka goes down under a challenge from Cucurella',
  options: ['Penalty', 'No penalty'], won: 0, refLean: [.5, .65], pubLean: [.6, .8],
  youtubeId: 'xxxxxxxxxxx', clip: [120, 141], review: null },
```

- `youtubeId` must be one of Sky Sports' own YouTube videos that allows embedding. Clips play in YouTube's official embedded player. Don't download or re-host them.
- `clip` is the start and end of the incident in seconds. End it before the decision is shown or announced.
- `review` is the referee's announcement, if the video has one. It plays once the result is revealed.
- `won` is the option VAR actually gave: 0 or 1.
- `refLean` and `pubLean` only steer the simulated crowd.
- No offside decisions.

Then run `npm test` and watch the new clip in a real browser.

## Deployment

Vercel builds every push with `npm run build` and serves `dist`. Pushes to `main` go to production at https://var-call.vercel.app (the `var-call` project in the WebsitePal team). Other branches and pull requests get a preview address.

The Vercel project needs `CLICKHOUSE_URL`, `CLICKHOUSE_USER` and `CLICKHOUSE_PASSWORD` set as environment variables (`vercel env add`). They are only read by the functions in `api/` and never reach the browser. `VITE_BROKERS` (see `.env.example`) optionally replaces the list of MQTT brokers.

## Known gaps

- The TV's state still reaches phones through free public MQTT brokers (EMQX and HiveMQ). Anyone who knows a room's code could read it or pose as the TV. It goes through the small `Link` interface in `src/link.ts`, so it is one function to replace.
- The API trusts whoever calls it. Anyone could post votes or ask for crowd bursts in a room they know the code of.
