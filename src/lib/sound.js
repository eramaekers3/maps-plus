// Turn alerts that don't stop your music.
//
// On iPhone, any spoken prompt from a web app (speechSynthesis) pauses or ducks whatever else is
// playing, and there's no setting to stop that. Short tones played through Web Audio with the
// page's audio session set to "ambient" mix over your music instead, so chimes are the default
// and spoken directions are opt-in.

import { isNative, tell } from './native.js';

let ctx = null;

function ambient() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch {
    /* not supported */
  }
}

/** Call from a tap (like Go) so the phone allows sound later. */
export function unlockSound() {
  if (isNative) return; // the iPhone app plays every sound itself
  ambient();
  try {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    // Safari only talks later if it was first asked to during a tap.
    if ('speechSynthesis' in window) {
      const hi = new SpeechSynthesisUtterance(' ');
      hi.volume = 0;
      speechSynthesis.speak(hi);
    }
    // A silent blip finishes the unlock on iOS.
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.value = 0;
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.01);
  } catch {
    /* no audio */
  }
}

function tone(freq, at, len, vol = 0.22) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + len + 0.02);
}

/** While driving: keep the sound ready so an alert plays the instant it's due (iPhone suspends
 * idle audio, and waking it takes a moment). Cheap to call often. */
export function keepSoundReady() {
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
}

/**
 *   'soon'    turn coming up (two soft rising notes)
 *   'now'     turn here (one clear note)
 *   'alert'   faster route or weather ahead (three notes)
 *   'arrive'  you're there
 */
export function chime(kind = 'soon') {
  if (isNative) return void tell('sound.chime', { kind });
  if (!ctx) return;
  ambient();
  if (ctx.state === 'suspended') ctx.resume();
  const t = ctx.currentTime + 0.005;
  if (kind === 'now') tone(1046.5, t, 0.35);
  else if (kind === 'alert') [784, 988, 1175].forEach((f, i) => tone(f, t + i * 0.13, 0.3, 0.2));
  else if (kind === 'arrive') [784, 1046.5, 1318.5].forEach((f, i) => tone(f, t + i * 0.16, 0.45, 0.2));
  else [784, 1046.5].forEach((f, i) => tone(f, t + i * 0.14, 0.28, 0.18));
}

/** Stop talking right now. */
export function hush() {
  if (isNative) return void tell('sound.stop');
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}

/** Spoken prompt (pauses other audio on iPhone, so only when the person picks Voice). */
export function speak(text, wait) {
  // The iPhone app turns your music down while it talks instead of stopping it.
  if (isNative) return void tell('sound.speak', wait ? { text, wait } : { text });
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
