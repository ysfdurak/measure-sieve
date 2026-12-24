#!/usr/bin/env python3
"""Temizlik listesi gerçek tarayıcıda (24 Aralık 2026 denetimi):
MSV-01  Yüzlerce aynı formül grubu asıl listeyi aşağı itmez: ilk 5 grup, gerisi düğmenin altında.
MSV-02  Tek rapor yüklüyken "bozulan bir şey yok" denmez, adaylar kendiliğinden seçilmez; önce başka rapor var mı diye sorulur.

Kullanım: python3 tests/ekran/temizlik_testi.py [--adres http://localhost:8080/]   (adres verilmezse web/ klasörünü kendisi sunar)
"""
import functools
import http.server
import io
import json
import sys
import threading
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parents[2]
HATA = []


def kontrol(ad, kosul, ayrinti=''):
    print(('  ok  ' if kosul else 'HATA  ') + ad + ('' if kosul else f'  ({ayrinti})'))
    if not kosul:
        HATA.append(ad)


def pbit(olculer, gorselde=(), ad='x.pbit', kimlik='v'):
    """Küçük PBIT: tek tablo, verilen ölçüler ve bir kartta kullanılan ölçüler."""
    model = {'name': 'm', 'compatibilityLevel': 1550, 'model': {'culture': 'tr-TR', 'tables': [{
        'name': 'Satış', 'columns': [{'name': 'Tutar', 'dataType': 'double', 'sourceColumn': 'Tutar'}],
        'measures': [{'name': n, 'expression': e} for n, e in olculer],
        'partitions': [{'name': 'p', 'mode': 'import', 'source': {'type': 'm', 'expression': 'let S = 1 in S'}}]}]}}
    gorsel = {'config': json.dumps({'name': kimlik, 'singleVisual': {'visualType': 'card', 'prototypeQuery': {
        'From': [{'Name': 's', 'Entity': 'Satış'}],
        'Select': [{'Measure': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': n}, 'Name': 'Satış.' + n} for n in gorselde]}}})}
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('DataModelSchema', json.dumps(model).encode('utf-16-le'))
        z.writestr('Report/Layout', json.dumps({'sections': [{'name': kimlik, 'displayName': 'Sayfa', 'visualContainers': [gorsel]}]}).encode('utf-16-le'))
    return {'name': ad, 'mimeType': 'application/zip', 'buffer': b.getvalue()}


class Sessiz(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def main():
    if '--adres' in sys.argv:
        adres = sys.argv[sys.argv.index('--adres') + 1]
    else:
        s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Sessiz, directory=str(KOK / 'web')))
        threading.Thread(target=s.serve_forever, daemon=True).start()
        adres = f'http://127.0.0.1:{s.server_port}/'
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        p = br.new_page(locale='tr-TR', viewport={'width': 1280, 'height': 860})
        hatalar = []
        p.on('pageerror', lambda e: hatalar.append(str(e)))
        sayi = lambda sec: p.locator(sec).count()

        def yukle(*dosya):
            p.set_input_files('#fileInput', list(dosya))
            p.wait_for_timeout(300)
            p.wait_for_function('() => !window.__sieve.state.busy', timeout=60000)

        p.goto(adres)
        p.wait_for_function('() => window.__sieve && window.__sieve.state.res')
        kontrol('Örnek modelde soru sorulmaz, adaylar seçili', not sayi('#askReports') and sayi('#panel .order li') == 5, sayi('#panel .order li'))

        print('MSV-02 tek rapor')
        az = [('Kullanılan', 'SUM(Satış[Tutar])'), ('Eski Oran', '1+1'), ('Taslak', '2+2')]
        yukle(pbit(az, ['Kullanılan'], 'bir.pbit'))
        panel = p.inner_text('#panel')
        kontrol('Başka rapor var mı diye sorulur', sayi('#askReports') == 1, panel[:200])
        kontrol('Cevaptan önce aday seçilmez', sayi('[data-sel]:checked') == 0 and sayi('#panel .order li') == 0)
        p.locator('[data-sel]:not([disabled])').first.check()
        kontrol('Elle seçince de "bozulan yok" denmez', 'bozulan bir şey yok' not in p.inner_text('#panel') and sayi('#askReports') == 1)
        p.click('#selNone')
        p.click('#askNo')
        kontrol('"Yok, bu kadar" adayları seçer, soru kalkar', sayi('#panel .order li') == 2 and not sayi('#askReports'), p.inner_text('#panel')[:200])
        kontrol('Cevaptan sonra sonuç yazılır', 'bozulan bir şey yok' in p.inner_text('#panel'))

        print('MSV-02 rapor yok')
        p.click('#reset')
        p.wait_for_timeout(400)
        bos = pbit(az, [], 'bos.pbit')
        with zipfile.ZipFile(io.BytesIO(bos['buffer'])) as z:
            sema = z.read('DataModelSchema')
        b = io.BytesIO()
        with zipfile.ZipFile(b, 'w') as z:
            z.writestr('DataModelSchema', sema)
        yukle({**bos, 'buffer': b.getvalue()})
        kontrol('Rapor yüklü değilse de sorulur, aday seçilmez', sayi('#askReports') == 1 and sayi('[data-sel]:checked') == 0 and 'Hiç rapor yüklü değil' in p.inner_text('#askReports'), p.inner_text('#panel')[:200])

        print('MSV-01 büyük model')
        p.click('#reset')
        p.wait_for_timeout(400)
        cok = [('Kullanılan', 'SUM(Satış[Tutar])')] + [(f'Ölçü {i:04d}', f'SUM(Satış[Tutar]) + {i // 2}' if i < 1120 else f'{i} * {i}') for i in range(4000)]
        yukle(pbit(cok, ['Kullanılan'], 'buyuk.pbit'))
        ust = p.evaluate("() => document.querySelector('[data-sel]').getBoundingClientRect().top + scrollY")
        kontrol('560 grup varken ilk ölçü iki ekran içinde', ust < 1720, round(ust))
        kontrol('İlk 5 grup açık, düğmede toplam sayı', sayi('#notices .jump') == 10 and '560' in p.inner_text('[data-groups=dup]'), (sayi('#notices .jump'), p.inner_text('#notices')[:150]))
        p.click('[data-groups=dup]')
        kontrol('Tümünü göster', sayi('#notices .jump') == 1120, sayi('#notices .jump'))
        p.click('[data-groups=dup]')
        kontrol('Yeniden kısalır', sayi('#notices .jump') == 10)
        kontrol('Sayfa hatası yok', not hatalar, hatalar)
        br.close()
    if HATA:
        sys.exit(f'{len(HATA)} hata: ' + ', '.join(HATA))
    print('Temizlik testi temiz.')


if __name__ == '__main__':
    main()
