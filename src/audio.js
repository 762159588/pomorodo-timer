/**
 * Web Audio API completion sound generator.
 * Three-note ascending chime — no external audio files needed.
 */

let audioContext = null;

function getAudioContext() {
  if (!audioContext) {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
  }
  // Resume if suspended (autoplay policy)
  if (audioContext.state === 'suspended') {
    audioContext.resume();
  }
  return audioContext;
}

function playTone(ctx, frequency, startTime, duration) {
  const oscillator = ctx.createOscillator();
  const gainNode = ctx.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, startTime);

  // Envelope: quick attack, sustain, quick release
  const attackTime = 0.01;
  const releaseTime = 0.08;
  gainNode.gain.setValueAtTime(0, startTime);
  gainNode.gain.linearRampToValueAtTime(0.3, startTime + attackTime);
  gainNode.gain.setValueAtTime(0.3, startTime + duration - releaseTime);
  gainNode.gain.linearRampToValueAtTime(0, startTime + duration);

  oscillator.connect(gainNode);
  gainNode.connect(ctx.destination);

  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
}

export function playCompletionSound() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    const noteDuration = 0.18;
    const gap = 0.06;

    // Ascending chime: C5 → E5 → G5
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      playTone(ctx, freq, now + i * (noteDuration + gap), noteDuration);
    });
  } catch (e) {
    // Silently fail if Web Audio is unavailable
    console.warn('Cannot play completion sound:', e.message);
  }
}

export function playStartSound() {
  try {
    const ctx = getAudioContext();
    const now = ctx.currentTime;
    // Single short beep — C5
    playTone(ctx, 523.25, now, 0.12);
  } catch (e) {
    console.warn('Cannot play start sound:', e.message);
  }
}
