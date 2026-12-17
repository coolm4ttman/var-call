/* The clip: Sky Sports' own video in YouTube's official embedded player, looped over the incident.
   Nothing is downloaded or re-hosted. The timings below each fix something that broke before, so change them with care. */
import { $, all } from './dom';

declare const YT: any;

/** Each clip starts this many seconds early, behind the black FANVAR cover, so it is already moving when the cover lifts */
const LEAD = 1;
/** The cover lifts after this much continuous play. Short, so it only shows for an instant;
    YouTube's title can be glimpsed as it lifts. Raise both numbers (5.2 and 4800 hid it completely) to hide that again. */
const LIFT_MS = 500;
/** Wait this long before loading another video, so skipping quickly only loads the last one */
const LOAD_DELAY_MS = 250;
/** If the VAR screen is still down after this long, load the video again */
const RETRY_MS = 11000;
/** Loop this long before the end of the clip, so end cards never show */
const LOOP_EARLY = .25;

export interface Player {
  /** Play this part of the current decision's video. again = restart it even if it is already playing. */
  show(segment: [number, number], again?: boolean): void;
  sound(on: boolean): void;
}

/** blocked = don't try to play (file:// or a preview frame). currentId = the video the app wants right now. */
/** Turn YouTube's subtitles off, however the viewer's own YouTube settings have them */
function noSubtitles(p: any) {
  try { p.unloadModule?.('captions'); p.unloadModule?.('cc'); p.setOption?.('captions', 'track', {}); } catch { /* not loaded yet */ }
}

export function createPlayer(blocked: boolean, currentId: () => string): Player {
  let P: any = null, seg: [number, number] | null = null, pready = false;
  let up = 0, ld = 0, hung = 0, still = 0;

  const wipe = (on: boolean) => $('wipe').classList.toggle('off', !on);
  const from = () => Math.max(0, seg![0] - LEAD);
  const reload = () => {
    wipe(true); up = 0; hung = performance.now(); clearTimeout(ld);
    ld = window.setTimeout(() => { if (pready) P.loadVideoById({ videoId: P._v, startSeconds: from() }); }, LOAD_DELAY_MS);
  };
  const jump = () => {
    if (P.getPlayerState() !== 1) return reload();
    wipe(true); up = 0; hung = performance.now(); P.seekTo(from(), true); P.playVideo();
  };

  function fallback() {
    blocked = true; $('wipe').classList.add('off'); $('shot').querySelector('iframe,#clip')?.remove(); P = null; $('yt').hidden = false;
  }

  function sound(on: boolean) {
    if (pready) on ? P.unMute() : P.mute();
    all('.snd').forEach(b => {
      const label = on ? 'Sound off' : 'Sound on';
      if (b.id === 'mute') b.setAttribute('aria-label', label); else b.textContent = label; // the phone's button is an icon
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function show(s: [number, number], again?: boolean) {
    const id = currentId();
    $('yt').hidden = !blocked;
    if (blocked) return wipe(false);
    const same = P && P._v === id;
    seg = s;
    if (!P) {
      const c = document.createElement('div'); c.id = 'clip'; $('shot').append(c);
      const go = () => {
        P = new YT.Player('clip', {
          videoId: id,
          playerVars: { start: Math.floor(from()), autoplay: 1, mute: 1, playsinline: 1, cc_load_policy: 0, rel: 0, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3 },
          events: {
            onReady(e: any) {
              pready = true; hung = performance.now(); e.target.mute();
              const now = currentId();
              if (P._v !== now) { P._v = now; P.loadVideoById({ videoId: now, startSeconds: from() }); } else e.target.playVideo();
            },
            onStateChange(e: any) { if (e.data === 1) noSubtitles(e.target); },
            onApiChange(e: any) { noSubtitles(e.target); }, // fires when YouTube's captions module loads, which can be after play starts
            onError: fallback,
          },
        });
        P._v = id;
      };
      if ((self as any).YT?.Player) go();
      else {
        (self as any).onYouTubeIframeAPIReady = go;
        const t = document.createElement('script'); t.src = 'https://www.youtube.com/iframe_api'; t.onerror = fallback; document.head.append(t);
      }
      P = { _v: id };
      return;
    }
    if (!pready) return;
    if (!same) { P._v = id; reload(); } else if (again) jump();
  }

  /* Lift the VAR screen once the clip has played steadily, loop before the end, and retry a clip that never starts */
  setInterval(() => {
    if (!pready || !P?.getCurrentTime || !seg) return;
    const t = P.getCurrentTime(), now = performance.now(), ps = P.getPlayerState(), hid = !$('wipe').classList.contains('off');
    if (ps === 2 || (ps !== 1 && hid)) up = 0; else if (!up) up = now;
    if (hid && now - hung > RETRY_MS) return reload();
    if (t >= seg[1] - LOOP_EARLY && P.getVideoData?.().video_id === P._v) jump();
    else if (up && t >= seg[0] - .3 && now - up > LIFT_MS) wipe(false);
    else if (!up) wipe(true);
  }, 150);

  /* Never leave it paused: if the browser stops it for having sound, carry on muted */
  setInterval(() => {
    const st = pready && P?.getPlayerState?.();
    still = st === 2 || st === 0 || st === 5 || st === -1 ? still + 1 : 0;
    if (still >= 2) { still = 0; P.mute(); sound(false); P.playVideo(); }
  }, 400);

  return { show, sound };
}
