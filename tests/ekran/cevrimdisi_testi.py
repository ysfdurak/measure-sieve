#!/usr/bin/env python3
"""Çevrimdışı çalışma gerçek tarayıcıda (26 Aralık 2026):
CVD-01  İlk açılıştan sonra internet kesilince sayfa yeniden açılır ve örnek model çözümlenir.
CVD-02  İnternetsizken İngilizce adres (?lang=en) de açılır.
CVD-03  Uygulama bir alt klasöre kurulmuşken de (kurum kiti) aynı şekilde çalışır.
CVD-04  İnternetsizken yüklenen dosya çözümlenir (dosya okuma ağ istemez).

Kullanım: python3 tests/ekran/cevrimdisi_testi.py   (web/ klasörünü kendisi sunar ve service worker'ı kendisi kaydeder; uygulama yalnız HTTPS'te kaydeder)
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


def pbit():
    model = {'name': 'm', 'compatibilityLevel': 1550, 'model': {'culture': 'tr-TR', 'tables': [{
        'name': 'Satış', 'columns': [{'name': 'Tutar', 'dataType': 'double', 'sourceColumn': 'Tutar'}],
        'measures': [{'name': 'Kullanılan', 'expression': 'SUM(Satış[Tutar])'}, {'name': 'Eski Oran', 'expression': '1+1'}],
        'partitions': [{'name': 'p', 'mode': 'import', 'source': {'type': 'm', 'expression': 'let S = 1 in S'}}]}]}}
    gorsel = {'config': json.dumps({'name': 'v', 'singleVisual': {'visualType': 'card', 'prototypeQuery': {
        'From': [{'Name': 's', 'Entity': 'Satış'}],
        'Select': [{'Measure': {'Expression': {'SourceRef': {'Source': 's'}}, 'Property': 'Kullanılan'}, 'Name': 'Satış.Kullanılan'}]}}})}
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('DataModelSchema', json.dumps(model).encode('utf-16-le'))
        z.writestr('Report/Layout', json.dumps({'sections': [{'name': 'v', 'displayName': 'Sayfa', 'visualContainers': [gorsel]}]}).encode('utf-16-le'))
    return {'name': 'bir.pbit', 'mimeType': 'application/zip', 'buffer': b.getvalue()}


class Sunucu(http.server.SimpleHTTPRequestHandler):
    """web/ klasörünü hem kökten hem /alt/ ön ekiyle sunar (alt klasöre kurulum)."""
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webmanifest': 'application/manifest+json'}

    def translate_path(self, path):
        if path.startswith('/alt/'):
            path = path[4:]
        return super().translate_path(path)

    def end_headers(self):
        # Tarayıcının kendi HTTP önbelleği devreye girmesin: test, dosyanın service worker önbelleğinden geldiğini
        # sınamalı. Bu satır yokken önbellek listesinden bir dosya silinse de test geçiyordu (ters deneyle görüldü).
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def log_message(self, *a):
        pass


def dene(br, adres, ad):
    ctx = br.new_context(locale='tr-TR', viewport={'width': 1280, 'height': 860})
    p = ctx.new_page()
    hatalar = []
    p.on('pageerror', lambda e: hatalar.append(str(e)))
    p.goto(adres)
    p.wait_for_function('() => window.__sieve && window.__sieve.state.res')
    # Uygulama worker'ı yalnız HTTPS'te kaydeder; burada (localhost) test kendisi kaydeder. Sınanan sw.js ve önbellek listesidir.
    p.evaluate("() => navigator.serviceWorker.register('sw.js')")
    # Service worker kurulup sayfayı devralana kadar bekle; önbellek listesinin tamamı inmiş olur.
    p.wait_for_function('() => navigator.serviceWorker && navigator.serviceWorker.controller', timeout=30000)
    p.evaluate('() => navigator.serviceWorker.ready')
    ctx.set_offline(True)
    dis = []
    # Sayfadan ayrılırken tarayıcının iptal ettiği istek başarısız sayılmaz; Playwright 1.66 bunu bildirir (28 Aralık 2026, sorgu-haritasi)
    p.on('requestfailed', lambda r: None if 'ERR_ABORTED' in (r.failure or '') else dis.append(r.url))

    p.reload()
    p.wait_for_function('() => window.__sieve && window.__sieve.state.res', timeout=30000)
    kontrol(f'{ad}: internetsiz yeniden açılır, örnek model çözümlenir', p.locator('#sources .source.sample').count() == 1 and p.locator('#list').inner_text().strip() != '', p.locator('#list').inner_text()[:80])
    kontrol(f'{ad}: internetsizken başarısız istek yok', not dis, dis[:3])

    p.goto(adres + '?lang=en')
    p.wait_for_function('() => window.__sieve && window.__sieve.state.res', timeout=30000)
    kontrol(f'{ad}: internetsiz İngilizce adres açılır', p.evaluate('() => document.documentElement.lang') == 'en', p.evaluate('() => document.documentElement.lang'))

    p.set_input_files('#fileInput', [pbit()])
    p.wait_for_timeout(300)
    p.wait_for_function('() => !window.__sieve.state.busy', timeout=60000)
    kontrol(f'{ad}: internetsizken yüklenen dosya çözümlenir', p.locator('#sources .source.sample').count() == 0 and 'bir.pbit' in p.inner_text('#sources'), p.inner_text('#sources')[:80])
    kontrol(f'{ad}: sayfa hatası yok', not hatalar, hatalar[:2])
    ctx.close()


def main():
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Sunucu, directory=str(KOK / 'web')))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    kok = f'http://localhost:{s.server_port}/'
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        print('CVD kökte')
        dene(br, kok, 'kök')
        print('CVD alt klasörde')
        dene(br, kok + 'alt/', 'alt klasör')
        br.close()
    print('\n' + ('%d hata' % len(HATA) if HATA else 'Çevrimdışı testi geçti'))
    sys.exit(1 if HATA else 0)


if __name__ == '__main__':
    main()
