#!/usr/bin/env python3
"""Power BI Desktop düğmesinin açtığı sayfa (31 Aralık 2026). PowerShell'in ürettiği veriyi taklit eder, sayfayı file:// olarak gerçek tarayıcıda açar.
DD-01  Örnek model değil, verilen rapor çözümlenir; kullanılan ölçü kullanılıyor, kullanılmayan aday görünür.
DD-02  Sayfa hiçbir ağ isteği yapmaz.
DD-03  Kaynağın ne olduğu (açık model, son kayıt zamanı) yazar; temizlenmiş kopya düğmesi yoktur.
DD-04  Rapor dosyası seçilmediyse aday gösterilmez, nedeni yazar.
DD-05  İngilizcede Türkçe harf kalmaz.
DD-06  Pencere adı "Measure Sieve · <dosya>" olur (betik pencereyi bu adla öne alır).
DD-07  Pencere (WebView2 taklidiyle): liste ilk ekranda ve panelle çakışmaz; sıralama çalışır; silme onaysız gitmez; yanıt gelince geri alma düğmesi çıkar;
       "model değişmiş" yanıtında neden yazar; yenileme aramayı ve sekmeyi bozmaz.
Kullanım: node tools/build-artifact.mjs --desktop && python3 tests/ekran/desktop_dugmesi_testi.py
"""
import base64
import json
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
SAYFA = (KOK / 'dist/desktop-dugmesi/measure-sieve.html').read_text('utf-8')
HATA = []


def kontrol(ad, kosul, ayrinti=''):
    print(('  ok  ' if kosul else 'HATA  ') + ad + ('' if kosul else f'  ({ayrinti})'))
    if not kosul:
        HATA.append(ad)


MODEL = {'name': 'x', 'compatibilityLevel': 1550, 'model': {'tables': [{'name': 'Sales', 'columns': [{'name': 'Amount', 'dataType': 'double', 'sourceColumn': 'Amount'}],
         'measures': [{'name': 'Revenue', 'expression': 'SUM(Sales[Amount])'}, {'name': 'Old Ratio', 'expression': '1+1'}],
         'partitions': [{'name': 'p', 'mode': 'import', 'source': {'type': 'm', 'expression': 'let S = 1 in S'}}]}]}}
