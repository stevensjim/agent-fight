import { create } from 'zustand'
import { persist } from 'zustand/middleware'

type Preferences = { sound: boolean; reduced: boolean; quality: number; selected: string; arena: number }
export const usePrefs = create<Preferences>()(
  persist<Preferences>(
    () => ({
      sound: true,
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      quality: innerWidth < 800 ? 1 : 2,
      selected: '',
      arena: 0,
    }),
    { name: 'af-prefs' },
  ),
)

let audio: AudioContext | undefined
export function unlockAudio() {
  if (!window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
}
export function sound(kind: 'ui' | 'hit' | 'bell', position = 0) {
  if (!audio || !usePrefs.getState().sound) return
  const ctx = audio,
    t = ctx.currentTime
  const tone = ctx.createOscillator(),
    volume = ctx.createGain(),
    pan = ctx.createStereoPanner()
  pan.pan.value = Math.min(1, Math.max(-1, position / 5.5))
  const length = kind === 'bell' ? 1.15 : kind === 'hit' ? 0.18 : 0.08
  tone.type = kind === 'hit' ? 'triangle' : 'sine'
  tone.frequency.setValueAtTime(kind === 'hit' ? 205 : kind === 'bell' ? 880 : 440, t)
  tone.frequency.exponentialRampToValueAtTime(
    kind === 'hit' ? 36 : kind === 'bell' ? 877 : 740,
    t + length,
  )
  volume.gain.setValueAtTime(kind === 'hit' ? 0.32 : 0.065, t)
  volume.gain.exponentialRampToValueAtTime(0.0001, t + length)
  tone.connect(volume).connect(pan).connect(ctx.destination)
  tone.start(t)
  tone.stop(t + length)
}
