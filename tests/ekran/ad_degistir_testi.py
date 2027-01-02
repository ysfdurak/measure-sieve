#!/usr/bin/env python3
"""Dosyada ad değiştirme gerçek tarayıcıda (2 Ocak 2027): PBIP ZIP'i yüklenir, görselde kullanılan ölçünün adı değişir, indirilen kopya yeniden yüklenince yeni ad kullanılıyor görünür.
AD-01  Düzenle sekmesi dosyada vardır, örnek rapor ve kullanım sayısı yazar.
AD-02  Kullanılan ad ve boş ad engellenir, nedeni yazar; kopya çıkmaz.
AD-03  Kopya iner; yeniden yüklenince eski ad yok, yeni ad raporda kullanılıyor, kırık alan yok.
AD-04  Ölçü ya da ad değişince eski kopyanın düğmesi kalkar. 390 pikselde taşma yok. İngilizcede Türkçe harf kalmaz.
Kullanım: python3 tests/ekran/ad_degistir_testi.py --adres http://localhost:8080/
"""
import io
import json
import sys
import zipfile

from playwright.sync_api import sync_playwright

ADRES = sys.argv[sys.argv.index('--adres') + 1] if '--adres' in sys.argv else 'http://localhost:8080/'
HATA = []


def kontrol(ad, kosul, ayrinti=''):
    print(('  ok  ' if kosul else 'HATA  ') + ad + ('' if kosul else f'  ({ayrinti})'))
    if not kosul:
        HATA.append(ad)


def bekle(s, ifade):
    for _ in range(200):
        if s.evaluate(ifade): return
        s.wait_for_timeout(100)
    raise SystemExit('Beklenen olmadı: ' + ifade)


def pbip():
    alan = {'Measure': {'Expression': {'SourceRef': {'Entity': 'Sales'}}, 'Property': 'Revenue'}}
    dosya = {
        'R.pbip': json.dumps({'version': '1.0', 'artifacts': [{'report': {'path': 'R.Report'}}]}),
        'R.SemanticModel/definition.pbism': '{"version":"4.0"}',
        'R.SemanticModel/definition/model.tmdl': 'model Model\n\tculture: en-US\n\nref table Sales\n',
        'R.SemanticModel/definition/tables/Sales.tmdl': "table Sales\n\n\tmeasure Revenue = SUM(Sales[Amount])\n\t\tformatString: 0\n\n\tmeasure Margin =\n\t\t\t// [Revenue] note\n\t\t\tDIVIDE([Revenue], 2)\n\n\tcolumn Amount\n\t\tdataType: double\n\t\tsummarizeBy: sum\n\t\tsourceColumn: Amount\n\n\tpartition p = m\n\t\tmode: import\n\t\tsource =\n\t\t\t\tlet\n\t\t\t\t    S = Table.SelectColumns(X, {\"Amount\"}), Y = S[Revenue]\n\t\t\t\tin\n\t\t\t\t    S\n",
        'R.Report/definition.pbir': json.dumps({'version': '4.0', 'datasetReference': {'byPath': {'path': '../R.SemanticModel'}}}),
        'R.Report/definition/report.json': '{}', 'R.Report/definition/version.json': '{"version":"2.0.0"}',
        'R.Report/definition/pages/pages.json': json.dumps({'pageOrder': ['p1']}), 'R.Report/definition/pages/p1/page.json': json.dumps({'name': 'p1', 'displayName': 'Page 1', 'width': 1280, 'height': 720}),
        'R.Report/definition/pages/p1/visuals/v1/visual.json': json.dumps({'name': 'v1', 'position': {'x': 0, 'y': 0, 'width': 100, 'height': 100}, 'visual': {'visualType': 'card', 'query': {'queryState': {'Values': {'projections': [{'field': alan, 'queryRef': 'Sales.Revenue', 'nativeQueryRef': 'Revenue'}]}}}}}, indent=2),
    }
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w') as z:
        for ad, metin in dosya.items(): z.writestr(ad, metin)
    return b.getvalue()


