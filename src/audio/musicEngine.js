/**
 * Pure WebAudio Romantic Music-Box + Felt-Piano Waltz Engine.
 * Zero external audio assets needed; optionally plays config.customBgmUrl if provided.
 */

const NOTE_FREQ = {
  D3: 146.83, E3: 164.81, Fs3: 185.00, G3: 196.00, A3: 220.00, B3: 246.94,
  Cs4: 277.18, D4: 293.66, E4: 329.63, Fs4: 369.99, G4: 392.00, A4: 440.00, B4: 493.88,
  Cs5: 554.37, D5: 587.33, E5: 659.25, Fs5: 739.99, G5: 783.99, A5: 880.00, B5: 987.77,
  Cs6: 1108.73, D6: 1174.66, E6: 1318.51, Fs6: 1479.98,
};

// 16-bar 3/4 romantic D-major waltz (each bar = 3 beats = 6 eighth-note steps)
// Progression: D | F#m | G | A7 | Bm | G | Em7 | A7 (x2 with tender high-register variation)
const WALTZ_BARS = [
  { bass: 'D3', chord: ['A3', 'D4', 'Fs4'], mel: [['Fs5', 0], ['A5', 2], ['D6', 4]] },
  { bass: 'Fs3', chord: ['A3', 'Cs4', 'Fs4'], mel: [['Cs6', 0], ['B5', 3], ['A5', 4]] },
  { bass: 'G3', chord: ['B3', 'D4', 'G4'], mel: [['B5', 0], ['G5', 2], ['D5', 4]] },
  { bass: 'A3', chord: ['Cs4', 'E4', 'G4'], mel: [['E5', 0], ['A5', 3]] },
  { bass: 'B3', chord: ['D4', 'Fs4', 'B4'], mel: [['D6', 0], ['Cs6', 2], ['B5', 4]] },
  { bass: 'G3', chord: ['B3', 'D4', 'G4'], mel: [['A5', 0], ['G5', 2], ['Fs5', 4]] },
  { bass: 'E3', chord: ['B3', 'D4', 'G4'], mel: [['G5', 0], ['Fs5', 2], ['E5', 4]] },
  { bass: 'A3', chord: ['Cs4', 'E4', 'A4'], mel: [['E5', 0], ['Fs5', 3], ['G5', 5]] },

  { bass: 'D3', chord: ['A3', 'D4', 'Fs4'], mel: [['A5', 0], ['D6', 2], ['Fs6', 4]] },
  { bass: 'Fs3', chord: ['Cs4', 'Fs4', 'A4'], mel: [['E6', 0], ['D6', 2], ['Cs6', 4]] },
  { bass: 'G3', chord: ['B3', 'D4', 'G4'], mel: [['D6', 0], ['B5', 2], ['G5', 4]] },
  { bass: 'A3', chord: ['Cs4', 'E4', 'G4'], mel: [['A5', 0], ['G5', 3], ['E5', 5]] },
  { bass: 'B3', chord: ['D4', 'Fs4', 'B4'], mel: [['Fs5', 0], ['B5', 2], ['D6', 4]] },
  { bass: 'G3', chord: ['B3', 'D4', 'G4'], mel: [['B5', 0], ['A5', 2], ['G5', 4]] },
  { bass: 'A3', chord: ['Cs4', 'E4', 'G4'], mel: [['Fs5', 0], ['E5', 2], ['Cs5', 4]] },
  { bass: 'D3', chord: ['A3', 'D4', 'Fs4'], mel: [['D5', 0], ['A5', 2], ['D6', 4]] },
];

