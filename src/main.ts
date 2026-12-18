/* Works out which screen this is (solo phone, TV, or a phone that joined a TV), runs the round and wires everything together. */
import './styles.css';
import { DECISIONS, type Decision } from './decisions';
import { MAIN_ROOM, canVote, crowdSize, driftLean, emptyState, fansSay, readState, roundSeconds, startLean, type Phase, type Role, type State } from './game';
import { createPlayer } from './player';
import { apiLink, roomState, type Link } from './link';
import { fetchTally, sendVote } from './votes';
import { $, all, mem, rnd } from './dom';
import { createTv } from './tv';
import { createPhone } from './phone';
import { sponsorLine } from './sponsor';

/** What tv.ts and phone.ts each provide */
export interface Screen {
  /** A new round is starting: settle up and clear the last one */
  fresh(): void;
  /** The phase changed: show the right sections */
  screen(): void;
  /** Numbers changed: update them */
  draw(): void;
  /** Send this fan's vote again if it didn't get through */
  resend(): void;
}

/** What tv.ts and phone.ts can use from here */
export interface App {
  role: Role;
  /** true if this page runs the round (solo or TV) rather than following a TV */
  host: boolean;
  inClaude: boolean;
  room: string;
  state: State;
  /** true if a simulated crowd is voting */
  test: boolean;
  decision(): Decision;
  /** Can this page vote right now? */
  open(): boolean;
  /** Record this fan's vote for option i. Resolves to false if it didn't get through. */
  cast(i: number): Promise<boolean>;
  load(i: number): void;
  check(): void;
  nextUp(): void;
  /** The TV's main button: start the check, or move on when it's over */
  main(): void;
  /** The TV runs round after round by itself unless this is turned off */
  auto: boolean;
  toggleAuto(): void;
  toggleCrowd(): void;
}

const inClaude = /claude|anthropic/.test(location.hostname);
const hash = location.hash.slice(1);
/* #tv is the big screen, #solo plays alone, anything else is a phone following the TV.
   #tv-abc123 and #room-abc123 use a separate room instead of the shared one. */
const role: Role = /^tv(-[a-z0-9]{6})?$/.test(hash) ? 'tv' : hash === 'solo' ? 'solo' : 'phone';
const host = role !== 'phone';
const me = mem('id') || rnd(12); mem('id', me);
const room = /^(tv|room)-[a-z0-9]{6}$/.test(hash) ? hash.slice(-6) : role === 'solo' ? rnd(6) : MAIN_ROOM;

const app: App = {
  role, host, inClaude, room,
  state: emptyState(),
  test: true, // a simulated crowd votes unless the TV turns it off. The screens always say when it is included
  decision: () => DECISIONS[app.state.cur],
  open: () => canVote(app.state.phase, role, !!app.state.r),
  cast, load, check, nextUp,
  auto: role === 'tv',
  toggleAuto() { app.auto = !app.auto; $('tauto').setAttribute('aria-pressed', String(app.auto)); if (app.auto) run(); },
  main: () => { if (app.state.phase === 'ready') check(); else if (app.state.phase === 'over') nextUp(); },
  toggleCrowd() { app.test = !app.test; $('tcrowd').setAttribute('aria-pressed', String(app.test)); push(); view.draw(); },
};

const player = createPlayer(inClaude || location.protocol === 'file:', () => app.decision().youtubeId);
all('.spon').forEach(sponsorLine);

const view: Screen = role === 'tv' ? createTv(app) : createPhone(app);

/* ---------- drawing shared by both screens ---------- */

/** Fill in everything that only changes with the decision */
function build() {
  const d = app.decision();
  [0, 1].forEach(i => document.documentElement.style.setProperty('--o' + i, d.colors ? d.colors[i] : i ? '#ff4f9a' : '#00f59b'));
  all('.bug').forEach(e => e.innerHTML = `<span>${d.home}</span><span class="s">${d.score}</span><span>${d.away}</span><span class="t">${d.minute}</span>`);
  all('.cap').forEach(e => e.textContent = d.caption);
  $('what').textContent = d.what;
  $('yt').textContent = inClaude ? 'The clip plays here on your live link' : location.protocol === 'file:' ? 'Open this from your live link to play the clip' : 'The clip could not load';
}

/** The phase changed: the same screens whether this page runs the round or follows the TV */
function screen() {
  const ph = app.state.phase, d = app.decision(), end = ph === 'decide' || ph === 'over';
  document.body.dataset.phase = ph;
  if (ph === 'ready') player.show(d.clip);
  else if (ph === 'check') player.show(d.clip, true);
  else if (ph === 'decide' && d.review) player.show(d.review, true);
  else player.show(end && d.review ? d.review : d.clip);
  view.screen();
  view.draw();
}

/* ---------- running a round (solo and TV) ---------- */

let lean = .5, timers: number[] = [], busy: Promise<void> | null = null;

