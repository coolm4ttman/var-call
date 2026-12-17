# FANVAR

Football fans vote on real, controversial VAR decisions while the clip plays. Like Driver of the Day in F1: one question, "What's the right call?", one tap to vote, then VAR's decision against what fans say. No points and no betting.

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
npm test                      # unit tests: the rules, vote counting, the simulated crowd. Also runs the real queries if .env.local has a ClickHouse
npx playwright install chromium   # once
npm run test:e2e              # browser tests: a TV and phones through full rounds
```

The browser tests use a fake YouTube player and votes kept in memory, so they don't touch YouTube or ClickHouse. That also means they can't prove real clips play. After changing `src/player.ts` or a clip, check it in a real browser.

## How it's laid out

| File | What's in it |
| --- | --- |
| `src/decisions.ts` | The nine decisions |
| `src/game.ts` | Phases, the fan vote, the simulated crowd. Pure functions, no DOM |
| `src/player.ts` | The YouTube clip player and the white VAR screen that covers it |
| `src/link.ts` | How the TV's state reaches phones: through `/api/state` |
| `src/votes.ts` | Sends votes and fetches the live count from the API |
| `api/` | Vercel functions: `vote` stores a vote, `tick` returns the live count, `_store.ts` holds the ClickHouse queries |
| `db/schema.sql` | The one ClickHouse table. Created automatically on first use |
| `src/tv.ts`, `src/phone.ts` | The two screens |
| `src/main.ts` | Works out which screen this is and runs the round |
| `reference/index.html` | The original single-file app this was moved from |

The rules, briefly:

- Phases go ready > check > shut > decide > over.
- Phones can vote as soon as they join. "Start the check" on the TV only starts the countdown. Votes can be changed until it closes.
- One vote per fan on "What's the right call?". "Fans say" is the option with most fans.
- The TV is in charge and sends its state every 500ms. Everyone is in one shared session: `/#tv` is the big screen and any other address is a phone following it. A second TV on the same session mirrors the first and takes over if it goes away. `/#solo` plays alone.

## How the live data works

Every vote is a row in the ClickHouse `fan_votes` table. Changing a vote adds a row, and the latest row per person wins.

- Phones (and the solo player) post votes to `/api/vote`, and try again every 2s if one didn't get through.
- Twice a second the TV (or the solo page) posts to `/api/tick`, which returns fans per option from one ClickHouse query. The TV puts those numbers in the state it sends to phones.
- The simulated crowd is generated inside ClickHouse: each tick asks for a burst of up to 10,000 fans, inserted with one `INSERT ... SELECT FROM numbers(n)`. Fans surge in when the check starts and tail off, reaching tens of thousands per decision. The TV's "Test crowd" button turns it off. Those rows are flagged `simulated = 1`, and the screens say when a simulated crowd is included.
- The TV posts its state to `/api/state` twice a second, saved in the `room_state` table. Phones fetch it from there twice a second, so nothing but this site's own address is needed.
- When the countdown ends the TV takes one last count, so votes that arrive after closing are stored but never counted.

## Add a decision

Add one entry to `DECISIONS` in `src/decisions.ts`. Every field is explained on the `Decision` type at the top of that file.

```ts
{ id: 'saka', name: 'Saka', kind: 'Penalty', home: 'ARS', away: 'CHE', score: '1 - 1', minute: "74'",
  caption: 'Checking possible penalty - foul', what: 'Saka goes down under a challenge from Cucurella',
  options: ['Penalty', 'No penalty'], won: 0, lean: [.6, .8],
  youtubeId: 'xxxxxxxxxxx', clip: [120, 141], review: null },
```

- `youtubeId` must be one of Sky Sports' own YouTube videos that allows embedding. Clips play in YouTube's official embedded player. Don't download or re-host them.
- `clip` is the start and end of the incident in seconds. End it before the decision is shown or announced.
- `review` is the referee's announcement, if the video has one. It plays once the result is revealed.
- `won` is the option VAR actually gave: 0 or 1.
- `lean` only steers the simulated crowd: the share saying option 0 stays in that range.
- No offside decisions.

Then run `npm test` and watch the new clip in a real browser.

## Deployment

Vercel builds every push with `npm run build` and serves `dist`. Pushes to `main` go to production at https://var-call.vercel.app (the `var-call` project in the WebsitePal team). Other branches and pull requests get a preview address.

The Vercel project needs `CLICKHOUSE_URL`, `CLICKHOUSE_USER` and `CLICKHOUSE_PASSWORD` set as environment variables (`vercel env add`). They are only read by the functions in `api/` and never reach the browser. `VITE_BROKERS` (see `.env.example`) optionally replaces the list of MQTT brokers.

## Known gaps

- Anyone who knows a room's code could post to `/api/state` and pose as its TV. Fine for a demo; add a secret per room before using it for real.
- The API trusts whoever calls it. Anyone could post votes or ask for crowd bursts in a room they know the code of.
