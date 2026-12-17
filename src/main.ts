/* Works out which screen this is (solo phone, TV, or a phone that joined a TV), runs the round and wires everything together. */
import './styles.css';
import { DECISIONS, type Decision } from './decisions';
import { acceptVote, canVote, crowd, emptyState, fansSay, readState, roundSeconds, startLean, tally, type Base, type Bet, type Phase, type Role, type State, type Votes } from './game';
import { createPlayer } from './player';
import { mqttLink, type Link } from './link';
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
  /** Send this player's votes again */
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
  /** Record or withdraw this player's bet on question k */
  cast(k: number, bet: Bet | null): void;
  load(i: number): void;
  check(): void;
  nextUp(): void;
  /** The TV's main button: start the check, or move on when it's over */
  main(): void;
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
  test: role === 'solo' || inClaude,
  decision: () => DECISIONS[app.state.cur],
  open: () => canVote(app.state.phase, role, !!app.state.r),
  cast, load, check, nextUp,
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
  $<HTMLAnchorElement>('src').href = `https://www.youtube.com/watch?v=${d.youtubeId}&t=${d.clip[0]}s`;
}

/** The phase changed: the same screens whether this page runs the round or follows the TV */
function screen() {
  const ph = app.state.phase, d = app.decision(), end = ph === 'decide' || ph === 'over';
  if (ph === 'ready') player.show(d.clip);
  else if (ph === 'check') player.show(d.clip, true);
  else if (ph === 'decide' && d.review) player.show(d.review, true);
  else player.show(end && d.review ? d.review : d.clip);
  view.screen();
  view.draw();
}

/* ---------- running a round (solo and TV) ---------- */

let base: Base[], votes: Votes, lean: number[], timers: number[] = [];

function count() { Object.assign(app.state, tally(base, votes)); }

function load(i: number) {
  timers.forEach(t => { clearTimeout(t); clearInterval(t); }); timers = [];
  view.fresh();
  const d = DECISIONS[i];
  base = [0, 1].map(() => ({ h: [0, 0], p: [0, 0] }));
  votes = [{}, {}];
  lean = startLean(d);
  app.state = { ...emptyState(), r: rnd(8), cur: i, left: roundSeconds(d), t: app.test };
  count(); mem('cur', i); build(); screen(); push();
}

function step(ph: Phase) {
  app.state.phase = ph;
  if (ph === 'over') app.state.w = fansSay(app.state.heads[1]);
  screen(); push();
}

const later = (f: () => void, ms: number) => timers.push(window.setTimeout(f, ms));

/** Start the countdown. Votes made before this still count. */
function check() {
  const d = app.decision(), end = performance.now() + app.state.left * 1000;
  step('check');
  if (app.test) { for (let i = 0; i < 3; i++) crowd(base, lean, d); count(); view.draw(); }
  timers.push(window.setInterval(() => {
    const S = app.state;
    if (S.phase !== 'check') return;
    if (app.test) crowd(base, lean, d);
    count();
    S.left = Math.max(0, Math.ceil((end - performance.now()) / 1000));
    view.draw();
    if (!S.left) { step('shut'); later(() => { step('decide'); later(() => step('over'), 3500); }, 2200); }
  }, 250));
}

function nextUp() { load((app.state.cur + 1) % DECISIONS.length); }

function cast(k: number, bet: Bet | null) {
  if (role === 'phone') link?.send('vote', { id: me, r: app.state.r, k, i: bet ? bet.i : -1, v: bet ? bet.v : 0 });
  else { if (bet) votes[k][me] = bet; else delete votes[k][me]; count(); }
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
  if (role === 'tv' && (mem('boss') || tab) === tab) link?.send('state', { ...S, n: Date.now() });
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
    link = mqttLink(room, 'vote', m => acceptVote(votes, app.state, m));
    setInterval(() => { if (app.state.phase === 'ready') { count(); view.draw(); } push(); }, 500);
  } else {
    link = mqttLink(room, 'state', onState);
    setInterval(() => { if (app.open()) view.resend(); }, 2000);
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

if (role === 'phone') { $('live').hidden = false; $('live').textContent = 'Looking for the big screen'; build(); screen(); }
else load(DECISIONS[+mem('cur')!] ? +mem('cur')! : 0);
connect();
