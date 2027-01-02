#!/usr/bin/env python3
"""Ekip ayarları gerçek tarayıcıda: bulguyu bilerek kabul et, geri al, dosyayı indir, sayfayı yenile, dosyayı yükle; özel kural; klavye odağı; TR ve EN, 390 ve 1280 px.
Masaüstü penceresi: raporun yanına kaydetme, arada değişen dosya. Önce: node tools/build-artifact.mjs --desktop
Kullanım: python3 tests/ekran/ayarlar_testi.py [--adres http://localhost:8080/] [--goruntu klasör]"""
import base64
import functools
import http.server
import json
import sys
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
HATA = []


def kontrol(ad, kosul, ayrinti=''):
    print(('  ok  ' if kosul else 'HATA  ') + ad + ('' if kosul else f'  ({ayrinti})'))
    if not kosul:
        HATA.append(ad)


MODEL = {'model': {'tables': [{'name': 'Satış', 'columns': [{'name': 'Tutar', 'dataType': 'double', 'sourceColumn': 'Tutar'}],
         'measures': [{'name': 'Oran A', 'expression': 'SUM(Satış[Tutar]) / COUNTROWS(Satış)', 'formatString': '0.0'}, {'name': 'Oran B', 'expression': 'SUM(Satış[Tutar]) / MAX(Satış[Tutar])', 'formatString': '0.0'}, {'name': 'Yedek', 'expression': '1+1'}],
         'partitions': [{'mode': 'import', 'source': {'type': 'm', 'expression': '#table({}, {})'}}]}]}}
