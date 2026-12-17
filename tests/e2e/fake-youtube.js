/* Stands in for https://www.youtube.com/iframe_api in the end-to-end tests.
   It keeps time like a real player so the VAR screen, looping and retry logic all run,
   but it can't prove that real clips play. window.__yt records what the app asked for. */
(() => {
  const log = (window.__yt = { loads: [], seeks: [], player: null });
  class Player {
    constructor(id, o) {
      const frame = document.createElement('iframe');
      frame.id = id;
      document.getElementById(id).replaceWith(frame);
      Object.assign(this, { o, state: -1, t: o.playerVars.start || 0, v: o.videoId, muted: false, at: performance.now() });
      log.player = this;
      log.loads.push(o.videoId);
      setTimeout(() => o.events.onReady({ target: this }), 50);
    }
    _tick() { const now = performance.now(); if (this.state === 1) this.t += (now - this.at) / 1000; this.at = now; }
    _set(s) { this._tick(); this.state = s; this.o.events.onStateChange?.({ data: s, target: this }); }
    mute() { this.muted = true; }
    /* Set window.__ytPauseOnUnmute to act like a browser that pauses a video when it gets sound */
    unMute() { this.muted = false; if (window.__ytPauseOnUnmute) this._set(2); }
    playVideo() { if (this.muted || !window.__ytPauseOnUnmute) this._set(1); }
    loadVideoById({ videoId, startSeconds }) {
      log.loads.push(videoId);
      this.v = videoId; this.t = startSeconds; this._set(3);
      if (window.__ytHang > 0) return void window.__ytHang--; // set window.__ytHang = 1 to make the next load buffer forever
      setTimeout(() => { if (this.v === videoId) this._set(1); }, 100);
    }
    seekTo(t) { this._tick(); log.seeks.push(t); this.t = t; }
    getCurrentTime() { this._tick(); return this.t; }
    getPlayerState() { return this.state; }
    getVideoData() { return { video_id: this.v }; }
    isMuted() { return this.muted; }
    unloadModule() {}
    setOption() {}
  }
  window.YT = { Player };
  window.onYouTubeIframeAPIReady?.();
})();
