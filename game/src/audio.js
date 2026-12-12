// Gentle synthesized chimes: no audio files, just oscillators shaped like
// struck glass. Pollen climbs a pentatonic scale, nectar sparkles higher
// with each combo, walls answer with a soft wooden thud.

const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export function createAudio() {
  let ctx = null;
  let muted = false;
  const ensure = () => {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
  const tone = (freq, { type = 'sine', dur = 0.35, gain = 0.16, delay = 0, slide = 0 } = {}) => {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  };
  return {
    get muted() { return muted; },
    toggleMute() { muted = !muted; return muted; },
    unlock() { ensure(); },
    /** React to a drained run event. */
    play(event) {
      switch (event.type) {
        case 'pollen': tone(PENTA[Math.min(event.count + 1, PENTA.length - 1)]); break;
        case 'nectar': tone(PENTA[Math.min(3 + event.combo, PENTA.length - 1)], { type: 'triangle', dur: 0.5 }); break;
        case 'wall': tone(140, { type: 'triangle', dur: 0.09, gain: 0.07, slide: -50 }); break;
        case 'hive-locked': tone(220, { type: 'triangle', dur: 0.22, gain: 0.1 }); tone(220, { delay: 0.16, type: 'triangle', dur: 0.22, gain: 0.1 }); break;
        case 'hive-open': [0, 2, 4].forEach((n, i) => tone(PENTA[n + 2], { delay: i * 0.09 })); break;
        case 'jump': tone(440, { type: 'sine', dur: 0.4, slide: 660 }); break;
        case 'hint': tone(987.77, { type: 'triangle', dur: 0.45, gain: 0.1 }); break;
        case 'win': [0, 1, 2, 3, 4, 5].forEach((n, i) => tone(PENTA[n], { delay: i * 0.11, dur: 0.6 })); break;
        case 'ghost-wins': [4, 3, 2, 1].forEach((n, i) => tone(PENTA[n], { delay: i * 0.14, type: 'triangle' })); break;
      }
    },
  };
}
