/* The phone screen: used solo with a simulated crowd, and by phones that joined a TV. One question at a time. */
import { DECISIONS } from './decisions';
import { QUESTIONS, STAKES, START_POINTS, carryOver, payout, percent, placeStake, potentialReturn, roundSeconds, winner, type Bet } from './game';
import { $, all, mem, num, tween } from './dom';
import type { App, Screen } from './main';

export function createPhone(app: App): Screen {
  let pts = +mem('pts')! || START_POINTS, stake = 100;
  let bets: (Bet | null)[] = [null, null];
  /** points paid back per question: 0 not settled yet, -1 settled and lost */
  let paid = [0, 0];
  /** which question is showing: 0, 1, or 2 for "Your bets" */
  let q = 0;
  /** the bets the server has confirmed it has */
  let sent: (Bet | null)[] = [null, null];
  const send = (k: number) => { const b = bets[k]; app.cast(k, b).then(ok => { if (ok && bets[k] === b) sent[k] = b; }); };

  $('tabs').innerHTML = DECISIONS.map((d, i) => `<button data-t="${i}"><b>${d.name}</b><span>${d.kind}</span></button>`).join('');
  $('stakes').innerHTML = '<span>Stake</span>' + STAKES.map(v => `<button data-v="${v}">${v}</button>`).join('');
  $('go').onclick = app.check;
  $('next').onclick = app.nextUp;
  document.addEventListener('click', e => {
    const s = (e.target as HTMLElement).closest('button')?.dataset;
    if (!s) return;
    if (s.t) app.load(+s.t);
    else if (s.v) { stake = +s.v; draw(); }
    else if (s.q) { q = +s.q; draw(); }
    else if (s.i) bet(q, +s.i);
  });

  const wins = (v: number, w: number) => w >= 1 ? `${num(v)} wins ${num(w)}` : `${num(v)} points`;

  function bet(k: number, i: number) {
    if (!app.open()) return;
    const placed = placeStake(pts, bets[k], stake);
    if (!placed.v) { $('warn').textContent = 'No points left. Go back and lower your other bet.'; q = 2; return draw(); }
    pts = placed.pts;
    bets[k] = { i, v: placed.v };
    $('warn').textContent = '';
    navigator.vibrate?.(12);
    send(k);
    q = bets[1 - k] ? 2 : 1 - k;
    draw();
  }

  /** Pay out question k once its winner is known. Only ever once. */
  function pay(k: number) {
    const b = bets[k], w = winner(k, app.state, app.decision());
    if (w == null || paid[k] !== 0) return;
    paid[k] = -1;
    if (b && b.i === w) { paid[k] = payout(b, w, app.state.pool[k]); pts += paid[k]; }
    mem('pts', pts);
  }

  function fresh() {
    pts = carryOver(pts, bets, app.state.phase);
    bets = [null, null]; sent = [null, null]; paid = [0, 0]; q = 0;
  }

  function screen() {
    const S = app.state, ph = S.phase, d = app.decision(), end = ph === 'decide' || ph === 'over';
    const wrong = S.w != null && S.w !== d.won, share = S.w ? 100 - percent(S.heads[1]) : percent(S.heads[1]), novote = ph === 'over' && S.w == null;
    pay(0); pay(1);
    $('var').hidden = end;
    $('go').hidden = ph !== 'ready' || !app.host;
    $('st').hidden = ph === 'ready' && app.host;
    $('st').textContent = ph === 'ready' ? (S.r ? 'Voting is open' : 'Connecting') : ph === 'check' ? 'Bets close in' : 'Bets closed';
    $('sec').hidden = ph !== 'check';
    $('res').hidden = !end;
    $('pay').hidden = ph !== 'over';
    $('more').hidden = app.role === 'phone' || ph !== 'ready';
    $('tvlink').hidden = app.role === 'phone' || ph !== 'ready';
    $('rd').textContent = d.options[d.won];
    $('rpb').className = ph !== 'over' || novote ? 'p' : wrong ? 'dis' : 'agree';
    $('rp').textContent = ph !== 'over' ? 'Counting…' : novote ? 'No votes' : d.options[S.w!];
    $('rs').textContent = ph === 'over' && !novote ? share + '%' : '';
    $('next').hidden = !app.host;
    const staked = bets.reduce((n, b) => n + (b ? b.v : 0), 0), gain = paid.reduce((n, x) => n + Math.max(0, x), 0) - staked;
    const hit = bets.filter((b, k) => b && b.i === winner(k, S, d)).length, placed = bets.filter(Boolean).length;
    $('net').textContent = staked ? (gain > 0 ? '+' : gain < 0 ? '−' : '') + num(Math.abs(gain)) : '0';
    $('why').textContent = !staked ? "You didn't bet on this one"
      : placed === 1 ? (hit ? 'points. You called it right' : 'points. You called it wrong')
      : hit === 2 ? 'points. You called both right' : hit ? 'points. You got one out of two' : 'points. You called both wrong';
    if (end) scrollTo({ top: 0, behavior: 'smooth' });
  }

  function draw() {
    const S = app.state, ph = S.phase, d = app.decision();
    tween($('bal'), pts);
    $('sec').textContent = String(S.left);
    all('#tabs button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === S.cur)));
    all('#stakes button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v! === stake)));
    $('note').textContent = S.t ? 'Real decisions. The crowd is simulated.' : 'Real decisions, real votes.';
    const live = app.open(), shut = ph === 'shut';
    $('wait').hidden = app.host || !!S.r;
    $('ask').hidden = !live || q > 1;
    $('ask').dataset.q = String(q); // changing this slides the next question in
    /* the countdown bar and how many fans are in */
    const fans = Math.max(S.heads[0][0] + S.heads[0][1], S.heads[1][0] + S.heads[1][1]);
    $('pulse').hidden = !(live || shut);
    $('clock').hidden = ph !== 'check';
    $('clock').firstElementChild!.setAttribute('style', `width:${ph === 'check' ? (S.left / roundSeconds(d)) * 100 : 100}%`);
    $('fans').hidden = !fans;
    tween($('fans').querySelector('b')!, fans);
    $('fans').querySelector('span')!.textContent = fans === 1 ? 'fan has voted' : 'fans have voted';
    $('mine').hidden = !(shut || (live && q > 1));
    if (live && q < 2) {
      $('qt').textContent = QUESTIONS[q];
      const mine = bets[q], any = S.heads[q][0] + S.heads[q][1], p = percent(S.heads[q]), v = Math.min(stake, pts + (mine ? mine.v : 0));
      all('#opts button').forEach((b, i) => {
        b.querySelector('span')!.textContent = d.options[i];
        if (any) tween(b.querySelector('b')!, i ? 100 - p : p, n => n + '%'); else b.querySelector('b')!.textContent = '';
        b.style.setProperty('--p', any ? (i ? 100 - p : p) + '%' : '0%');
        b.querySelector('i')!.textContent = v ? wins(v, potentialReturn(S.pool[q], i, v, false) - v) : 'No points left';
        b.setAttribute('aria-pressed', String(!!mine && mine.i === i));
      });
    }
    $('mh').textContent = bets[0] || bets[1] ? 'Your bets' : 'No bets this time';
    all<HTMLButtonElement>('#mine button').forEach((b, k) => {
      const x = bets[k], p = percent(S.heads[k]), [a, c] = b.querySelectorAll('small');
      b.disabled = !live;
      b.hidden = !x && shut;
      a.textContent = QUESTIONS[k];
      b.querySelector('span b')!.textContent = x ? d.options[x.i] : 'No bet yet';
      c.textContent = x ? wins(x.v, potentialReturn(S.pool[k], x.i, x.v, true) - x.v) : 'Tap to bet';
      b.querySelector('em')!.innerHTML = x ? `<b>${x.i ? 100 - p : p}%</b>agree` : '';
    });
  }

  return { fresh, screen, draw, resend: () => bets.forEach((b, k) => b && sent[k] !== b && send(k)) };
}
