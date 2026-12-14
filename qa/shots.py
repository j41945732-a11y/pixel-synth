#!/usr/bin/env python3
"""배포본에서 대표 스크린샷을 만든다 (390x844 모바일 / 1440x950 데스크톱)."""
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get("PS_BASE", "http://127.0.0.1:8931/")
SHOTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shots")
os.makedirs(SHOTS, exist_ok=True)
FLAGS = ["--disable-features=AudioServiceOutOfProcess"]

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(args=FLAGS)
        ctx = browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=2,
                                  is_mobile=True, has_touch=True)
        page = ctx.new_page()
        ctx.add_init_script("try{localStorage.setItem('pixel-synth:seen','1')}catch(e){}")
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_function("window.PS && window.PS.state", timeout=20000)

        # 1) 시퀀서 — 재생 중 (재생 하이라이트 포함)
        page.click("#playBtn")
        page.wait_for_timeout(1200)
        # 파형이 살아있는 순간을 골라 캡처
        for _ in range(14):
            if page.evaluate("PS.peak()") > 0.2:
                break
            page.wait_for_timeout(90)
        page.screenshot(path=os.path.join(SHOTS, "mobile-seq.png"))
        # 헤더 미니 버튼으로 정지되는지 확인
        page.click("#playMini")
        page.wait_for_timeout(250)
        stopped = not page.evaluate("PS.playing")

        # 2) 연주 탭 — 건반 누른 상태
        page.click('.tabbar button[data-tab="play"]')
        page.wait_for_timeout(500)
        key = page.query_selector('#keys .white:nth-of-type(4)')
        box = key.bounding_box()
        page.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]*0.78)
        page.mouse.down()
        page.wait_for_timeout(450)
        page.screenshot(path=os.path.join(SHOTS, "mobile-synth.png"))
        page.mouse.up()
        page.screenshot(path=os.path.join(SHOTS, "mobile-play-full.png"), full_page=True)

        # 3) 스펙트럼 모드 + 재생
        page.click("#playMini"); page.wait_for_timeout(900)
        page.click('[data-viz="bars"]'); page.wait_for_timeout(700)
        for _ in range(14):
            if page.evaluate("PS.peak()") > 0.2:
                break
            page.wait_for_timeout(90)
        page.screenshot(path=os.path.join(SHOTS, "mobile-spectrum.png"))
        page.click("#playMini"); page.wait_for_timeout(150)
        page.click('[data-viz="wave"]')

        # 4) 저장 탭 (슬롯 1 저장 후)
        page.click('.tabbar button[data-tab="save"]'); page.wait_for_timeout(350)
        page.click('.slot[data-slot="0"] [data-act="save"]'); page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(SHOTS, "mobile-save.png"))
        page.screenshot(path=os.path.join(SHOTS, "mobile-save-full.png"), full_page=True)
        saved = page.inner_text('.slot[data-slot="0"] .smeta')

        # 5) 데스크톱
        dctx = browser.new_context(viewport={"width":1440,"height":950})
        dpage = dctx.new_page()
        dctx.add_init_script("try{localStorage.setItem('pixel-synth:seen','1')}catch(e){}")
        dpage.on("pageerror", lambda e: errs.append(str(e)))
        dpage.goto(BASE, wait_until="domcontentloaded")
        dpage.wait_for_function("window.PS && window.PS.state", timeout=20000)
        dpage.click("#playBtn"); dpage.wait_for_timeout(1300)
        dpage.screenshot(path=os.path.join(SHOTS, "desktop.png"))
        dpage.screenshot(path=os.path.join(SHOTS, "desktop-full.png"), full_page=True)
        dpage.close()

        print(json.dumps({"stopped_by_mini": stopped, "slot": saved, "errors": errs}, ensure_ascii=False))
        browser.close()

if __name__ == "__main__":
    main()