export class MusicEngine {
  constructor(customBgmUrl = '') {
    this.customBgmUrl = customBgmUrl || '';
    this.ctx = null;
    this.masterGain = null;
    this.delaySend = null;
    this.muted = false;
    this.started = false;
    this.mode = 'prelude'; // 'prelude' | 'full'
    this.customAudio = null;

    this._timer = null;
    this._nextStepTime = 0;
    this._stepIndex = 0;
    this._sparkleStep = 0;

    this._onVisibility = () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.ctx.suspend().catch(() => {});
        if (this.customAudio) this.customAudio.pause();
      } else if (!this.muted && this.started) {
        this.ctx.resume().catch(() => {});
        if (this.customAudio) this.customAudio.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  _initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0.0001 : 0.72;
    master.connect(comp);

    // Gentle stereo cross-delay shimmer for crystalline music-box ambience
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.26;
    delayR.delayTime.value = 0.38;

    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.26;
    fbR.gain.value = 0.24;

    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 3100;

    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.32;

    const send = ctx.createGain();
    send.gain.value = 1.0;
    send.connect(damp);
    damp.connect(delayL);
    damp.connect(delayR);
    delayL.connect(fbL);
    fbL.connect(delayR);
    delayR.connect(fbR);
    fbR.connect(delayL);
    delayL.connect(wetGain);
    delayR.connect(wetGain);
    wetGain.connect(master);

    this.ctx = ctx;
    this.masterGain = master;
    this.delaySend = send;
  }

