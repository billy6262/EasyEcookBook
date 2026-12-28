let audio: AudioContext | null = null;

/** Browsers only allow sound after a tap, so call this from a click handler. */
export function unlockAlarm() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    audio = null;
  }
}

export function playAlarm() {
  navigator.vibrate?.([200, 100, 200]);
  if (audio?.state !== "running") return;
  for (const offset of [0, 0.25, 0.5]) {
    const at = audio.currentTime + offset;
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.3, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.2);
  }
}
