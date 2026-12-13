import asyncio, json, sys
from playwright.async_api import async_playwright

import os
URL = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'index.html'))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots') + '/'

FAKE = """
window.__detektorOverride = async (video) => {
  const t = (Date.now() - (window.__t0 ||= Date.now())) / 1000;
  const vw = video.videoWidth, vh = video.videoHeight;
  // 0-6 s stehen vorn, 6-14 s liegen, danach stehen
  const liegt = t > 6 && t < 22;
  const h = liegt ? 0.22 : 0.5, u = 0.88;
  return [{ class: 'horse', score: 0.91, bbox: [0.3 * vw, (u - h) * vh, 0.4 * vw, h * vh] }];
};
"""

async def main():
    import os; os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
            args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 1280, 'height': 900}, device_scale_factor=1)
        page = await ctx.new_page()
        fehler = []
        page.on('pageerror', lambda e: fehler.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and fehler.append(m.text))
        await page.add_init_script(FAKE)
        await page.goto(URL)
        await page.screenshot(path=OUT + '01_start_hell.png')
        # --- Ganganalyse ---
        await page.set_input_files('#videoDatei', '/tmp/testpferd.mp4')
        await page.wait_for_function("window.App.G.geladen === true", timeout=30000)
        await page.fill('#markerMm', '50')
        await page.evaluate("""() => { const f = document.getElementById('farbWahl'); f.value = '#ff2bb4'; f.dispatchEvent(new Event('input')); }""")
        await page.evaluate("document.getElementById('zeitRegler').value='3'; document.getElementById('zeitRegler').dispatchEvent(new Event('input'))")
        await page.wait_for_timeout(800)
        info = await page.inner_text('#erkennungInfo'); fps = await page.input_value('#fpsFeld')
        print('Vorschau:', info, '| fps', fps)
        await page.screenshot(path=OUT + '02_gang_vorschau.png', full_page=True)
        res = []
        for (s, e) in [(0.05, 6.2), (7.3, 13.45)]:
            await page.fill('#startZeit', str(s)); await page.fill('#endZeit', str(e))
            await page.click('#auswerten')
            await page.wait_for_function("!window.App.G.laeuft && document.getElementById('laufStatus').textContent.length > 0 && !document.getElementById('ansicht-ergebnis').hidden || document.getElementById('laufStatus').textContent.includes('Fehl') || document.getElementById('laufStatus').textContent.includes('Hauptmarker')", timeout=180000)
            st = await page.inner_text('#laufStatus'); print('Status:', st)
            await page.evaluate("window.App.zeige('gang')")
        mess = await page.evaluate("window.App.MESS().map(m => ({b: m.k.bereich, n: m.k.n, dmin: m.k.dmin.mittel, dmax: m.k.dmax.mittel, mm: m.k.mmProPx, ue: m.k.uebereinstimmung, hhd: m.k.hhd && m.k.hhd.mittel, r: m.k.richtungQuelle}))")
        print(json.dumps(mess, indent=1))
        await page.evaluate("window.App.zeige('ergebnis')"); await page.wait_for_timeout(400)
        await page.screenshot(path=OUT + '03_ergebnis_hell.png', full_page=True)
        await page.evaluate("window.App.setzeTheme(true)"); await page.wait_for_timeout(500)
        await page.screenshot(path=OUT + '04_ergebnis_dunkel.png', full_page=True)
        # --- Regelwerk ---
        await page.evaluate("window.App.zeige('regeln')"); await page.wait_for_timeout(300)
        await page.screenshot(path=OUT + '05_regeln_dunkel.png')
        # --- Box live mit Fake-Kamera + Testdetektor ---
        await page.evaluate("window.App.zeige('box')")
        await page.fill('#takt', '4')
        await page.click('#boxStart')
        await page.wait_for_timeout(19000)
        zust = await page.inner_text('#zustandText'); print('Box-Zustand nach 19 s:', zust)
        ev = await page.evaluate("window.App.BOX.logik.ereignisse.map(e => e.typ + ':' + e.text)"); print('Ereignisse:', ev)
        await page.screenshot(path=OUT + '06_box_dunkel.png', full_page=True)
        await page.click('#protokollKnopf'); await page.wait_for_timeout(600)
        await page.screenshot(path=OUT + '07_protokoll_panel.png')
        await page.click('#protokollZu')
        await page.click('#boxStopp')
        await page.evaluate("window.App.zeige('verlauf')"); await page.wait_for_timeout(1200)
        await page.screenshot(path=OUT + '08_zeitstrahl_dunkel.png', full_page=True)
        await page.evaluate("window.App.setzeTheme(false)"); await page.wait_for_timeout(500)
        await page.screenshot(path=OUT + '09_zeitstrahl_hell.png', full_page=True)
        # Leiste eingeklappt
        await page.click('#menueKnopf'); await page.wait_for_timeout(700)
        await page.evaluate("window.App.zeige('ergebnis')"); await page.wait_for_timeout(400)
        await page.screenshot(path=OUT + '10_leiste_zu_hell.png')
        # Handy
        m = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        mp = await m.new_page(); await mp.add_init_script(FAKE); await mp.goto(URL)
        await mp.screenshot(path=OUT + '11_handy_hell.png')
        await mp.click('#menueKnopf'); await mp.wait_for_timeout(700)
        await mp.screenshot(path=OUT + '12_handy_leiste_offen.png')
        print('Fehler im Browser:', fehler)
        await b.close()

asyncio.run(main())
