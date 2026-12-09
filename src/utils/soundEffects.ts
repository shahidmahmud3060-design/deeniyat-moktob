let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Plays a pleasant, warm crystalline chime (ascending major chord arpeggio)
 * whenever an account entry or record is successfully saved.
 */
export function playSuccessChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    // Warm ascending C5 -> E5 -> G5 -> C6 chime
    const notes = [
      { freq: 523.25, delay: 0.0, duration: 0.28, gain: 0.14 },
      { freq: 659.25, delay: 0.07, duration: 0.3, gain: 0.14 },
      { freq: 783.99, delay: 0.14, duration: 0.34, gain: 0.15 },
      { freq: 1046.5, delay: 0.21, duration: 0.48, gain: 0.18 },
    ];

    notes.forEach(({ freq, delay, duration, gain }) => {
      const start = now + delay;
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const noteGain = ctx.createGain();
      const harmGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, start);

      noteGain.gain.setValueAtTime(0.0001, start);
      noteGain.gain.exponentialRampToValueAtTime(gain, start + 0.015);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      harmGain.gain.setValueAtTime(0.0001, start);
      harmGain.gain.exponentialRampToValueAtTime(gain * 0.22, start + 0.012);
      harmGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.65);

      osc.connect(noteGain);
      harmonic.connect(harmGain);
      noteGain.connect(ctx.destination);
      harmGain.connect(ctx.destination);

      osc.start(start);
      harmonic.start(start);
      osc.stop(start + duration + 0.02);
      harmonic.stop(start + duration + 0.02);
    });
  } catch {
    // Ignore audio context errors silently on restricted devices
  }
}

let lastTapSoundAt = 0;

/**
 * Plays a soft, crisp UI water-drop / marimba tap sound when any button is pressed.
 */
export function playButtonTapSound(): void {
  try {
    const nowMs = Date.now();
    if (nowMs - lastTapSoundAt < 45) return; // debounce accidental rapid double triggers
    lastTapSoundAt = nowMs;

    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.032);

    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.055, now + 0.006);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.065);
  } catch {
    // Ignore audio context errors silently
  }
}