/** Fetch the live count from ClickHouse. crowd = add a burst of simulated fans first. */
function tick(crowd = false): Promise<void> {
  if (busy) return busy;
  const d = app.decision(), round = app.state.r;
  const n = crowd && app.test ? crowdSize(1 - app.state.left / roundSeconds(d)) : 0;
  if (n) lean = driftLean(lean, d);
  busy = fetchTally({ room, round, decision: d.id, crowd: n ? { n, lean } : undefined })
    .then(t => { if (app.state.r === round) { Object.assign(app.state, t); view.draw(); } }, () => {})
    .finally(() => { busy = null; });
  return busy;
}

function load(i: number) {
  timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = [];
  view.fresh();
  const d = DECISIONS[i];
  lean = startLean(d);
  app.state = { ...emptyState(), r: rnd(8), cur: i, left: roundSeconds(d), t: app.test };
  mem('cur', i); build(); screen(); push();
  run();
}

/** How long the TV shows a decision before its check starts, and how long it shows the result */
const READY_MS = 8000, RESULT_MS = 14000;
/** The TV runs itself like a broadcast: next decision, check, result, and round again */
function run() {
  const round = app.state.r, mine = () => app.auto && app.state.r === round;
  if (app.state.phase === 'ready') later(() => { if (mine() && app.state.phase === 'ready') check(); }, READY_MS);
  if (app.state.phase === 'over') later(() => { if (mine() && app.state.phase === 'over') nextUp(); }, RESULT_MS);
}

function step(ph: Phase) {
  app.state.phase = ph;
  if (ph === 'over') app.state.w = fansSay(app.state.heads);
  screen(); push();
  if (ph === 'over') run();
}

const later = (f: () => void, ms: number) => timers.push(window.setTimeout(f, ms));

/** Start the countdown. Votes made before this still count. */
function check() {
  if (following || app.state.phase !== 'ready') return;
  const round = app.state.r, end = performance.now() + app.state.left * 1000;
  step('check');
  tick(true);
  timers.push(window.setInterval(() => { if (app.state.phase === 'check') tick(true); }, 500));
  timers.push(window.setInterval(() => {
    const S = app.state;
    if (S.phase !== 'check') return;
    S.left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
    view.draw();
    if (S.left) return;
    step('shut');
    /* one last count once voting has closed, then the decision */
    (busy ?? Promise.resolve()).then(() => tick()).then(() => {
      if (app.state.r !== round) return;
      push();
      later(() => { step('decide'); later(() => step('over'), 3500); }, 2200);
    });
  }, 250));
}

function nextUp() { if (!following) load((app.state.cur + 1) % DECISIONS.length); }

function cast(i: number) {
  return sendVote({ room, round: app.state.r, decision: app.decision().id, id: me, i });
}

/* ---------- live link ---------- */

/* One TV leads a room. Any other TV opened on the same room follows it, showing exactly the same thing,
   and takes over if the leader goes quiet. */
const tab = rnd(8);
let following = false;

let link: Link | null = null, seen = 0, heard = 0;

/** The TV is in charge: send everyone its state */
function push() {
  const S = app.state;
  S.t = app.test || (!!S.t && S.phase !== 'ready');
  if (role === 'tv' && !following) link?.send({ ...S, n: Date.now(), b: tab });
}

/** Stop running the round and show what the leading TV shows */
function follow() {
  following = true; heard = performance.now();
  timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = [];
}

/** A phone (or a following TV) hears the leading TV's state */
function onState(m: any) {
  if (role === 'tv') {
    if (m?.b === tab) return; // our own
    if (!following) { if (m?.b < tab) follow(); else return; } // two leaders at once: one gives way
  }
  const next = readState(m, DECISIONS.length);
  if (!(m?.n > seen) || !next) return;
  seen = m.n; heard = performance.now();
  const newRound = next.r !== app.state.r, newPhase = newRound || next.phase !== app.state.phase;
  if (newRound) view.fresh();
  app.state = next;
  if (newRound) build();
  newPhase ? screen() : view.draw();
}

function connect() {
  if (inClaude || role === 'solo') return;
  if (role === 'tv') {
    link = apiLink(room, onState);
    setInterval(() => {
      if (following) { if (performance.now() - heard > 5000) { following = false; load(app.state.cur); } return; } // the leader has gone: take over
      if (app.state.phase === 'ready') tick();
      push();
    }, 500);
  } else {
    link = apiLink(room, onState);
    setInterval(() => {
      const ok = heard && performance.now() - heard < 4000;
      $('live').hidden = !!ok;
      $('live').textContent = ok ? '' : heard ? 'Lost the big screen. Reconnecting' : 'Looking for the big screen';
    }, 500);
  }
}

/* ---------- start ---------- */

document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.classList.contains('snd')) player.sound(b.getAttribute('aria-pressed') !== 'true');
});
addEventListener('hashchange', () => location.reload());
if (role !== 'tv') setInterval(() => { if (app.open()) view.resend(); }, 2000);

const begin = () => { load(DECISIONS[+mem('cur')!] ? +mem('cur')! : 0); connect(); };
if (role === 'phone') { $('live').hidden = false; $('live').textContent = 'Looking for the big screen'; build(); screen(); connect(); }
else if (role === 'tv' && !inClaude) {
  /* if another TV is already running this room, follow it */
  build(); screen();
  roomState(room).then(m => { if (m) { follow(); connect(); onState(m); } else begin(); });
} else begin();
