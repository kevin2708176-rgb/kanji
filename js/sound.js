// Web Audio API を使ったオフライン効果音エンジン（消音切替対応）
window.SoundFX = (function () {
  let ctx = null;
  let muted = false;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playTone(freq, startTime, duration, type = "sine", volume = 0.22) {
    const audio = ensureContext();
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  function playCorrect() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    // 明るいピンポン音（シ → ミ）
    playTone(987.77, t, 0.14, "sine", 0.24);
    playTone(1318.51, t + 0.11, 0.28, "sine", 0.26);
  }

  function playWrong() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    // やさしめのブブー音
    playTone(220, t, 0.14, "triangle", 0.22);
    playTone(175, t + 0.14, 0.24, "triangle", 0.22);
  }

  function playTap() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    playTone(640, t, 0.05, "sine", 0.1);
  }

  function playTick(urgent = false) {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    playTone(urgent ? 880 : 660, t, 0.06, "sine", urgent ? 0.15 : 0.08);
  }

  function playFinish() {
    const audio = ensureContext();
    if (!audio) return;
    const t = audio.currentTime;
    // 完了ファンファーレ（ド・ミ・ソ・ド！）
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      playTone(f, t + i * 0.11, i === 3 ? 0.45 : 0.16, "triangle", 0.22);
    });
  }

  function setMuted(val) {
    muted = !!val;
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    muted = !muted;
    if (!muted) playTap();
    return muted;
  }

  return {
    playCorrect,
    playWrong,
    playTap,
    playTick,
    playFinish,
    setMuted,
    isMuted,
    toggleMute
  };
})();
