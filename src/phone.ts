/* The phone screen: used solo with a simulated crowd, and by phones that joined a TV. One tap to vote. */
import { DECISIONS } from './decisions';
import { percent, roundSeconds } from './game';
import { $, all, tween } from './dom';
import type { App, Screen } from './main';

export function createPhone(app: App): Screen {
  /** this fan's vote in the current round: 0, 1 or none yet */
  let mine: number | null = null;
  /** the vote the server has confirmed it has */
  let sent: number | null = null;
  const send = () => { const i = mine!; app.cast(i).then(ok => { if (ok && mine === i) sent = i; }); };

  $('tabs').innerHTML = DECISIONS.map((d, i) => `<button data-t="${i}"><b>${d.name}</b><span>${d.kind}</span></button>`).join('');
  $('go').onclick = app.check;
  $('next').onclick = app.nextUp;
  document.addEventListener('click', e => {
    const s = (e.target as HTMLElement).closest('button')?.dataset;
    if (s?.t) app.load(+s.t);
    else if (s?.i) vote(+s.i);
  });

  /** Vote, or change your mind. Allowed until the check closes. */
  function vote(i: number) {
    if (!app.open() || mine === i) return;
    mine = i;
    navigator.vibrate?.(12);
    send();
    draw();
  }

  function fresh() { mine = sent = null; }

  function screen() {
    const S = app.state, ph = S.phase, d = app.decision(), end = ph === 'decide' || ph === 'over';
    const wrong = S.w != null && S.w !== d.won, share = S.w ? 100 - percent(S.heads) : percent(S.heads), novote = ph === 'over' && S.w == null;
    $('var').hidden = end;
    $('go').hidden = ph !== 'ready' || !app.host;
    $('st').hidden = ph === 'ready' && app.host;
    $('st').textContent = ph === 'ready' ? (S.r ? 'Voting is open' : 'Connecting') : ph === 'check' ? 'Voting closes in' : 'Voting closed';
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
    /* how this fan's call compares with the other fans and with VAR */
    $('net').textContent = mine == null ? 'No vote from you' : mine === S.w ? 'You’re with the fans' : 'You went against the fans';
    $('why').textContent = mine == null ? 'Vote on the next one' : `You said ${d.options[mine]}. ${mine === d.won ? 'VAR agreed with you' : 'VAR went the other way'}`;
    if (end) scrollTo({ top: 0, behavior: 'smooth' });
  }

  function draw() {
    const S = app.state, ph = S.phase, d = app.decision();
    $('sec').textContent = String(S.left);
    all('#tabs button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === S.cur)));
    $('note').textContent = S.t ? 'Real decisions. The crowd is simulated.' : 'Real decisions, real votes.';
    const live = app.open(), shut = ph === 'shut', fans = S.heads[0] + S.heads[1], p = percent(S.heads);
    $('wait').hidden = app.host || !!S.r;
    $('ask').hidden = !(live || shut);
    /* the countdown bar and how many fans are in */
    $('pulse').hidden = !(live || shut);
    $('clock').hidden = ph !== 'check';
    $('clock').firstElementChild!.setAttribute('style', `width:${ph === 'check' ? (S.left / roundSeconds(d)) * 100 : 100}%`);
    $('fans').hidden = !fans;
    tween($('fans').querySelector('b')!, fans);
    $('fans').querySelector('span')!.textContent = fans === 1 ? 'fan has voted' : 'fans have voted';
    all<HTMLButtonElement>('#opts button').forEach((b, i) => {
      const share = i ? 100 - p : p;
      b.querySelector('span')!.textContent = d.options[i];
      if (fans) tween(b.querySelector('b')!, share, n => n + '%'); else b.querySelector('b')!.textContent = '';
      b.style.setProperty('--p', fans ? share + '%' : '0%');
      b.setAttribute('aria-pressed', String(mine === i));
      b.disabled = !live;
    });
    $('you').textContent = mine == null ? (live ? 'Tap to vote' : 'You didn’t vote')
      : `You said ${d.options[mine]}` + (live ? '. Tap the other to change your mind' : '');
  }

  return { fresh, screen, draw, resend: () => { if (mine != null && sent !== mine) send(); } };
}
