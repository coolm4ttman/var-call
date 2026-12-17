/* Works out which screen this is (solo phone, TV, or a phone that joined a TV), runs the round and wires everything together. */
import './styles.css';
import { DECISIONS, type Decision } from './decisions';
import { canVote, crowdSize, driftLean, emptyState, fansSay, readState, roundSeconds, startLean, type Phase, type Role, type State } from './game';
import { createPlayer } from './player';
import { apiLink, type Link } from './link';
import { fetchTally, sendVote } from './votes';
import { $, all, mem, rnd } from './dom';
import { createTv } from './tv';
import { createPhone } from './phone';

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
const role: Role = hash === 'tv' ? 'tv' : /^room-[a-z0-9]{6}$/.test(hash) ? 'phone' : 'solo';
const host = role !== 'phone';
const me = mem('id') || rnd(12); mem('id', me);
const room = role === 'phone' ? hash.slice(5) : mem('room') || rnd(6);
if (role === 'tv') mem('room', room);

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
  if (app.state.phase !== 'ready') return;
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

function nextUp() { load((app.state.cur + 1) % DECISIONS.length); }

function cast(i: number) {
  return sendVote({ room, round: app.state.r, decision: app.decision().id, id: me, i });
}

/* ---------- live link ---------- */

/* If two TV tabs are open in one browser, only the last used one sends */
const tab = rnd(8), claim = () => mem('boss', tab);
if (role === 'tv') { claim(); addEventListener('focus', claim); addEventListener('pointerdown', claim); }

let link: Link | null = null, seen = 0, heard = 0;

/** The TV is in charge: send everyone its state */
function push() {
  const S = app.state;
  S.t = app.test || (!!S.t && S.phase !== 'ready');
  if (role === 'tv' && (mem('boss') || tab) === tab) link?.send({ ...S, n: Date.now() });
}

/** A phone hears the TV's state */
function onState(m: any) {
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
    link = apiLink(room);
    setInterval(() => { if (app.state.phase === 'ready') tick(); push(); }, 500);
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

if (role === 'phone') { $('live').hidden = false; $('live').textContent = 'Looking for the big screen'; build(); screen(); }
else load(DECISIONS[+mem('cur')!] ? +mem('cur')! : 0);
connect();