GORSEL = {'config': json.dumps({'name': 'v', 'singleVisual': {'visualType': 'card', 'prototypeQuery': {'From': [{'Name': 's', 'Entity': 'Sales'}],
          'Select': [{'Measure': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': 'Revenue'}, 'Name': 'Sales.Revenue'}]}}})}
DUZEN = {'id': 0, 'sections': [{'name': 'S1', 'displayName': 'Page 1', 'width': 1280, 'height': 720, 'visualContainers': [dict(GORSEL, x=0, y=0, width=100, height=100)]}]}
b64 = lambda b: base64.b64encode(b).decode()


def yaz(klasor, ad, why='', rapor=True):
    e = [{'path': 'DataModelSchema', 'b64': b64(json.dumps(MODEL).encode())}]
    if rapor:
        e.insert(0, {'path': 'Report/Layout', 'b64': b64(json.dumps(DUZEN).encode('utf-16-le'))})
    v = json.dumps({'name': ad, 'savedAt': '2026-12-31T14:20:00' if rapor else '', 'why': why, 'entries': e})
    p = Path(klasor) / (('r' if rapor else 'b') + '.html')
    p.write_text(SAYFA.replace('<!--DESKTOP-DATA-->', f'<script type="application/json" id="desktopData">{v}</script>'), 'utf-8')
    return p.as_uri()


with tempfile.TemporaryDirectory() as k, sync_playwright() as pw:
    b = pw.chromium.launch()
    for dil in ('tr', 'en'):
        s = b.new_page(locale='tr-TR' if dil == 'tr' else 'en-GB')
        istek, hata = [], []
        s.on('request', lambda r: istek.append(r.url) if not r.url.startswith(('file:', 'data:', 'blob:')) else None)
        s.on('pageerror', lambda e: hata.append(str(e)))
        s.on('console', lambda m: hata.append(m.text) if m.type == 'error' else None)
        s.goto(yaz(k, 'Satış & İade.pbix' if dil == 'tr' else 'Sales.pbix'))
        s.wait_for_selector('html.hazir', timeout=15000)
        d = s.evaluate("() => Object.fromEntries(window.__sieve.state.res.items.map(n => [n.name, n.status]))")
        kontrol(f'DD-01 {dil}: rapor çözümlendi', d.get('Revenue') == 'used' and d.get('Old Ratio') == 'unused', d)
        ad = 'Satış & İade.pbix' if dil == 'tr' else 'Sales.pbix'
        kontrol(f'DD-06 {dil}: pencere adı rapordan gelir', s.title() == f'Measure Sieve · {ad}', s.title())
        m = s.inner_text('body')
        kontrol(f'DD-03 {dil}: kaynak ve kayıt zamanı yazıyor', '2026' in s.inner_text('#desk') and '14:20' in s.inner_text('#desk') and ('kaydetmediğin değişiklikler' if dil == 'tr' else 'Unsaved model changes') in (s.get_attribute('#desk .dinfo', 'title') or ''), s.inner_text('#desk'))
        kontrol(f'DD-03 {dil}: temizlenmiş kopya düğmesi yok', s.locator('#buildClean').count() == 0)
        if dil == 'en':
            kalan = [w for w in m.split() if any(c in 'ğşıİçöüĞŞÇÖÜ' for c in w) and w != 'Türkçe']  # dil düğmesi
            kontrol('DD-05: İngilizcede Türkçe harf yok', not kalan, kalan[:5])
        s.click('#mode-doc')
        s.wait_for_selector('#docBody *')
        s.goto(yaz(k, 'Power BI Desktop', 'noFile', False))
        s.wait_for_selector('html.hazir', timeout=15000)
        d = s.evaluate("() => window.__sieve.state.res.items.filter(n => ['unused','chain'].includes(n.status)).length")
        kontrol(f'DD-04 {dil}: rapor yokken aday yok', d == 0 and ('seçilmedi' if dil == 'tr' else 'No report file') in s.inner_text('#notices'), (d, s.inner_text('#notices')))
        kontrol(f'DD-02 {dil}: ağ isteği ve sayfa hatası yok', not istek and not hata, (istek[:3], hata[:3]))
        s.close()
    TAKLIT = "window.chrome=window.chrome||{};window.giden=[];const L=[];window.chrome.webview={postMessage:m=>giden.push(m),addEventListener:(a,f)=>L.push(f)};window.gelen=m=>L.forEach(f=>f({data:m}))"
    for en, boy in ((1280, 820), (1024, 640)):
        s = b.new_page(locale='tr-TR', viewport={'width': en, 'height': boy})
        s.add_init_script(TAKLIT)
        s.goto(Path(KOK / 'dist/desktop-dugmesi/measure-sieve.html').as_uri())
        veri = {'name': 'Sales.pbix', 'savedAt': '2026-12-31T14:20:00', 'why': '', 'boyut': [['Sales', 'Amount', 5242880]], 'entries': [{'path': 'Report/Layout', 'b64': b64(json.dumps(DUZEN).encode('utf-16-le'))}, {'path': 'DataModelSchema', 'b64': b64(json.dumps(MODEL).encode())}]}
        kontrol(f'DD-07 {en}: pencere hazır olduğunu bildirir', s.evaluate('giden.map(x => x.is)') == ['hazir'], s.evaluate('giden'))
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
        s.wait_for_selector('html.hazir #list .row')
        o = s.evaluate("(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return { ust: r('#list .row').top, sag: r('#listPane').right, panel: r('#panel').left, kayma: document.documentElement.scrollHeight - innerHeight }; })()")
        kontrol(f'DD-07 {en}: liste ilk ekranda, panelle çakışmıyor', o['ust'] < 260 and o['sag'] <= o['panel'] and o['kayma'] <= 0, o)
        baska = {'name': 'v2', 'singleVisual': {'visualType': 'card', 'prototypeQuery': {'From': [{'Name': 's', 'Entity': 'Sales'}], 'Select': [{'Measure': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': 'Old Ratio'}, 'Name': 'Sales.Old Ratio'}]}}}
        duzen2 = {'id': 0, 'sections': [{'name': 'S1', 'displayName': 'Page 1', 'width': 1280, 'height': 720, 'visualContainers': [{'config': json.dumps(baska), 'x': 0, 'y': 0, 'width': 100, 'height': 100}]}]}
        durum = "window.__sieve.state.res.items.find(n => n.name === 'Old Ratio').status"
        s.set_input_files('#fileInput', {'name': 'report.json', 'mimeType': 'application/json', 'buffer': json.dumps(duzen2).encode()})
        s.wait_for_function(durum + " === 'used'")
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
        s.wait_for_timeout(300)
        kontrol(f'DD-07 {en}: eklenen ikinci rapor yenilemede kalır', s.evaluate(durum) == 'used', s.evaluate(durum))
        s.click('[data-drop="1"]', force=True) if s.locator('[data-drop="1"]').is_visible() else s.evaluate("document.querySelector('[data-drop=\"1\"]').click()")
        s.wait_for_function(durum + " === 'unused'")
        s.click('[data-sort=size]')
        kontrol(f'DD-07 {en}: boyuta göre sıralandı', s.inner_text('#list .row .rowname').startswith('Amount') and '5,0 MB' in s.inner_text('#list .row'), s.inner_text('#list .row'))
        s.click('#askNo')
        s.fill('#search', 'o')
        s.click('#liveDel')
        kontrol(f'DD-07 {en}: onaysız silme gitmez', len(s.evaluate('giden')) == 1 and s.locator('#liveAsk').count() == 1)
        s.click('#liveYes')
        kontrol(f'DD-07 {en}: onayla silinecek ölçü gider', s.evaluate('giden[1]') == {'is': 'sil', 'olculer': [{'tablo': 'Sales', 'ad': 'Old Ratio'}]}, s.evaluate('giden'))
        s.evaluate("v => gelen({is: 'hata', kod: 'degisti', metin: '', veri: v})", veri)
        s.wait_for_selector('#panel [role=alert]')
        kontrol(f'DD-07 {en}: model değişmişse nedeni yazar', 'Hiçbir şey silinmedi' in s.inner_text('#panel'), s.inner_text('#panel'))
        kontrol(f'DD-07 {en}: yenileme aramayı bozmaz', s.input_value('#search') == 'o')
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 1, silinen: 1})", veri)
        s.wait_for_selector('#liveUndo')
        kontrol(f'DD-07 {en}: silindi yazısı ve geri alma', '1 ölçü silindi' in s.inner_text('#panel'), s.inner_text('#panel'))
        s.close()
    b.close()
print('\n' + ('KIRMIZI: ' + ', '.join(HATA) if HATA else 'Hepsi geçti.'))
sys.exit(1 if HATA else 0)