  unlockAndStart(startMuted = false) {
    this._initContext();
    this.muted = startMuted;
    this.started = true;

    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.72, now, 0.08);
    }

    if (this.customBgmUrl) {
      if (!this.customAudio) {
        this.customAudio = new Audio(this.customBgmUrl);
        this.customAudio.loop = true;
        this.customAudio.crossOrigin = 'anonymous';
      }
      this.customAudio.volume = this.muted ? 0 : 0.65;
      if (!this.muted) this.customAudio.play().catch(() => {});
      return;
    }

    if (!this._timer && this.ctx) {
      this._nextStepTime = this.ctx.currentTime + 0.08;
      this._stepIndex = 0;
      this._timer = window.setInterval(() => this._schedule(), 60);
    }
  }

  setMode(mode) {
    this.mode = mode === 'full' ? 'full' : 'prelude';
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.muted ? 0.0001 : 0.72, now, 0.08);
      if (!this.muted && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    if (this.customAudio) {
      this.customAudio.volume = this.muted ? 0 : 0.65;
      if (this.muted) this.customAudio.pause();
      else if (this.started) this.customAudio.play().catch(() => {});
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _playMusicBoxNote(freq, time, velocity = 0.24, decay = 1.65) {
    if (!this.ctx || !freq) return;
    const ctx = this.ctx;

    // Pure crystalline fundamental
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    // Metallic plucked music-box tine inharmonic transient (2.76x)
    const tine = ctx.createOscillator();
    tine.type = 'triangle';
    tine.frequency.setValueAtTime(freq * 2.756, time);

    const gFund = ctx.createGain();
    gFund.gain.setValueAtTime(0.0001, time);
    gFund.gain.linearRampToValueAtTime(velocity, time + 0.009);
    gFund.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    const gTine = ctx.createGain();
    gTine.gain.setValueAtTime(0.0001, time);
    gTine.gain.linearRampToValueAtTime(velocity * 0.28, time + 0.004);
    gTine.gain.exponentialRampToValueAtTime(0.0001, time + 0.075);

    osc.connect(gFund);
    tine.connect(gTine);
    gFund.connect(this.masterGain);
    gFund.connect(this.delaySend);
    gTine.connect(this.masterGain);

    osc.start(time);
    tine.start(time);
    osc.stop(time + decay + 0.05);
    tine.stop(time + 0.1);
  }

  _playFeltPianoNote(freq, time, velocity = 0.13, decay = 2.1) {
    if (!this.ctx || !freq) return;
    const ctx = this.ctx;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.0018, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(velocity, time + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    gain.connect(this.delaySend);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + decay + 0.06);
    osc2.stop(time + decay + 0.06);
  }

  _schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const eighthDur = 60 / 96 / 2; // 96 BPM 3/4 waltz => 0.3125s per eighth step
    const horizon = this.ctx.currentTime + 0.18;

    while (this._nextStepTime < horizon) {
      const barIdx = Math.floor(this._stepIndex / 6) % WALTZ_BARS.length;
      const sub = this._stepIndex % 6; // 0..5 (3 beats of 2 eighths)
      const bar = WALTZ_BARS[barIdx];
      const t = this._nextStepTime;

      // Melody tines
      for (let i = 0; i < bar.mel.length; i++) {
        const [note, step] = bar.mel[i];
        if (step === sub) {
          const vel = this.mode === 'full' ? 0.21 : 0.13;
          this._playMusicBoxNote(NOTE_FREQ[note], t, vel, this.mode === 'full' ? 1.85 : 1.5);
        }
      }

      // Warm waltz bass & chords unlocked in 'full' mode (and sparse beat-1 root in prelude)
      if (sub === 0) {
        this._playFeltPianoNote(
          NOTE_FREQ[bar.bass],
          t,
          this.mode === 'full' ? 0.15 : 0.075,
          2.2,
        );
      } else if (this.mode === 'full' && (sub === 2 || sub === 4)) {
        const chordVel = sub === 2 ? 0.07 : 0.055;
        bar.chord.forEach((n, idx) => {
          this._playFeltPianoNote(NOTE_FREQ[n], t + idx * 0.014, chordVel, 1.35);
        });
      }

      this._nextStepTime += eighthDur;
      this._stepIndex++;
    }
  }

  // ---- Interactive Sound Effects ----

  playWindKey() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 7 crisp brass ratchet clicks
    for (let i = 0; i < 7; i++) {
      const t = now + i * 0.088;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1400 + i * 90, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.025);

      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2100;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);

      osc.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.04);
    }

    // Warm ascending D-major music-box harp arpeggio
    const arp = ['D5', 'Fs5', 'A5', 'D6', 'Fs6'];
    arp.forEach((n, idx) => {
      this._playMusicBoxNote(NOTE_FREQ[n], now + 0.36 + idx * 0.085, 0.22, 1.9);
    });
  }

  playDomeBloom() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const shimmer = ['A4', 'D5', 'E5', 'Fs5', 'A5', 'Cs6', 'D6', 'E6', 'Fs6'];
    shimmer.forEach((n, idx) => {
      this._playMusicBoxNote(NOTE_FREQ[n], now + idx * 0.07, 0.19, 2.3);
    });
    ['D3', 'A3', 'Fs4', 'D5'].forEach((n, idx) => {
      this._playFeltPianoNote(NOTE_FREQ[n], now + 0.12 + idx * 0.03, 0.11, 2.9);
    });
  }

  playSparkle() {
    if (!this.ctx || this.muted) return;
    const pent = ['D5', 'E5', 'Fs5', 'A5', 'B5', 'D6', 'E6', 'Fs6'];
    const note = pent[this._sparkleStep % pent.length];
    this._sparkleStep++;
    this._playMusicBoxNote(NOTE_FREQ[note], this.ctx.currentTime, 0.16, 1.15);
  }

  playFireworkPop() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Warm distant low puff
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // Twinkling high sparkle chime cluster
    const sparkles = ['A5', 'D6', 'E6', 'Fs6'];
    sparkles.forEach((n, idx) => {
      this._playMusicBoxNote(NOTE_FREQ[n], now + 0.04 + idx * 0.055, 0.09, 0.9);
    });
  }

  playCelebrationChord() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    ['D3', 'A3', 'Fs4', 'Cs5', 'E5'].forEach((n, idx) => {
      this._playFeltPianoNote(NOTE_FREQ[n], now + idx * 0.04, 0.13, 3.6);
    });
    ['D5', 'Fs5', 'A5', 'Cs6', 'D6', 'Fs6'].forEach((n, idx) => {
      this._playMusicBoxNote(NOTE_FREQ[n], now + 0.08 + idx * 0.09, 0.22, 2.7);
    });
  }
}
