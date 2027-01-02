// Kural sayfasındaki arama: kural adı, başlık ve açıklamada geçen sözcük
const ara = document.getElementById('ara'), kartlar = [...document.querySelectorAll('.kural')], bos = document.getElementById('bos');
const sade = s => s.toLocaleLowerCase(document.documentElement.lang).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
const metin = new Map(kartlar.map(k => [k, sade(k.id + ' ' + k.textContent)]));
ara.addEventListener('input', () => {
  const w = sade(ara.value.trim()).split(/\s+/).filter(Boolean); let n = 0;
  for (const k of kartlar) { const var_ = w.every(x => metin.get(k).includes(x)); k.hidden = !var_; if (var_) n++; }
  for (const g of document.querySelectorAll('.kgrup')) g.hidden = !g.querySelector('.kural:not([hidden])');
  bos.hidden = n > 0;
});
