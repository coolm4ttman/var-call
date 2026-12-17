/* The big screen: clip, QR code, live percentages, result */
import qrcode from 'qrcode-generator';
import { percent } from './game';
import { $, all, num, tween } from './dom';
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
    const wrong = S.w != null && S.w !== d.won, novote = ph === 'over' && S.w == null, bars = ph === 'over' && !novote;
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
    /* once it's over, what fans say is shown as the same bars as the live vote, with the losing side faded */
    $('tp').textContent = ph !== 'over' ? 'Counting…' : 'No votes';
    $('tp').hidden = bars;
    $('tbars').hidden = $('tsub').hidden = !bars;
    all('#tbars .line').forEach((l, i) => l.classList.toggle('lost', i !== S.w));
    $('verdict').textContent = ph !== 'over' || novote ? '' : wrong ? 'Fans say VAR got it wrong' : 'Fans back VAR';
    $('tgo').hidden = ph !== 'ready' && ph !== 'over';
    $('tgo').textContent = ph === 'over' ? 'Next decision' : 'Start the check';
    $('tnext').hidden = ph === 'over';
  }

  function draw() {
    const S = app.state, d = app.decision(), n = S.heads[0] + S.heads[1], p = percent(S.heads);
    const count = (x: number) => `${num(x)} ${x === 1 ? 'vote' : 'votes'}`, votes = count(n);
    all('.line').forEach((l, k) => {
      const i = k % 2, v = n ? (i ? 100 - p : p) : 0; // two lines in the live vote, two in the result
      l.querySelector('span')!.textContent = d.options[i];
      tween(l.querySelector('b')!, v, x => x + '%');
      l.querySelector<HTMLElement>('.bar i')!.style.width = v + '%';
    });
    tween($('sub'), n, count);
    tween($('tsub'), n, count);
    $('tsec').textContent = String(S.left);
    if (S.phase === 'ready') $('tst').textContent = n ? votes + ' in' : 'Up next';
    /* real fans in the room, so one phone's vote shows up even among a big simulated crowd */
    const here = S.here || 0, el = $('here'), text = `${num(here)} in this room`;
    el.hidden = !S.t || !here;
    if (el.textContent !== text) { el.textContent = text; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }

  return { fresh() {}, screen, draw, resend() {} };
}
