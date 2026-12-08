"""Generates the three synthetic demo WAVs (tone bursts, not real speech)."""
import math, struct, wave, os

RATE = 16000
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'demo-audio')
os.makedirs(OUT, exist_ok=True)


def bursts(total_s, silent_ratio, burst=0.22, gap=0.05, amp=0.35):
    """Speech-like tone bursts, then a block of pure silence at the end."""
    voiced_s = total_s * (1 - silent_ratio)
    frames = []
    t = 0.0
    phase = 0.0
    while t < voiced_s:
        dur = min(burst, voiced_s - t)
        n = int(dur * RATE)
        for i in range(n):
            phase += 2 * math.pi * 180.0 / RATE
            env = math.sin(math.pi * (i / max(1, n))) ** 0.6
            sample = (
                0.6 * math.sin(phase)
                + 0.25 * math.sin(2 * phase)
                + 0.15 * math.sin(3 * phase)
            ) * amp * env
            frames.append(int(max(-1.0, min(1.0, sample)) * 32767))
        t += dur
        g = min(gap, voiced_s - t)
        if g > 0:
            frames.extend([0] * int(g * RATE))
            t += g
    silent_frames = int(total_s * silent_ratio * RATE)
    frames.extend([0] * silent_frames)
    return frames


def write(name, frames):
    path = os.path.join(OUT, name)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', f) for f in frames))
    print(name, round(len(frames) / RATE, 2), 's', os.path.getsize(path), 'bytes')


write('demo-01.wav', bursts(6.5, 0.20))
write('demo-02.wav', bursts(5.0, 0.75))
write('demo-03.wav', bursts(3.0, 0.15))
