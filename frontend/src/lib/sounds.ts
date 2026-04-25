/**
 * Notification sounds using Web Audio API — no external files needed.
 */

let audioCtx: AudioContext | null = null

function getCtx(): AudioContext {
  if (!audioCtx) audioCtx = new AudioContext()
  return audioCtx
}

/** Short "ding" for new chat message */
export function playMessageSound() {
  try {
    const ctx = getCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, ctx.currentTime)        // A5
    osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.08) // ~C#6

    gain.gain.setValueAtTime(0.15, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25)

    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + 0.25)
  } catch { /* ignore if audio blocked */ }
}

/** Soft triple-chime for new direct message */
export function playDMSound() {
  try {
    const ctx = getCtx()
    const now = ctx.currentTime

    // Three ascending soft notes — distinct from the channel "ding"
    const notes = [523.25, 659.25, 783.99] // C5, E5, G5 (major chord)
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + i * 0.1)
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.setValueAtTime(0.12, now + i * 0.1)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.2)
      osc.start(now + i * 0.1)
      osc.stop(now + i * 0.1 + 0.2)
    })
  } catch { /* ignore if audio blocked */ }
}

/** Two-tone "ping-pong" for new invitation */
export function playInvitationSound() {
  try {
    const ctx = getCtx()

    // First tone
    const osc1 = ctx.createOscillator()
    const gain1 = ctx.createGain()
    osc1.connect(gain1)
    gain1.connect(ctx.destination)
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(660, ctx.currentTime)  // E5
    gain1.gain.setValueAtTime(0.15, ctx.currentTime)
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2)
    osc1.start(ctx.currentTime)
    osc1.stop(ctx.currentTime + 0.2)

    // Second tone (higher)
    const osc2 = ctx.createOscillator()
    const gain2 = ctx.createGain()
    osc2.connect(gain2)
    gain2.connect(ctx.destination)
    osc2.type = 'sine'
    osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.15)  // A5
    gain2.gain.setValueAtTime(0.001, ctx.currentTime)
    gain2.gain.setValueAtTime(0.15, ctx.currentTime + 0.15)
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4)
    osc2.start(ctx.currentTime + 0.15)
    osc2.stop(ctx.currentTime + 0.4)
  } catch { /* ignore if audio blocked */ }
}