def yukle(s, veri, ad='R.zip'):
    s.set_input_files('#fileInput', {'name': ad, 'mimeType': 'application/zip', 'buffer': veri})
    bekle(s, "!window.__sieve.state.sample && !!window.__sieve.state.res && window.__sieve.state.res.hasModel")


with sync_playwright() as pw:
    b = pw.chromium.launch()
    for dil, en in (('tr', 1280), ('en', 390)):
        s = b.new_page(locale='tr-TR' if dil == 'tr' else 'en-GB', viewport={'width': en, 'height': 800}, accept_downloads=True); hata = []
        s.on('pageerror', lambda e: hata.append(str(e)))
        s.goto(ADRES + ('?lang=en' if dil == 'en' else '')); s.wait_for_selector('#list .row'); yukle(s, pbip())
        s.click('#mode-doc'); s.click('[data-dtab=edit]')
        sec = s.evaluate("String(window.__sieve.state.res.nodes.find(n => n.name === 'Revenue').id)")
        s.select_option('#edId', sec); s.wait_for_timeout(100)
        kontrol(f'AD-01 {dil}: kullanım sayısı yazıyor', '1' in s.inner_text('#rcUse'), s.inner_text('#docBody'))
        s.fill('#edName', 'margin'); s.click('#rcGo'); bekle(s, "!!document.querySelector('#docBody [role=alert]')")
        kontrol(f'AD-02 {dil}: kullanılan ad engellendi', 'Margin' in s.inner_text('#docBody [role=alert]') and s.locator('#rcSave').count() == 0, s.inner_text('#docBody'))
        s.fill('#edName', ''); s.click('#rcGo'); kontrol(f'AD-02 {dil}: boş ad engellendi', s.locator('#docBody [role=alert]').count() == 1)
        s.fill('#edName', "Net 'satış' ]1"); s.click('#rcGo'); s.wait_for_selector('#rcSave', timeout=15000)
        metin = s.inner_text('#docBody')
        if dil == 'en': kontrol('AD-04: İngilizcede Türkçe harf yok', not [w for w in metin.replace("Net 'satış' ]1", '').split() if any(c in 'ğşıİçöüĞŞÇÖÜ' for c in w)], metin)
        kontrol(f'AD-04 {dil}: yatay taşma yok', s.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        with s.expect_download() as d: s.click('#rcSave')
        yol = d.value.path(); z = zipfile.ZipFile(yol); t = z.read('R.SemanticModel/definition/tables/Sales.tmdl').decode(); g = z.read('R.Report/definition/pages/p1/visuals/v1/visual.json').decode()
        kontrol(f'AD-03 {dil}: model ve görsel birlikte değişti, yorum ve Power Query durdu', "measure 'Net ''satış'' ]1' =" in t and "DIVIDE([Net 'satış' ]]1], 2)" in t and '// [Revenue] note' in t and 'S[Revenue]' in t and 'Revenue' not in g and g.startswith('{\n  "'), t + g)
        s.fill('#edName', 'Baska'); kontrol(f'AD-04 {dil}: ad değişince eski kopya kalktı', s.locator('#rcSave').count() == 0)
        yukle(s, open(yol, 'rb').read(), 'kopya.zip'); bekle(s, "window.__sieve.state.res.nodes.some(n => n.name.startsWith('Net'))")
        r = s.evaluate("(() => { const R = window.__sieve.state.res, n = R.nodes.find(x => x.name.startsWith('Net')); return [n.status, n.usages.length, n.usedBy.size, R.missing.length, R.broken.length, R.nodes.some(x => x.name === 'Revenue')]; })()")
        kontrol(f'AD-03 {dil}: kopya yeniden yüklenince her şey yerinde', r == ['used', 1, 1, 0, 0, False], r)
        kontrol(f'{dil}: sayfa hatası yok', not hata, hata[:2]); s.close()
    b.close()
if HATA: print('\nKIRMIZI: ' + ', '.join(HATA)); sys.exit(1)
