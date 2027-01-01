// Pencereyi (WebView2) uzaktan sürer: node pencere.mjs <adım> <çıktı klasörü> [port]
//   ac     liste doldu mu, boyutlar geldi mi, tanıtım bölümü gizli mi
//   sil    adayları seçer, açık modelden siler; silinenleri yazar
//   geri   son silmeyi geri alır
//   duzelt sağlık bulgularını açık modelde düzeltir (gizle, toplama, biçim, formül); duzeltgeri hepsini geri alır
//   degisti model dışarıdan değişmişken silmeyi dener: hiçbir şey silinmemeli
import { writeFile, readFile } from 'node:fs/promises';
const [adim, klasor, port = '9333'] = process.argv.slice(2), bekle = ms => new Promise(r => setTimeout(r, ms));
let sayfa = null;
for (let i = 0; i < 60 && !sayfa; i++) { try { sayfa = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(x => x.type === 'page' && x.url.includes('measure-sieve')); } catch { /* henüz açılmadı */ } if (!sayfa) await bekle(1000); }
if (!sayfa) { console.log('HATA  pencerenin sayfasına bağlanılamadı'); process.exit(1); }
const ws = new WebSocket(sayfa.webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; });
let no = 0; const bekleyen = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); if (bekleyen.has(m.id)) { bekleyen.get(m.id)(m.result); bekleyen.delete(m.id); } };
const cdp = (method, params = {}) => new Promise(r => { const id = ++no; bekleyen.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async s => { const r = await cdp('Runtime.evaluate', { expression: s, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'js'); return r.result.value; };
const ol = async (s, sn = 60) => { for (let i = 0; i < sn * 4; i++) { if (await js(s)) return true; await bekle(250); } return false; };
const resim = async ad => { const r = await cdp('Page.captureScreenshot', { format: 'png' }); await writeFile(`${klasor}/${ad}.png`, Buffer.from(r.data, 'base64')); };
let hata = 0; const K = (ad, ok, ek = '') => { console.log((ok ? '  ok  ' : 'HATA  ') + ad + (ok ? '' : `  (${ek})`)); if (!ok) hata++; };
const olculer = () => js("window.__sieve.state.res.items.filter(n => n.kind === 'measure').map(n => n.name).sort()"), bos = "!window.__sieve.state.live.busy";
const kayit = `${klasor}/silinen.json`;
K('Rapor pencerede okundu', await ol(`document.documentElement.classList.contains('hazir') && ${bos}`), await js("document.body.innerText.slice(0, 400)"));
if (adim === 'ac') {
  const d = await js("(() => { const s = window.__sieve.state, r = document.querySelector('#list .row').getBoundingClientRect(); return { ad: s.desk && s.desk.name, oge: s.res.items.length, boyut: s.res.items.filter(n => n.size > 0).length, sutun: s.res.items.filter(n => n.kind === 'column').length, sayim: s.res.items.filter(n => n.kind === 'column' && n.distinct > 0).length, satir: Math.max(0, ...s.res.tables.map(t => t.rows || 0)), satirUst: Math.round(r.top), yuk: innerHeight, gorunen: [...document.querySelectorAll('#list .row')].filter(x => x.getBoundingClientRect().bottom < innerHeight).length, tanitim: getComputedStyle(document.querySelector('.top')).display, baslik: document.title }; })()");
  console.log(JSON.stringify(d));
  K('Sütun boyutları açık modelden geldi', d.boyut > d.sutun / 2, `${d.boyut}/${d.sutun}`);
  K('Farklı değer ve satır sayımları açık modelden geldi', d.sayim > d.sutun / 2 && d.satir > 100000, `${d.sayim}/${d.sutun}, en büyük tablo ${d.satir}`); // Store Sales: 923.371 satır
  K('Liste ilk ekranda, tanıtım yok', d.tanitim === 'none' && d.satirUst < 260 && d.gorunen >= 5, JSON.stringify(d));
  await resim('pencere-1-liste');
}
if (adim === 'sil' || adim === 'degisti') {
  await js("(() => { const b = document.querySelector('#askNo'); if (b) b.click(); document.querySelector('[data-tab=measure]').click(); document.querySelector('#selCand').click(); })()");
  const once = await olculer(); K('Silinebilecek ölçü var, düğme göründü', await js("!!document.querySelector('#liveDel')"), await js("document.querySelector('#panel').innerText"));
  await js("document.querySelector('#liveDel').click()"); await resim('pencere-2-onay');
  await js("document.querySelector('#liveYes').click()"); K('İşlem bitti', await ol(bos));
  const sonra = await olculer(), giden = once.filter(x => !sonra.includes(x)), yazi = await js("document.querySelector('#panel').innerText"), hataYazi = await js("window.__sieve.state.live.err");
  if (adim === 'sil') { K(`${giden.length} ölçü listeden gitti`, giden.length > 0 && !hataYazi, hataYazi || yazi); K('Geri alma düğmesi göründü', await js("!!document.querySelector('#liveUndo')"), yazi); await writeFile(kayit, JSON.stringify({ once, giden })); await resim('pencere-3-silindi'); }
  else { K('Model değişmişken hiçbir şey silinmedi', giden.length === 0, giden.join()); K('Nedeni yazıyor', /değişmiş|changed/.test(hataYazi), hataYazi || yazi); await resim('pencere-5-degisti'); }
}
if (adim === 'geri') {
  await js("document.querySelector('#liveUndo').click()"); K('İşlem bitti', await ol(bos));
  const s = JSON.parse(await readFile(kayit, 'utf8')); K('Ölçülerin hepsi geri geldi', JSON.stringify(await olculer()) === JSON.stringify(s.once), await js("window.__sieve.state.live.err")); await resim('pencere-4-geri');
}
if (adim === 'duzelt') {
  await js("(() => { const b = document.querySelector('#askNo'); if (b) b.click(); document.querySelector('#mode-doc').click(); document.querySelector('[data-dtab=health]').click(); })()");
  const kodlar = await js("[...document.querySelectorAll('[data-fix]')].map(b => b.dataset.fix)"); K('Düzeltilebilecek bulgu var', kodlar.length > 0, kodlar.join()); let toplam = 0;
  for (const k of kodlar) {
    if (!await js(`(() => { const b = document.querySelector('[data-fix=${k}]'); if (!b) return false; b.closest('details').open = true; b.click(); return true; })()`)) continue;
    const n = await js("document.querySelectorAll('.fixlist li').length"); console.log(await js("document.querySelector('#fixAsk').innerText")); if (!toplam) await resim('pencere-6-duzelt-onay');
    await js("document.querySelector('#fixYes').click()"); const bitti = await ol(bos), h = await js("window.__sieve.state.live.err"); K(`${k}: ${n} değişiklik yapıldı`, bitti && !h && await js("window.__sieve.state.live.undoKind") === 'duzelt', h); toplam += n;
  }
  await writeFile(`${klasor}/duzelen.json`, JSON.stringify({ kodlar, toplam })); await resim('pencere-7-duzeltildi');
}
if (adim === 'duzeltgeri') {
  const { kodlar } = JSON.parse(await readFile(`${klasor}/duzelen.json`, 'utf8'));
  for (let i = 0; i < kodlar.length; i++) { const v = await js("(() => { const b = document.querySelector('#fixUndo'); if (!b) return false; b.click(); return true; })()"); K(`Geri alma ${i + 1}`, v && await ol(bos) && !await js("window.__sieve.state.live.err"), await js("window.__sieve.state.live.err")); }
  K('Geri alınacak bir şey kalmadı', !await js("!!document.querySelector('#fixUndo')"), ''); await js("document.querySelector('#mode-clean').click()");
}
ws.close(); process.exit(hata ? 1 : 0);
