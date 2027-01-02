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
DD-08  Sağlık bulgusunu düzeltme: önce ne yapılacağı yazılır, onaysız gitmez, vazgeçilir; doğru değer gider; yanıtta geri alma çıkar; tarayıcı sürümünde düğme yoktur.
Kullanım: node tools/build-artifact.mjs --desktop && python3 tests/ekran/desktop_dugmesi_testi.py
"""
import base64
import json
import re
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
SAYFA = (KOK / 'dist/desktop-dugmesi/measure-sieve.html').read_text('utf-8')
HATA = []


def bekle(sayfa, ifade):
    # wait_for_function yerine: ilk bakışta hazır değilse ikinci bakışta metinden kod çalıştırır, sayfanın CSP'si bunu engeller (2 Ocak 2027)
    for _ in range(300):
        if sayfa.evaluate(ifade): return
        sayfa.wait_for_timeout(100)
    raise SystemExit('Beklenen olmadı: ' + ifade)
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
        s.click('[data-dtab=health]')
        kontrol(f'DD-08 {dil}: penceresiz sürümde düzelt düğmesi yok', s.locator('[data-fix]').count() == 0)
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
        bekle(s, durum + " === 'used'")
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
        s.wait_for_timeout(300)
        kontrol(f'DD-07 {en}: eklenen ikinci rapor yenilemede kalır', s.evaluate(durum) == 'used', s.evaluate(durum))
        s.click('[data-drop="1"]', force=True) if s.locator('[data-drop="1"]').is_visible() else s.evaluate("document.querySelector('[data-drop=\"1\"]').click()")
        bekle(s, durum + " === 'unused'")
        s.click('[data-sort=size]')
        kontrol(f'DD-07 {en}: boyuta göre sıralandı', s.inner_text('#list .row .rowname').startswith('Amount') and '5,0 MB' in s.inner_text('#list .row'), s.inner_text('#list .row'))
        s.click('#askNo')
        s.fill('#search', 'o')
        s.click('#liveDel')
        kontrol(f'DD-07 {en}: onaysız silme gitmez', len(s.evaluate('giden')) == 1 and s.locator('#liveAsk').count() == 1)
        s.click('#liveYes')
        kontrol(f'DD-07 {en}: onayla silinecek ölçü gider', (lambda g: g['is'] == 'silDene' and g['ogeler'] == [{'tur': 'olcu', 'tablo': 'Sales', 'ad': 'Old Ratio'}] and g['sorgular'] == [] and '[Revenue]' in g['kontrol'][0]['dax'])(s.evaluate('giden[1]')), s.evaluate('giden'))
        s.evaluate("v => gelen({is: 'hata', kod: 'degisti', metin: '', veri: v})", veri)
        s.wait_for_selector('#panel [role=alert]')
        kontrol(f'DD-07 {en}: model değişmişse nedeni yazar', 'hiçbir şeye dokunulmadı' in s.inner_text('#panel'), s.inner_text('#panel'))
        kontrol(f'DD-07 {en}: yenileme aramayı bozmaz', s.input_value('#search') == 'o')
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 1, deneme: {kesin: true, oge: 1, n: 3, ayni: 3, oynak: 0, calismayan: 1, atlanan: 0, fark: 0, farkli: []}})", veri)
        s.wait_for_selector('#liveUndo')
        kontrol(f'DD-07 {en}: silindi yazısı ve geri alma', '1 öğe silindi' in s.inner_text('#panel') and '3 / 3 sorgu aynı' in s.inner_text('#liveTried') and '1 sorgu silmeden önce de' in s.inner_text('#liveTried'), s.inner_text('#panel'))
        kontrol(f'DD-11 {en}: silmeden sonra kaydedilmediği ve yedeğin yeri yazıyor', 'Henüz kaydedilmedi' in s.inner_text('#liveNext') and 'yedek' in s.inner_text('#liveNext'), s.inner_text('#liveTried'))
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0, deneme: {kesin: false, oge: 1, n: 3, ayni: 2, oynak: 0, calismayan: 0, atlanan: 0, fark: 1, farkli: [{ad: 'Sayfa 1 › kart', neden: '10 → 12'}]}})", veri)
        bekle(s, "!!document.querySelector('#liveTried[role=alert]')")
        kontrol(f'DD-10 {en}: sayı değişiyorsa silinmez, nerede değiştiği yazar', 'Silinmedi' in s.inner_text('#liveTried') and '10 → 12' in s.inner_text('#liveTried') and 'silindi.' not in s.inner_text('#panel'), s.inner_text('#panel'))
        s.close()
    # Veri taşıyan silme: kırmızı onay, adlar, geri dönüş yolu, yedek kutusu
    for dil, en in (('tr', 1280), ('en', 560)):
        s = b.new_page(locale='tr-TR' if dil == 'tr' else 'en-GB', viewport={'width': en, 'height': 820}); s.add_init_script(TAKLIT); s.goto(Path(KOK / 'dist/desktop-dugmesi/measure-sieve.html').as_uri())
        m2 = json.loads(json.dumps(MODEL)); t2 = m2['model']['tables']; t2[0]['columns'].append({'name': 'Note', 'dataType': 'string', 'sourceColumn': 'Note'}); t2.append({'name': 'Spare', 'columns': [{'name': 'a', 'dataType': 'int64', 'sourceColumn': 'a'}], 'partitions': [{'name': 'q', 'mode': 'import', 'source': {'type': 'm', 'expression': 'Foo'}}]})
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", {'name': 'Sales.pbix', 'savedAt': '2026-12-31T14:20:00', 'why': '', 'boyut': [['Sales', 'Note', 9437184]], 'entries': [{'path': 'Report/Layout', 'b64': b64(json.dumps(DUZEN).encode('utf-16-le'))}, {'path': 'DataModelSchema', 'b64': b64(json.dumps(m2).encode())}]})
        s.wait_for_selector('html.hazir #list .row'); s.click('#askNo')
        for k in ('column', 'table'): s.click(f'[data-tab={k}]'); s.click('#selCand')
        # Önce gizle: silmeden etiketler; yan rapor ve yarım kalan arama yazar
        s.evaluate("() => { window.__g = giden.length; }"); s.click('#liveTag'); g = s.evaluate('giden[giden.length - 1]'); kontrol(f'DD-14 {dil}: gizleme isteği tarihle gider, hiçbir şey silinmez', g['is'] == 'duzelt' and len(g['duzeltmeler']) == 3 and all(x['tur'] == 'etiket' and re.match(r'\d{4}-\d\d-\d\d$', x['yeni']) for x in g['duzeltmeler']) and {x['oge'] for x in g['duzeltmeler']} == {'olcu', 'sutun', 'tablo'}, g)
        m3 = json.loads(json.dumps(m2)); not_ = [{'name': 'MeasureSieve_Bekliyor', 'value': '2026-12-01|0'}]; m3['model']['tables'][0]['columns'][-1].update(annotations=not_, isHidden=True); m3['model']['tables'][-1].update(annotations=not_, isHidden=True)
        v3 = {'name': 'Sales.pbix', 'savedAt': '2026-12-31T14:20:00', 'why': '', 'yan': ['Bölge'], 'yanEksik': True, 'boyut': [['Sales', 'Note', 9437184]], 'entries': [{'path': 'Report/Layout', 'b64': b64(json.dumps(DUZEN).encode('utf-16-le'))}, {'path': 'DataModelSchema', 'b64': b64(json.dumps(m3).encode())}]}
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 3, geriTur: 'duzelt', duzelen: 3})", v3); bekle(s, "!!document.querySelector('#wait[open]')"); m = s.inner_text('#panel'); kontrol(f'DD-14 {dil}: bekleyenler günüyle listede, geri alma var', s.locator('#wait li').count() == 2 and bool(re.search(r'\d+ (gündür|days)', m)) and s.locator('#liveUndo').count() == 1 and ('etiketlendi' if dil == 'tr' else 'tagged') in m, m)
        kontrol(f'DD-14 {dil}: yan rapor notu', 'Bölge' in s.text_content('#notices') or 'Bölge' in s.content(), s.text_content('#notices')); kontrol(f'DD-14 {dil}: taşma yok', s.evaluate('document.documentElement.scrollWidth <= innerWidth')); s.screenshot(path=str(KOK / f'dist/dd14-{dil}.png'))
        s.click('#waitShow'); g = s.evaluate('giden[giden.length - 1]'); kontrol(f'DD-14 {dil}: etiketi kaldırma isteği', [x['tur'] for x in g['duzeltmeler']] == ['etiketsil'] * 2, g)
        s.evaluate("v => { giden.length = 1; gelen({is: 'veri', veri: v, geri: 0}); }", {**v3, 'yan': [], 'yanEksik': False, 'entries': [v3['entries'][0], {'path': 'DataModelSchema', 'b64': b64(json.dumps(m2).encode())}]}); bekle(s, "!document.querySelector('#wait')")
        s.click('#liveDel'); metin = s.inner_text('#liveAsk'); kontrol(f'DD-12 {dil}: onayın başlığı görünür yerde', s.evaluate("(() => { const a = document.querySelector('#liveAskT').getBoundingClientRect(), p = document.querySelector('#panel').getBoundingClientRect(); return a.top >= 0 && a.top < innerHeight && a.top >= p.top - 1; })()"))
        kontrol(f'DD-12 {dil}: silinecekler, boyut ve geri dönüş yolu yazıyor', 'Sales[Note]' in metin and '9' in metin and 'Spare' in metin and 'Power Query' in metin and 'Excel' in metin, metin)
        if dil == 'en': kontrol('DD-12: İngilizcede Türkçe harf yok', not [w for w in metin.split() if any(c in 'ğşıİçöüĞŞÇÖÜ' for c in w)], metin)
        kontrol(f'DD-12 {dil}: yedek baştan seçili, odak vazgeçte', s.is_checked('#liveBak') and s.inner_text('#liveYes') == ('Yedekle ve sil' if dil == 'tr' else 'Back up and delete') and s.evaluate("document.activeElement.id") == 'liveNo'); kontrol(f'DD-12 {dil}: taşma yok', s.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        s.uncheck('#liveBak'); kontrol(f'DD-12 {dil}: yedeksiz silinecekse düğme bunu söyler', s.inner_text('#liveYes') == ('Kalıcı olarak sil' if dil == 'tr' else 'Delete for good')); s.check('#liveBak')
        s.click('#liveYes'); g = s.evaluate('giden[1]')
        kontrol(f'DD-12 {dil}: sorguya çıkarma adımı ve yedek isteği de gider', g['is'] == 'silDene' and g['yedek'] is True and len(g['sorgular']) == 1 and '"Note"' in g['sorgular'][0]['yeni'], g)
        # Özet: silinenler, boşalan yer, karşılaştırma ve yedeğin yeri
        s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0, deneme: {kesin: true, oge: 3, n: 12, ayni: 11, oynak: 1, calismayan: 0, suzgecsiz: 1, eksik: 2, atlanan: 0, yedek: 'C:\\\\r\\\\Sales - yedek.pbix', fark: 0, farkli: []}})", {'name': 'Sales.pbix', 'savedAt': '2026-12-31T14:20:00', 'why': '', 'boyut': [['Sales', 'Amount', 1048576]], 'entries': [{'path': 'Report/Layout', 'b64': b64(json.dumps(DUZEN).encode('utf-16-le'))}, {'path': 'DataModelSchema', 'b64': b64(json.dumps(MODEL).encode())}]})
        bekle(s, "!!document.querySelector('#liveSum')"); kontrol(f'DD-13 {dil}: sonuç panelin başında görünür', s.evaluate("document.querySelector('#panel').scrollTop === 0")); m = s.inner_text('#liveTried'); kontrol(f'DD-13 {dil}: yedeğin yeri ve uygulanamayan süzgeç yazıyor', 'Sales - yedek.pbix' in m and '12 / 12' in m.replace(' of ', ' / '), m)
        with s.expect_download() as d: s.click('#liveSum')
        h = open(d.value.path(), encoding='utf-8').read(); kontrol(f'DD-13 {dil}: özet indi', 'Spare' in h and 'Sales[Note]' in h and '11 / 12' in h and '8,0 MB' in h.replace('8.0', '8,0') and 'Sales - yedek.pbix' in h and '<script' not in h, h[:1500])
        if dil == 'en': kontrol('DD-13: özette Türkçe harf yok', not [w for w in h.split('</style>')[1].replace('yedek', '').split() if any(c in 'ğşıİçöüĞŞÇÖÜ' for c in w)], h[-900:])
        o = b.new_page(viewport={'width': 800, 'height': 900}); o.set_content(h); o.screenshot(path=str(KOK / f'dist/ozet-{dil}.png')); o.close(); s.close()
    s = b.new_page(locale='tr-TR', viewport={'width': 1280, 'height': 820})
    s.add_init_script(TAKLIT)
    s.goto(Path(KOK / 'dist/desktop-dugmesi/measure-sieve.html').as_uri())
    model = json.loads(json.dumps(MODEL))
    model['model']['tables'][0]['columns'].append({'name': 'Order ID', 'dataType': 'int64', 'sourceColumn': 'Order ID', 'summarizeBy': 'sum'})
    model['model']['tables'][0]['measures'] = [{'name': 'Revenue', 'expression': 'SUM(Sales[Amount]) / SUM(Sales[Order ID])', 'formatString': '0.0'}, {'name': 'Zor', 'expression': '[Revenue] / [Revenue] + 1', 'formatString': '0.0'}]
    duzen = json.loads(json.dumps(DUZEN))
    c = json.loads(duzen['sections'][0]['visualContainers'][0]['config'])
    for q in ({'Measure': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': 'Zor'}, 'Name': 'Sales.Zor'}, {'Column': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': 'Order ID'}, 'Name': 'Sales.Order ID'}):
        c['singleVisual']['prototypeQuery']['Select'].append(q)
    duzen['sections'][0]['visualContainers'][0]['config'] = json.dumps(c)
    veri = {'name': 'Sales.pbix', 'savedAt': '2026-12-31T14:20:00', 'why': '', 'entries': [{'path': 'Report/Layout', 'b64': b64(json.dumps(duzen).encode('utf-16-le'))}, {'path': 'DataModelSchema', 'b64': b64(json.dumps(model).encode())}]}
    s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
    s.wait_for_selector('html.hazir')
    s.click('#mode-doc')
    s.click('[data-dtab=health]')
    s.click('[data-rule=divide] summary')
    s.click('[data-fix=divide]')
    y = s.inner_text('#fixAsk')
    kontrol('DD-08: yapılacak değişiklik önceden yazıyor, onaysız gitmez', 'DIVIDE(SUM(Sales[Amount]), SUM(Sales[Order ID]))' in y and 'Zor' not in y and len(s.evaluate('giden')) == 1, y)
    kontrol('DD-08: düzeltilemeyen formül söyleniyor', '1 tanesinin formülü' in s.inner_text('[data-rule=divide]'), s.inner_text('[data-rule=divide]'))
    s.screenshot(path=str(KOK / 'dist/dd08.png'))
    s.click('#fixNo')
    kontrol('DD-08: vazgeçince bir şey gitmez', s.locator('#fixAsk').count() == 0 and len(s.evaluate('giden')) == 1)
    s.click('[data-fix=divide]')
    s.click('#fixYes')
    kontrol('DD-08: formül eski ve yeni hâliyle gider', s.evaluate('giden[1]') == {'is': 'duzelt', 'duzeltmeler': [{'tur': 'formul', 'tablo': 'Sales', 'ad': 'Revenue', 'eski': 'SUM(Sales[Amount]) / SUM(Sales[Order ID])', 'yeni': 'DIVIDE(SUM(Sales[Amount]), SUM(Sales[Order ID]))'}]}, s.evaluate('giden'))
    kontrol('DD-08: iş sürerken ikinci düzeltme başlatılamaz', s.locator('[data-fix=sumId]').is_disabled())
    model['model']['tables'][0]['measures'][0]['expression'] = 'DIVIDE(SUM(Sales[Amount]), SUM(Sales[Order ID]))'
    veri['entries'][1]['b64'] = b64(json.dumps(model).encode())
    s.evaluate("v => gelen({is: 'veri', veri: v, geri: 1, geriTur: 'duzelt', duzelen: 1})", veri)
    s.wait_for_selector('#fixUndo')
    kontrol('DD-08: yapıldı yazısı ve geri alma; silme düğmesi karışmıyor', '1 değişiklik yapıldı' in s.inner_text('#docBody') and s.locator('#liveUndo').count() == 0, s.inner_text('#docBody')[:300])
    s.click('[data-rule=sumId] summary')
    s.click('[data-fix=sumId]')
    s.click('#fixYes')
    kontrol('DD-08: toplama kapatma gider', s.evaluate('giden[2].duzeltmeler') == [{'tur': 'toplama', 'tablo': 'Sales', 'ad': 'Order ID', 'eski': 'sum', 'yeni': 'none'}], s.evaluate('giden[2]'))
    s.evaluate("() => gelen({is: 'hata', kod: '', metin: 'deneme nedeni'})")
    s.wait_for_selector('#docBody [role=alert]')
    kontrol('DD-08: olmayınca nedeni yazar', 'deneme nedeni' in s.inner_text('#docBody'), s.inner_text('#docBody')[:300])
    # DD-09: Düzenle sekmesi (1 Ocak 2027)
    say = lambda: len(s.evaluate('giden'))
    model['model']['tables'][0]['measures'] = [{'name': 'Revenue', 'expression': 'SUM(Sales[Amount])'}, {'name': 'Ciro', 'expression': 'SUM( Sales[Amount] )'}, {'name': 'Yarım', 'expression': '[Ciro] / 2'}, {'name': 'Zor', 'expression': '[Yarım] + 1', 'formatString': '0.0'}]
    veri['entries'][1]['b64'] = b64(json.dumps(model).encode())
    s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
    s.wait_for_timeout(300)
    s.click('[data-dtab=edit]')
    ilk = say()
    s.select_option('#edId', label='Zor · Sales')
    s.fill('#edName', 'Kolay')
    s.click('#edRen')
    kontrol('DD-09: görselde kullanılan ölçünün adı değişmez, nedeni yazar', s.locator('#edYes').count() == 0 and 'Page 1' in s.inner_text('#docBody'), s.inner_text('#docBody')[:500])
    s.select_option('#edId', label='Yarım · Sales')
    s.fill('#edName', 'Half')
    s.click('#edRen')
    kontrol('DD-09: ad değişikliği önce listelenir, onaysız gitmez', '[Half] + 1' in s.inner_text('#edAsk') and say() == ilk, s.inner_text('#docBody')[:500])
    s.click('#edNo')
    kontrol('DD-09: vazgeçince yazılanlar durur', s.locator('#edAsk').count() == 0 and s.input_value('#edName') == 'Half' and say() == ilk)
    s.click('#edRen')
    s.screenshot(path=str(KOK / 'dist/dd09.png'), full_page=True)
    s.click('#edYes')
    kontrol('DD-09: formül ve ad birlikte gider', s.evaluate('giden[giden.length - 1]') == {'is': 'duzelt', 'duzeltmeler': [{'tur': 'formul', 'tablo': 'Sales', 'ad': 'Zor', 'eski': '[Yarım] + 1', 'yeni': '[Half] + 1'}, {'tur': 'ad', 'tablo': 'Sales', 'ad': 'Yarım', 'eski': 'Yarım', 'yeni': 'Half'}]}, s.evaluate('giden[giden.length - 1]'))
    kontrol('DD-09: iş sürerken ikinci iş başlatılamaz', s.locator('#edProp').is_disabled())
    s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
    s.wait_for_timeout(300)
    s.click('[data-edmerge]')
    kontrol('DD-09: birleştirme silineni ve bağlanan formülü yazar', 'Ciro' in s.inner_text('#edAsk') and '[Revenue] / 2' in s.inner_text('#edAsk'), s.inner_text('#docBody')[-900:])
    s.click('#edNo')
    s.fill('#edSearch', 'yar')
    s.click('#edAll')
    s.fill('#edFolder', 'Ana\\Alt')
    s.click('#edProp')
    s.click('#edYes')
    kontrol('DD-09: toplu özellik yalnız aranan ve seçilen ölçüye gider', s.evaluate('giden[giden.length - 1].duzeltmeler') == [{'tur': 'klasor', 'tablo': 'Sales', 'ad': 'Yarım', 'eski': '', 'yeni': 'Ana\\Alt'}], s.evaluate('giden[giden.length - 1]'))
    s.set_viewport_size({'width': 760, 'height': 700})
    kontrol('DD-09: dar pencerede yatay taşma yok', s.evaluate('document.documentElement.scrollWidth <= innerWidth'), s.evaluate('document.documentElement.scrollWidth'))
    s.close()
    b.close()
print('\n' + ('KIRMIZI: ' + ', '.join(HATA) if HATA else 'Hepsi geçti.'))
sys.exit(1 if HATA else 0)
