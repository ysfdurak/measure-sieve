// Pencereyi (WebView2) uzaktan sürer: node pencere.mjs <adım> <çıktı klasörü> [port]
//   ac     liste doldu mu, boyutlar geldi mi, tanıtım bölümü gizli mi
//   sil    adayları seçer, açık modelden siler; silinenleri yazar
//   silveri sütun, tablo ve ölçüleri birlikte siler: önce dener, rapor sayılarını karşılaştırır
//   geri   son silmeyi geri alır
//   duzenle Düzenle sekmesinden ad değiştirir ve toplu özellik verir; duzeltgeri onları da geri alır
//   sina   ölçüyü adım adım açık raporda hesaplatır, bir hücreyi açar, süreleri ölçer (model değişmez)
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
// Sayfada çalışacak koda gömülen metin: tırnaklı yazım yetmez, < > ve satır ayırıcılar da kaçış koduyla yazılır
const metinKod = v => JSON.stringify(String(v)).replace(/[<>\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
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
if (adim === 'silveri') { // sütun, tablo ve ölçü birlikte: silme denenir, sayılar karşılaştırılır, aynıysa kesinleşir
  await ol(bos); await js("(() => { for (const k of ['measure', 'column', 'table']) { document.querySelector(`[data-tab=${k}]`).click(); document.querySelector('#selCand').click(); } })()");
  K('Silme düğmesi sütun ve ölçüyü birlikte yazıyor', /sütun|column/.test(await js("(document.querySelector('#liveDel') || {}).textContent || ''")), await js("document.querySelector('#panel').innerText.slice(0, 600)"));
  await js("document.querySelector('#liveDel').click()"); await resim('pencere-10-veri-onay'); console.log(await js("document.querySelector('#liveAsk').innerText"));
  K('Yedek baştan seçili, silinecekler adıyla yazıyor', await js("document.querySelector('#liveBak').checked") && await js("document.querySelector('#liveList li') !== null"));
  const once = await js("(() => { const g = window.chrome.webview.postMessage; window.__giden = null; const s = m => { if (m && m.is === 'silDene') window.__giden = m; return g.call(window.chrome.webview, m); }; try { window.chrome.webview.postMessage = s; } catch { /* salt okunur */ } return window.__sieve.state.res.items.length; })()");
  const bas = Date.now(); await js("document.querySelector('#liveYes').click()"); K('İşlem bitti', await ol(bos, 240)); const d = await js("window.__sieve.state.live.tried"), h = await js("window.__sieve.state.live.err"); console.log(`${Date.now() - bas} ms`, JSON.stringify(d), h);
  const g = await js('window.__giden'); await writeFile(`${klasor}/silveri.json`, JSON.stringify({ items: g ? g.ogeler : [], queries: g ? g.sorgular : [], yedek: d ? d.yedek : '' }));
  K('Sayılar karşılaştırıldı ve silme kesinleşti', !h && d && d.kesin && d.n > 0 && d.ayni + d.oynak === d.n, JSON.stringify(d)); K('Liste kısaldı', await js('window.__sieve.state.res.items.length') < once, once); K('Veri taşıyan silmede geri alma sunulmuyor', !await js("!!document.querySelector('#liveUndo')"), ''); await resim('pencere-11-veri-silindi');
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
if (adim === 'duzenle') {
  await js("(() => { const b = document.querySelector('#askNo'); if (b) b.click(); document.querySelector('#mode-doc').click(); document.querySelector('[data-dtab=edit]').click(); })()");
  const yaz = (q, v) => js(`(() => { const e = document.querySelector('${q}'); e.value = ${metinKod(v)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const onayla = async ad => { const n = await js("document.querySelectorAll('.fixlist li').length"); console.log(await js("document.querySelector('#docBody #edAsk') ? document.querySelector('#edAsk').innerText : document.querySelector('#docBody').innerText.slice(0, 600)")); await resim('pencere-8-' + ad); if (!n) return K(ad + ': plan çıktı', false, 'boş'); await js("document.querySelector('#edYes').click()"); const bitti = await ol(bos), h = await js("window.__sieve.state.live.err"); K(`${ad}: ${n} değişiklik yapıldı`, bitti && !h && await js("window.__sieve.state.live.undoKind") === 'duzelt', h); };
  // Görselde kullanılmayan, başka ölçünün kullandığı bir ölçü seçilir; engellenenler için nedenin yazdığı da görülür
  const aday = await js("(() => { const R = window.__sieve.state.res; return R.nodes.filter(n => n.kind === 'measure' && n.origin === 'model').sort((a, b) => b.usedBy.size - a.usedBy.size).map(n => ({ id: n.id, ad: n.name, by: n.usedBy.size })); })()");
  let sec = null, neden = 0; for (const a of aday) { await yaz('#edId', a.id); await yaz('#edName', 'Yeni ' + a.ad); await js("document.querySelector('#edRen').click()"); if (await js("!!document.querySelector('#edYes')")) { sec = a; break; } if (/\S/.test(await js("(document.querySelector('#docBody .note, #docBody [role=alert]') || {}).innerText || ''"))) neden++; }
  K('Adı değiştirilebilecek ölçü var; engellenenlerin nedeni yazıyor', !!sec, JSON.stringify({ sec, neden, toplam: aday.length })); if (sec) await onayla('ad');
  const uc = await js("[...document.querySelectorAll('[data-edsel]')].slice(0, 3).map(b => { const id = b.dataset.edsel; document.querySelector(`[data-edsel=\"${id}\"]`).click(); return id; }).length");
  await yaz('#edFolder', 'Deneme\\Alt'); await yaz('#edDesc', 'Ölçü açıklaması, "deneme"'); await yaz('#edFormat', '#,0.00'); await yaz('#edHidden', 'true'); await js("document.querySelector('#edProp').click()"); K('Üç ölçü seçildi', uc === 3, uc); await onayla('toplu');
  const birlesen = await js("(() => { const b = document.querySelector('[data-edmerge]'); if (!b) return false; b.click(); return true; })()"); if (birlesen) await onayla('birlestir'); else console.log('Birebir aynı ölçü yok, birleştirme doğrudan işlevle denenir');
  await writeFile(`${klasor}/duzelen.json`, JSON.stringify({ kodlar: [sec, 1, birlesen].filter(Boolean), sec }));
}
if (adim === 'duzeltgeri') {
  const { kodlar } = JSON.parse(await readFile(`${klasor}/duzelen.json`, 'utf8'));
  for (let i = 0; i < kodlar.length; i++) { const v = await js("(() => { const b = document.querySelector('#fixUndo'); if (!b) return false; b.click(); return true; })()"); K(`Geri alma ${i + 1}`, v && await ol(bos) && !await js("window.__sieve.state.live.err"), await js("window.__sieve.state.live.err")); }
  K('Geri alınacak bir şey kalmadı', !await js("!!document.querySelector('#fixUndo')"), ''); await js("document.querySelector('#mode-clean').click()");
}
if (adim === 'sina') { // adım adım sınama, hücre, süre: pencerenin kendisinde, açık raporda
  await js("(() => { const b = document.querySelector('#askNo'); if (b) b.click(); document.querySelector('#mode-doc').click(); document.querySelector('[data-dtab=measures]').click(); })()");
  const id = await js("(() => { const R = window.__sieve.state.res; const l = [...document.querySelectorAll('[data-step]')].map(b => +b.dataset.step).filter(i => R.nodes[i].usages.some(u => u.kind === 'field')); return l.sort((a, b) => R.nodes[b].uses.size - R.nodes[a].uses.size)[0]; })()");
  await js(`document.querySelector('[data-step="${id}"]').click()`); await js("document.querySelector('#stepDeep').click()"); await js("document.querySelector('#stepRun').click()"); K('Sorgu çalıştı', await ol(bos));
  const r = await js("(() => { const o = window.__sieve.state.doc.run; return { err: o.err, n: (o.total || []).length, ilk: (o.total || [])[0], by: (o.by || []).length, satir: document.querySelectorAll('#stepTable tbody tr').length }; })()"); console.log(JSON.stringify(r));
  K('Adımlar değerleriyle göründü', !r.err && r.n > 0 && r.satir === r.n && r.ilk !== null, JSON.stringify(r)); await resim('pencere-9-adimlar');
  if (r.by) { await js("document.querySelector('[data-cell]').click()"); K('Hücre açıldı', await ol(bos) && !await js("window.__sieve.state.doc.run.err") && await js("window.__sieve.state.doc.run.cell.length > 0"), await js("window.__sieve.state.doc.run.err")); await resim('pencere-10-hucre'); }
  await js("document.querySelector('#stepTime').click()"); K('Adımların süresi ölçüldü', await ol(bos) && await js("window.__sieve.state.doc.run.times.length > 0 && window.__sieve.state.doc.run.times.every(x => typeof x === 'number')"), await js("JSON.stringify(window.__sieve.state.doc.run.times)"));
  await js("document.querySelector('[data-dtab=pages]').click()"); await js("document.querySelector('#timesRun').click()"); K('Görsellerin süresi ölçüldü', await ol(bos, 180) && await js("window.__sieve.state.doc.times.rows.some(x => x.ms > 0)"), await js("JSON.stringify(window.__sieve.state.doc.times.rows.slice(0, 3))")); await resim('pencere-11-sureler');
  await js("document.querySelector('#mode-clean').click()");
}
ws.close(); process.exit(hata ? 1 : 0);