GORSEL = {'name': 'v', 'singleVisual': {'visualType': 'card', 'prototypeQuery': {'From': [{'Name': 's', 'Entity': 'Satış'}], 'Select': [{'Measure': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': n}} for n in ('Oran A', 'Oran B')]}}}
RAPOR = {'sections': [{'name': 'a', 'displayName': 'Özet', 'width': 1280, 'height': 720, 'visualContainers': [{'x': 0, 'y': 0, 'width': 200, 'height': 100, 'config': json.dumps(GORSEL)}]}]}
dosya = lambda ad, j: {'name': ad, 'mimeType': 'application/json', 'buffer': (j if isinstance(j, str) else json.dumps(j)).encode()}


class Sessiz(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def tarayici(br, adres, dil, en, goruntu):
    print(f'{dil} {en} px')
    tr = dil == 'tr-TR'
    c = br.new_context(locale=dil, viewport={'width': en, 'height': 820}, accept_downloads=True)
    p = c.new_page()
    hatalar = []
    p.on('pageerror', lambda e: hatalar.append(str(e)))

    def ac():
        p.goto(adres)
        p.wait_for_function('() => window.__sieve && window.__sieve.state.res')
        p.set_input_files('#fileInput', [dosya('model.bim', MODEL), dosya('report.json', RAPOR)])
        p.wait_for_function("() => !window.__sieve.state.busy && window.__sieve.state.res.items.some(n => n.name === 'Oran A')")

    saglik = lambda: (p.click('#mode-doc'), p.click('[data-dtab=health]'))
    sayi = lambda: p.evaluate("(document.querySelector('[data-rule=divide] .tag') || {}).textContent || '0'")
    odak = lambda sec: p.evaluate("s => !!document.activeElement && document.activeElement.matches(s)", sec)
    ac()
    saglik()
    kontrol('İki bölme bulgusu var', sayi() == '2', sayi())
    p.fill('#hFind', 'oran b')
    p.wait_for_function("() => (document.querySelector('[data-rule=divide] .tag') || {}).textContent === '1'")
    kontrol('Arama yalnız eşleşeni bırakır, odak kutuda kalır', 'Oran A' not in p.inner_text('[data-rule=divide]') and odak('#hFind'))
    p.click('[data-rule=divide] [data-fx]')
    kontrol('Formül bulgunun altında açılır', 'MAX(Satış[Tutar])' in p.inner_text('pre.hfx') and p.get_attribute('[data-rule=divide] [data-fx]', 'aria-expanded') == 'true')
    p.click('[data-rule=divide] [data-fx]')
    kontrol('İkinci basışta kapanır', p.locator('pre.hfx').count() == 0)
    p.fill('#hFind', '')
    p.wait_for_function("() => (document.querySelector('[data-rule=divide] .tag') || {}).textContent === '2'")
    if p.get_attribute('[data-rule=divide]', 'open') is None:   # arama açık bıraktıysa yeniden basmak kapatır
        p.click('[data-rule=divide] summary')
    p.click('[data-ok=divide][data-i="0"]')
    kontrol('Neden kutusu açılır, odak içinde', odak('#okReason'))
    p.click('#okNo')
    kontrol('Vazgeçince odak düğmeye döner', p.locator('#okForm').count() == 0 and odak('[data-ok=divide][data-i="0"]'))
    p.click('[data-ok=divide][data-i="0"]')
    p.fill('#okReason', 'Satır sayısı <b>sıfır</b> olmaz')
    if goruntu:
        p.screenshot(path=f'{goruntu}/kutu-{dil}-{en}.png')
    p.keyboard.press('Enter')
    kontrol('Kabul edilen sayımdan düştü, öteki kaldı', sayi() == '1' and 'Oran B' in p.inner_text('[data-rule=divide]'), sayi())
    kontrol('Kararın yalnız bu sayfada olduğu yazar', p.locator('#setDirty').is_visible())
    p.click('#setDone summary')
    kontrol('Nedeniyle listede durur, biçim sızmaz', 'Oran A' in p.inner_text('#setDone') and '<b>sıfır</b>' in p.inner_text('#setDone'), p.inner_text('#setDone'))
    if goruntu:
        p.locator('#setDone').scroll_into_view_if_needed()
        p.screenshot(path=f'{goruntu}/liste-{dil}-{en}.png')
    kontrol('Yana kayma yok', p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
    with p.expect_download() as d:
        p.click('#setDown')
    metin = Path(d.value.path()).read_text('utf8')
    kontrol('İndirilen dosya', d.value.suggested_filename == 'measure-sieve.json' and json.loads(metin)['accepted'] == [{'rule': 'divide', 'item': 'Oran A', 'model': 'model', 'reason': 'Satır sayısı <b>sıfır</b> olmaz'}], metin)
    p.click('[data-okundo="0"]')
    kontrol('Geri alınca bulgu döner', sayi() == '2' and p.locator('#setDone').count() == 0)

    print(' yeniden açılış')
    ac()
    saglik()
    kontrol('Yenilenen sayfada karar yok', sayi() == '2')
    p.set_input_files('#setInput', dosya('measure-sieve.json', metin))
    p.wait_for_selector('#setDone')
    kontrol('Dosya yüklenince karar döner, kaydedilmemiş sayılmaz', sayi() == '1' and p.locator('#setDirty').count() == 0)
    j = json.loads(metin)
    j['rules'] = [{'id': 'alt', 'title': 'Ölçü adı "Oran" ile başlamaz', 'why': 'Ekip kararı', 'on': 'measure', 'severity': 'high', 'must': [{'field': 'name', 'matches': '^Oran', 'not': True}]}]
    p.set_input_files('#setInput', dosya('measure-sieve.json', j))
    p.wait_for_selector('[data-rule=alt]')
    kontrol('Kuruma özel kural en üstte çıkar', p.evaluate("document.querySelector('.hrule').dataset.rule") == 'alt' and 'Ekip kararı' in p.evaluate("document.querySelector('[data-rule=alt]').textContent"))
    p.set_input_files('#setInput', dosya('measure-sieve.json', '{bozuk'))
    p.wait_for_selector('#setMsg .warn')
    kontrol('Bozuk dosya söylenir, eski ayar durur', sayi() == '1' and p.locator('[data-rule=alt]').count() == 1)

    print(' hazır kural dosyası')
    bpa = [{'ID': 'ACIKLAMA', 'Name': 'Açıklaması olmayan ölçü', 'Severity': 2, 'Scope': 'Measure', 'Expression': 'string.IsNullOrWhitespace(Description)'}, {'ID': 'BOZUK', 'Name': 'Bilinmeyen özellik', 'Severity': 1, 'Scope': 'Measure', 'Expression': 'Yok = 1'}]
    p.set_input_files('#setInput', dosya('BPARules.json', bpa))
    p.wait_for_selector('[data-rule=ACIKLAMA]')
    kontrol('Kural dosyası ayarın yanına eklendi, en altta', p.evaluate("[...document.querySelectorAll('.hrule[data-rule]')].pop().dataset.rule") == 'ACIKLAMA' and p.locator('[data-rule=alt]').count() == 1)
    kontrol('Çalıştırılamayan kural nedeniyle yazar', 'Yok' in p.evaluate("document.querySelector('#bpaSkip').textContent"))
    p.click('[data-rule=ACIKLAMA] summary')
    p.click('[data-ok=ACIKLAMA][data-i="0"]')
    p.keyboard.press('Enter')
    with p.expect_download() as d:
        p.click('#setDown')
    yeni = json.loads(Path(d.value.path()).read_text('utf8'))
    kontrol('Kaydedilen dosya kural dosyasının adını ve kabulü taşır', yeni.get('bpaFiles') == ['BPARules.json'] and any(a['rule'] == 'ACIKLAMA' for a in yeni['accepted']) and yeni['rules'][0]['id'] == 'alt', yeni)
    if goruntu:
        p.locator('[data-rule=ACIKLAMA]').scroll_into_view_if_needed()
        p.screenshot(path=f'{goruntu}/bpa-{dil}-{en}.png')
    kontrol('Kural dosyasıyla da yana kayma yok', p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
    ac()
    p.set_input_files('#fileInput', dosya('ekip-kurallari.json', bpa))
    p.wait_for_function("() => window.__sieve.state.setBpa.length === 1")
    saglik()
    kontrol('Ana ekrandan bırakılan kural dosyası modelin yerine geçmez', p.locator('[data-rule=ACIKLAMA]').count() == 1 and p.evaluate("window.__sieve.state.res.items.some(n => n.name === 'Yedek')"))

    print(' bilerek tut')
    p.click('#mode-clean')
    kontrol('Ana ekranda da dosya seçiciyle yüklenir', True)
    p.set_input_files('#fileInput', dosya('measure-sieve.json', {'accepted': [{'rule': 'unused', 'item': 'Yedek'}]}))
    p.wait_for_function("() => document.querySelector('#list').textContent.includes('" + ('bilerek tutuluyor' if tr else 'kept on purpose') + "')")
    kontrol('Ayar dosyası modelin yerine geçmedi', p.evaluate("window.__sieve.state.res.items.some(n => n.name === 'Yedek')"))
    p.click('#askNo')
    kontrol('Bilerek tutulan ölçü silme adayı olarak seçilmez', p.locator('[data-sel]:checked').count() == 0)
    if not p.locator('[data-keep]').count():
        p.evaluate("[...document.querySelectorAll('[data-toggle]')].find(b => b.textContent.includes('Yedek')).click()")
    p.click('[data-keep]')
    kontrol('Karar kaldırılır', p.evaluate("!document.querySelector('#list').textContent.includes('" + ('bilerek tutuluyor' if tr else 'kept on purpose') + "')") and odak('[data-keep]'))
    kontrol('Sayfa hatası yok', not hatalar, hatalar)
    c.close()


def pencere(br):
    print('Masaüstü penceresi')
    b64 = lambda b: base64.b64encode(b).decode()
    taklit = "window.chrome=window.chrome||{};window.giden=[];const L=[];window.chrome.webview={postMessage:m=>giden.push(m),addEventListener:(a,f)=>L.push(f)};window.gelen=m=>L.forEach(f=>f({data:m}))"
    s = br.new_page(locale='tr-TR', viewport={'width': 1280, 'height': 820})
    s.add_init_script(taklit)
    s.goto(Path(KOK / 'dist/desktop-dugmesi/measure-sieve.html').as_uri())
    eski = json.dumps({'accepted': [{'rule': 'divide', 'item': 'Oran B'}]})
    veri = {'name': 'Satış.pbix', 'savedAt': '2026-12-31T14:20:00', 'why': '', 'ayar': eski, 'entries': [{'path': 'Report/Layout', 'b64': b64(json.dumps(RAPOR).encode('utf-16-le'))}, {'path': 'DataModelSchema', 'b64': b64(json.dumps(MODEL).encode())}]}
    s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", veri)
    s.wait_for_selector('html.hazir')
    s.click('#mode-doc')
    s.click('[data-dtab=health]')
    sayi = lambda: s.evaluate("(document.querySelector('[data-rule=divide] .tag') || {}).textContent || '0'")
    kontrol('Raporun yanındaki dosya kendiliğinden okunur', sayi() == '1', sayi())
    s.click('[data-rule=divide] summary')
    s.click('[data-ok=divide]')
    s.keyboard.press('Enter')
    s.click('#setSave')
    g = s.evaluate('giden[giden.length-1]')
    kontrol('Kaydetme iletisi: yeni metin ve okunan eski metin', g['is'] == 'ayar' and g['onceki'] == eski and [a['item'] for a in json.loads(g['metin'])['accepted']] == ['Oran B', 'Oran A'], g)
    baska = json.dumps({'accepted': [], 'off': ['noAlt']})
    s.evaluate("m => gelen({is: 'ayar', kod: 'degisti', ad: 'C:/r/measure-sieve.json', metin: m})", baska)
    s.wait_for_selector('#setMsg .warn')
    kontrol('Arada değişen dosya okunur, karar kaybolmaz', sayi() == '1' and 'Oran B' in s.evaluate("document.querySelector('[data-rule=divide]').textContent") and s.locator('#setDirty').count() == 1)
    s.click('#setSave')
    g = s.evaluate('giden[giden.length-1]')
    kontrol('İkinci kayıt arkadaşının değişikliğini de taşır', g['onceki'] == baska and json.loads(g['metin'])['off'] == ['noAlt'] and len(json.loads(g['metin'])['accepted']) == 1, g)
    s.evaluate("m => gelen({is: 'ayar', ad: 'C:/r/measure-sieve.json', metin: m})", g['metin'])
    kontrol('Kaydedildi, bekleyen değişiklik kalmadı', s.locator('#setDirty').count() == 0 and sayi() == '1' and 'C:/r/measure-sieve.json' in s.inner_text('#setMsg'))
    s.evaluate("v => gelen({is: 'veri', veri: v, geri: 0})", {**veri, 'ayar': g['metin']})
    s.wait_for_timeout(300)
    kontrol('Yenilemeden sonra karar duruyor', sayi() == '1' and s.evaluate('window.__sieve.state.settings.accepted.length') == 1)
    s.close()


def main():
    al = lambda a: sys.argv[sys.argv.index(a) + 1] if a in sys.argv else None
    adres = al('--adres')
    if not adres:
        s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Sessiz, directory=str(KOK / 'web')))
        threading.Thread(target=s.serve_forever, daemon=True).start()
        adres = f'http://127.0.0.1:{s.server_port}/'
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        for dil, en in (('tr-TR', 1280), ('en-US', 390)):
            tarayici(br, adres, dil, en, al('--goruntu'))
        if (KOK / 'dist/desktop-dugmesi/measure-sieve.html').exists():
            pencere(br)
        else:
            kontrol('Masaüstü sayfası derlenmiş', False, 'node tools/build-artifact.mjs --desktop')
        br.close()
    print('Hepsi geçti' if not HATA else f'{len(HATA)} hata')
    sys.exit(1 if HATA else 0)


if __name__ == '__main__':
    main()
