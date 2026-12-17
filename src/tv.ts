/* The big screen: clip, QR code, live percentages, result */
import qrcode from 'qrcode-generator';
import { percent } from './game';
import { $, all, num } from './dom';
import type { App, Screen } from './main';

export function createTv(app: App): Screen {
  document.body.classList.add('tv');
  $('slot').append($('shot'));
  $('tcrowd').setAttribute('aria-pressed', String(app.test));

  $('tgo').onclick = app.main;
  $('tnext').onclick = app.nextUp;
  $('tcrowd').onclick = app.toggleCrowd;
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {});
  addEventListener('keydown', e => {
    if ((e.target as HTMLElement).closest?.('button')) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); app.main(); }
  });

  /* Hide the controls after 5 seconds without a move */
  let z = 0;
  const wake = () => { document.body.classList.remove('idle'); clearTimeout(z); z = window.setTimeout(() => document.body.classList.add('idle'), 5000); };
  ['mousemove', 'pointerdown', 'keydown'].forEach(x => addEventListener(x, wake));
  wake();

  /* Phones join by scanning this */
  if (app.inClaude) {
    $('qr').hidden = true; $('jh').textContent = 'Preview'; $('jp').textContent = 'Phones can join once this page is on your own link.';
  } else {
    const q = qrcode(0, 'M');
    q.addData(location.href.split('#')[0] + '#room-' + app.room);
    q.make();
    $('qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
  }

  function screen() {
    const S = app.state, ph = S.phase, d = app.decision(), end = ph === 'decide' || ph === 'over';
    const wrong = S.w != null && S.w !== d.won, share = S.w ? 100 - percent(S.heads[1]) : percent(S.heads[1]), novote = ph === 'over' && S.w == null;
    document.body.classList.toggle('end', end);
    $(ph === 'ready' ? 'R' : 'base').append($('join'));
    $('join').hidden = end || ph === 'shut';
    $('row').hidden = end;
    $('tsec').hidden = ph !== 'check';
    $('tst').hidden = ph === 'check';
    $('tst').textContent = ph === 'ready' ? 'Up next' : 'Closed';
    $('vote').hidden = end || ph === 'ready';
    $('tres').hidden = !end;
    $('td').textContent = d.options[d.won];
    $('tpb').className = ph !== 'over' || novote ? 'p' : wrong ? 'dis' : 'agree';
    $('tp').textContent = ph !== 'over' ? 'Counting…' : novote ? 'No votes' : d.options[S.w!];
    $('ts').textContent = ph === 'over' && !novote ? share + '%' : '';
    $('verdict').textContent = ph !== 'over' || novote ? '' : wrong ? 'Fans say VAR got it wrong' : 'Fans back VAR';
    $('tgo').hidden = ph !== 'ready' && ph !== 'over';
    $('tgo').textContent = ph === 'over' ? 'Next decision' : 'Start the check';
    $('tnext').hidden = ph === 'over';
  }

  function draw() {
    const S = app.state, d = app.decision(), n = S.heads[1][0] + S.heads[1][1], p = percent(S.heads[1]);
    const votes = `${num(n)} ${n === 1 ? 'vote' : 'votes'}`;
    all('.line').forEach((l, i) => {
      const v = n ? (i ? 100 - p : p) : 0;
      l.querySelector('span')!.textContent = d.options[i];
      l.querySelector('b')!.textContent = v + '%';
      l.querySelector<HTMLElement>('.bar i')!.style.width = v + '%';
    });
    $('sub').textContent = votes;
    $('tsec').textContent = String(S.left);
    if (S.phase === 'ready') $('tst').textContent = n ? votes + ' in' : 'Up next';
    $('foot').textContent = S.t ? 'Includes a simulated test crowd' : '';
  }

  return { fresh() {}, screen, draw, resend() {} };
}
