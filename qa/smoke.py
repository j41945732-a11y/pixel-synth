#!/usr/bin/env python3
"""PIXEL SYNTH — live QA on the served build (mobile 390x844 + desktop)."""
import sys, json, threading, functools, http.server, socketserver, time, os, wave, struct
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get("PS_PORT", "8931"))
BASE = os.environ.get("PS_BASE", f"http://127.0.0.1:{PORT}/")
SHOTS = os.path.join(ROOT, "shots")
os.makedirs(SHOTS, exist_ok=True)

LANES = ["kick", "snare", "hat", "clap", "bass", "lead"]
ERRORS = []
STAGE = {"v": "load"}

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    handler = functools.partial(Quiet, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

def step_strip(page):
    return page.evaluate("PS.state.tracks")

def main():
    httpd = serve() if BASE.startswith("http://127.0.0.1") else None
    r = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-features=AudioServiceOutOfProcess"])
        ctx = browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True, accept_downloads=True)
        page = ctx.new_page()
        page.on("console", lambda m: ERRORS.append((STAGE["v"], m.type, m.text)) if m.type == "error" else None)
        page.on("pageerror", lambda e: ERRORS.append((STAGE["v"], "pageerror", str(e))))
        page.on("requestfailed", lambda q: ERRORS.append((STAGE["v"], "requestfailed", q.url, str(q.failure))))
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("window.PS && window.PS.state", timeout=15000)

        r["url"] = page.url
        r["title"] = page.title()
        r["viewport"] = page.evaluate("[innerWidth, innerHeight]")
        r["lanes"] = page.eval_on_selector_all(".lane", "e=>e.length")
        r["cells"] = page.eval_on_selector_all(".cell", "e=>e.length")
        r["initial"] = {"preset": page.evaluate("PS.preset"), "bpm": page.inner_text("#bpmValue"),
                        "key": page.inner_text("#vizInfo")}

        # ---------- 1) playback ----------
        STAGE["v"] = "playback"

        page.click("#playBtn")
        page.wait_for_timeout(1200)
        peaks = []
        for _ in range(10):
            peaks.append(page.evaluate("PS.peak()"))
            page.wait_for_timeout(70)
        r["audio"] = page.evaluate("PS.audio")
        r["peak_overall"] = round(max(peaks), 4)
        r["rms"] = round(page.evaluate("PS.rms()"), 4)
        r["playing"] = page.evaluate("PS.playing")
        r["now_cells"] = page.eval_on_selector_all(".cell.now", "e=>e.length")
        s1 = page.evaluate("PS.step"); page.wait_for_timeout(420); s2 = page.evaluate("PS.step")
        r["step_progress"] = {"s1": s1, "s2": s2, "advanced": s1 != s2}
        r["play_btn_state"] = page.eval_on_selector("#playBtn", "e=>[e.classList.contains('playing'), e.getAttribute('aria-pressed'), e.innerText.trim()]")
        page.screenshot(path=os.path.join(SHOTS, "mobile-playing.png"))
        page.click("#playBtn"); page.wait_for_timeout(250)
        r["stopped"] = not page.evaluate("PS.playing")
        r["now_after_stop"] = page.eval_on_selector_all(".cell.now", "e=>e.length")

        # ---------- 2) 각 트랙 개별 소리 확인 ----------
        STAGE["v"] = "solo"
        def set_mutes(only):
            for lane in LANES:
                btn = page.query_selector(f'.lane-label[data-mute="{lane}"]')
                muted = page.evaluate(f"PS.state.mute['{lane}']")
                want = lane != only
                if muted != want:
                    btn.click()
                    page.wait_for_timeout(40)
        solo = {}
        page.evaluate("const s=document.querySelector('#bpmSlider'); s.value=150; s.dispatchEvent(new Event('input',{bubbles:true}))")
        page.click("#playBtn"); page.wait_for_timeout(400)
        for lane in LANES:
            set_mutes(lane)
            page.wait_for_timeout(180)
            pk = []
            for _ in range(50):
                pk.append(page.evaluate("PS.peak()"))
                page.wait_for_timeout(60)
            solo[lane] = round(max(pk), 4)
        r["solo_peaks"] = solo
        for lane in LANES:  # unmute all
            if page.evaluate(f"PS.state.mute['{lane}']"):
                page.query_selector(f'.lane-label[data-mute="{lane}"]').click()
                page.wait_for_timeout(30)
        page.click("#playBtn"); page.wait_for_timeout(200)

        # ---------- 3) 프리셋 & 스텝 편집 ----------
        STAGE["v"] = "presets"
        presets = {}
        for name in ["chip", "trap", "house", "lofi"]:
            page.click(f'[data-preset="{name}"]')
            page.wait_for_timeout(160)
            presets[name] = {
                "bpm": page.inner_text("#bpmValue"),
                "active": page.eval_on_selector(f'[data-preset="{name}"]', "e=>e.classList.contains('active')"),
                "kick": page.evaluate("PS.state.tracks.kick.filter(Boolean).length"),
                "bass": page.evaluate("PS.state.tracks.bass.filter(v=>v!=null).length"),
                "key": page.inner_text("#vizInfo"),
            }
        r["presets"] = presets

        page.evaluate("PS.loadPreset('chip')")
        page.wait_for_timeout(200)
        before = page.evaluate("PS.state.tracks.kick[2]")
        page.click('.cell[data-lane="kick"][data-step="2"]')
        page.wait_for_timeout(90)
        mid = page.evaluate("PS.state.tracks.kick[2]")
        on_cells = page.eval_on_selector_all('.cell[data-lane="kick"].on', "e=>e.length")
        page.click('.cell[data-lane="kick"][data-step="2"]')
        r["drum_toggle"] = {"before": before, "after": mid, "back": page.evaluate("PS.state.tracks.kick[2]"), "on_cells": on_cells}

        page.click('.cell[data-lane="bass"][data-step="4"]')
        page.wait_for_timeout(120)
        b1 = page.evaluate("PS.state.tracks.bass[4]")
        page.click('.notestrip[data-strip="bass"] .note:nth-of-type(4)')
        page.wait_for_timeout(120)
        r["bass_edit"] = {"on": b1, "after_note": page.evaluate("PS.state.tracks.bass[4]"),
                          "cell": page.inner_text('.cell[data-lane="bass"][data-step="4"]')}
        page.click('.cell[data-lane="bass"][data-step="4"]')   # off
        r["bass_off"] = page.evaluate("PS.state.tracks.bass[4]")

        # random / clear
        page.click("#randomBtn"); page.wait_for_timeout(250)
        r["random"] = page.evaluate("PS.state.tracks.kick.filter(Boolean).length + PS.state.tracks.bass.filter(v=>v!=null).length")
        page.click("#clearBtn"); page.wait_for_timeout(160)
        r["cleared"] = page.evaluate("['kick','snare','hat','clap'].every(id=>PS.state.tracks[id].every(v=>!v))")
        page.evaluate("PS.loadPreset('lofi')")
        page.wait_for_timeout(200)

        # ---------- 4) 연주 탭 ----------
        STAGE["v"] = "play-tab"
        page.click('.tabbar button[data-tab="play"]')
        page.wait_for_timeout(420)
        r["play_panel"] = page.is_visible("#panel-play")
        page.screenshot(path=os.path.join(SHOTS, "mobile-synth.png"))

        key = page.query_selector('#keys .white:nth-of-type(2)')
        box = key.bounding_box()
        page.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]*0.8)
        page.mouse.down()
        page.wait_for_timeout(300)
        pk = []
        for _ in range(6):
            pk.append(page.evaluate("PS.peak()"))
            page.wait_for_timeout(60)
        r["piano"] = {"on": page.eval_on_selector_all(".keys .on", "e=>e.length"), "peak": round(max(pk), 4)}
        page.mouse.up(); page.wait_for_timeout(120)
        r["piano"]["off"] = page.eval_on_selector_all(".keys .on", "e=>e.length")

        # polyphony: two pointers via touchscreen taps not needed; use keyboard keys hold
        for t in ["bell", "saw", "tri", "square8"]:
            page.click(f'[data-timbre="{t}"]')
            page.wait_for_timeout(140)
        r["timbre"] = page.evaluate("PS.state.timbre")

        knob = page.query_selector('[data-knob="filter"]')
        kb = knob.bounding_box()
        f0 = page.evaluate("PS.state.filter")
        page.mouse.move(kb["x"] + kb["width"]/2, kb["y"] + kb["height"]/2)
        page.mouse.down(); page.mouse.move(kb["x"] + kb["width"]/2, kb["y"] - 35, steps=8); page.mouse.up()
        page.wait_for_timeout(120)
        f1 = page.evaluate("PS.state.filter")
        d0 = page.evaluate("PS.state.delay")
        knob2 = page.query_selector('[data-knob="delay"]')
        kb2 = knob2.bounding_box()
        page.mouse.move(kb2["x"] + kb2["width"]/2, kb2["y"] + kb2["height"]/2)
        page.mouse.down(); page.mouse.move(kb2["x"] + kb2["width"]/2, kb2["y"] + 30, steps=6); page.mouse.up()
        page.wait_for_timeout(120)
        r["knobs"] = {"filter": [f0, f1], "delay": [d0, page.evaluate("PS.state.delay")],
                      "labels": page.eval_on_selector_all(".kval", "e=>e.map(x=>x.innerText)")}

        page.click('[data-viz="bars"]'); page.wait_for_timeout(450)
        r["viz"] = page.inner_text("#vizTag")
        page.screenshot(path=os.path.join(SHOTS, "mobile-spectrum.png"))
        page.click('[data-viz="wave"]')
        page.click('.pad[data-pad="I"]'); page.wait_for_timeout(200)
        r["pads"] = page.eval_on_selector_all(".pad", "e=>e.length")
        page.screenshot(path=os.path.join(SHOTS, "mobile-pads.png"))

        # ---------- 5) 저장 슬롯 ----------
        STAGE["v"] = "slots"
        page.click('.tabbar button[data-tab="save"]')
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(SHOTS, "mobile-save.png"))
        page.click('.slot[data-slot="0"] [data-act="save"]')
        page.wait_for_timeout(300)
        r["slot_saved"] = page.inner_text('.slot[data-slot="0"] .smeta')
        page.click('.tabbar button[data-tab="seq"]'); page.wait_for_timeout(250)
        page.evaluate("const s=document.querySelector('#bpmSlider'); s.value=150; s.dispatchEvent(new Event('input',{bubbles:true}))")
        page.wait_for_timeout(200)
        r["bpm_changed"] = page.evaluate("PS.state.bpm")
        page.click('.tabbar button[data-tab="save"]'); page.wait_for_timeout(200)
        page.click('.slot[data-slot="0"] [data-act="load"]')
        page.wait_for_timeout(400)
        r["slot_loaded_bpm"] = page.evaluate("PS.state.bpm")

        # ---------- 6) 새로고침 유지 ----------
        STAGE["v"] = "reload"
        page.reload(wait_until="domcontentloaded")
        page.wait_for_function("window.PS && window.PS.state")
        page.wait_for_timeout(300)
        r["after_reload"] = {
            "bpm": page.evaluate("PS.state.bpm"),
            "slots": page.evaluate("JSON.parse(localStorage.getItem('pixel-synth:slots')||'[]').filter(Boolean).length"),
            "bass_notes": page.evaluate("PS.state.tracks.bass.filter(v=>v!=null).length"),
            "kick": page.evaluate("PS.state.tracks.kick.filter(Boolean).length"),
        }

        # ---------- 7) WAV (새 페이지에서 깨끗하게) ----------
        STAGE["v"] = "wav"
        page.close()
        page = ctx.new_page()
        page.on("console", lambda m: ERRORS.append((STAGE["v"], m.type, m.text)) if m.type == "error" else None)
        page.on("pageerror", lambda e: ERRORS.append((STAGE["v"], "pageerror", str(e))))
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("window.PS && window.PS.state", timeout=15000)
        page.click('.tabbar button[data-tab="save"]'); page.wait_for_timeout(250)
        open(os.path.join(SHOTS, "export-state.json"), "w").write(json.dumps({"state": page.evaluate("PS.state")}, ensure_ascii=False))
        with page.expect_download(timeout=90000) as dl_info:
            page.click("#wavBtn")
        dl = dl_info.value
        wav_path = os.path.join(SHOTS, "export-test.wav")
        dl.save_as(wav_path)
        r["wav_name"] = dl.suggested_filename
        r["wav_size"] = os.path.getsize(wav_path)
        with wave.open(wav_path, "rb") as w:
            nch, sw, fr, n = w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getnframes()
            frames = w.readframes(n)
            peak = 0; clipped = 0; loud = 0
            stride = 2 * nch * 5
            total = 0
            for i in range(0, len(frames) - 4, stride):
                v = struct.unpack_from("<h", frames, i)[0]
                total += 1
                a = abs(v)
                peak = max(peak, a)
                if a >= 32700: clipped += 1
                if a > 800: loud += 1
            r["wav"] = {"channels": nch, "rate": fr, "bits": sw*8, "frames": n,
                        "seconds": round(n/fr, 2), "peak": peak, "clipped_samples": clipped,
                        "loud_ratio": round(loud/total, 3)}
        r["wav_info"] = page.inner_text("#wavInfo")
        js = page.input_value("#jsonBox")
        r["json_bytes"] = len(js)
        # JSON 가져오기 왕복
        page.fill("#jsonBox", json.dumps({"app": "pixel-synth", "v": 1, "state": dict(page.evaluate("PS.state"), bpm=111)}))
        page.click("#jsonLoad"); page.wait_for_timeout(350)
        r["json_import_bpm"] = page.evaluate("PS.state.bpm")
        r["json_ok"] = json.loads(js).get("app") == "pixel-synth"

        # ---------- 8) 데스크톱 ----------
        STAGE["v"] = "desktop"
        page.set_viewport_size({"width":1440,"height":950})
        page.wait_for_timeout(600)
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(SHOTS, "desktop.png"))
        r["desktop"] = {
            "layout": page.evaluate("getComputedStyle(document.querySelector('.layout')).display"),
            "tabbar": page.evaluate("getComputedStyle(document.querySelector('.tabbar')).display"),
            "panels_visible": page.eval_on_selector_all(".panel", "e=>e.filter(x=>x.offsetHeight>0).length"),
            "cell_w": page.eval_on_selector(".cell", "e=>Math.round(e.getBoundingClientRect().width)"),
        }
        page.screenshot(path=os.path.join(SHOTS, "desktop-full.png"), full_page=True)

        r["errors"] = [e for e in ERRORS if "favicon" not in str(e)]
        browser.close()
    if httpd: httpd.shutdown()
    print(json.dumps(r, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
