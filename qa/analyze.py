#!/usr/bin/env python3
"""렌더된 WAV의 리듬·음량을 패턴 JSON과 대조 검증한다.

사용: analyze.py <wav> <state.json>
"""
import sys, wave, json
import numpy as np

wav_p, json_p = sys.argv[1], sys.argv[2]
st = json.load(open(json_p))
s = st.get("state", st)
bpm = float(s["bpm"]); swing = float(s.get("swing", 0)) / 100 * 0.34
tracks = s["tracks"]

with wave.open(wav_p, "rb") as w:
    nch, sr, n = w.getnchannels(), w.getframerate(), w.getnframes()
    raw = w.readframes(n)
data = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
data = data.reshape(-1, nch).mean(axis=1)
dur = len(data) / sr

hop = int(sr * 0.004); win = int(sr * 0.008)
frames = 1 + (len(data) - win) // hop
env = np.array([np.sqrt(np.mean(data[i*hop:i*hop+win] ** 2) + 1e-12) for i in range(frames)])
onset = np.maximum(0.0, np.diff(env))

base = 60 / bpm / 4
t0 = 0.06
times, t = [], t0
for i in range(64):
    times.append(t)
    t += base * (1 - swing) if i % 2 else base * (1 + swing)

def peak_at(when, span=0.05):
    ia, ib = int(when / 0.004), min(len(env), int((when + span) / 0.004))
    return float(env[ia:ib].max()) if ib > ia else 0.0

def onset_at(when, span=0.05):
    ia, ib = int(when / 0.004), min(len(onset), int((when + span) / 0.004))
    return float(onset[ia:ib].max()) if ib > ia else 0.0

# 드럼이 있는 스텝 / 없는 스텝의 에너지 비교
drum = np.zeros(16, dtype=bool)
for lane in ("kick", "snare", "clap", "hat"):
    drum |= np.array([bool(v) for v in tracks[lane]])

hit_vals, rest_vals = [], []
for bar in range(4):
    for i in range(16):
        v = peak_at(times[bar*16 + i])
        (hit_vals if drum[i] else rest_vals).append(v)

peak = float(np.max(np.abs(data))); rms = float(np.sqrt(np.mean(data ** 2)))
spec = np.abs(np.fft.rfft(data * np.hanning(len(data))))
freqs = np.fft.rfftfreq(len(data), 1/sr)
power = spec ** 2
P_TOT = float(power.sum())
def band(lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    return float(np.sqrt(np.mean(spec[m] ** 2)))
def share(lo, hi):
    m = (freqs >= lo) & (freqs < hi)
    return round(100 * float(power[m].sum()) / P_TOT, 1)

res = {
    "file": wav_p,
    "duration_sec": round(dur, 2),
    "expected_bpm": bpm,
    "expected_bars_seconds": round(64 * base, 2),
    "hit_step_rms": round(float(np.mean(hit_vals)), 4),
    "empty_step_rms": round(float(np.mean(rest_vals)), 4),
    "hit_vs_empty_ratio": round(float(np.mean(hit_vals) / max(1e-9, np.mean(rest_vals))), 2),
    "spectrum_bands_present": all(x > 0 for x in (band(30,160), band(200,2000), band(6000,16000))),
    "peak_dbfs": round(20*np.log10(max(peak, 1e-9)), 1),
    "rms_dbfs": round(20*np.log10(max(rms, 1e-9)), 1),
    "clipped_samples": int(np.sum(np.abs(data) >= 0.999)),
    "band_share_pct": {"low_30_160": share(30,160), "mid_200_2k": share(200,2000),
                       "high_6k_16k": share(6000,16000), "rest": round(100 - share(30,160) - share(200,2000) - share(6000,16000), 1)},
}
print(json.dumps(res, ensure_ascii=False, indent=2))
