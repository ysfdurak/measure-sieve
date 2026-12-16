// Measure Sieve · gizli bilgi maskeleme
// Dışarı çıkan HER metnin (ekran, Markdown, HTML, Excel kopyası, MCP) geçtiği tek yer. DOM'a, ağa, diske dokunmaz; hiçbir dosyaya bağlı değildir.
//
// Kural ada ve biçime bakar; her gizli değeri tanıyacağının garantisi yoktur. Adlar (tablo, sütun, ölçü) asla değişmez:
//   maskelenir    AppKey = "…"  ?anahtar=…  "pwd=…"  Parola: …  hooks.slack.com/services/…  ghp_…
//   maskelenmez   KeyAccount, Satış[CustomerKey], DateKey = 20240101, 'Anahtar Müşteri'[Ad]
// Çalıştırılacak ya da yeniden yüklenecek çıktı (Tabular Editor betiği, Power Query adımı, temizlenmiş kopya) maskelenmez;
// içinde gizliye benzeyen değer varsa carriesSecret ile uyarılır.

export const MASK = '***';

/* ---------------------------------------------------------------- Ad kuralı */

const fold = s => String(s == null ? '' : s).normalize('NFC').replace(/[İI]/g, 'i').toLowerCase().replace(/i̇/g, 'i').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
/** "AppKey", "app_key", "Uygulama Anahtarı", "APIKey2" → sözcükler */
const wordsOf = s => fold(String(s == null ? '' : s).normalize('NFC').replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').replace(/(\p{L})(\p{N})/gu, '$1 $2')).split(/[^a-z0-9]+/).filter(Boolean);
const set = s => new Set(s.split(' '));
// Sondaki ortam ve sıra sözcükleri adın anlamını değiştirmez: AppKeyProd, Parola_2
const TAIL = set('prod production test dev uat stage staging live canli old new eski yeni value deger degeri main backup yedek param parameter parametre parametresi str text primary secondary');
// Gizliyi değil, gizlinin bir özelliğini söyleyen son sözcük: TokenType, Password Reset
const ABOUT = set('type turu tipi count sayisi adet limit name adi length uzunluk uzunlugu reset date tarihi tarih policy politikasi expiry expires lifetime suresi sure listesi list table tablosu status durumu url uri address adresi endpoint enabled hint');
const NOUN = /(?:password|passwd|passphrase|passcode|pwd|parola(?:si)?|sifre(?:si)?|secrets?|tokens?|credentials?|bearer)$/;
const NOUN_IN = /password|passwd|passphrase|passcode|pwd|parola|sifre(?!leme|li)|secret(?!ar)|token(?!iz)|credential|bearer|webhook/;
// "…key" / "…anahtarı" adını kesin gizli yapan niteleyiciler
const KEYED = 'app|api|application|uygulama|access|erisim|subscription|abonelik|encryption|encrypt|encrypted|decryption|sifreleme|private|ozel|gizli|shared|paylasilan|auth|authentication|authorization|kimlik|function|functions|func|maps|map|harita|hmac|sas|master|host|storage|license|licence|lisans|signing|sign|signature|imza|secret|service|servis|consumer|azure|openai|gpt|anthropic|claude|aws|google|gcp|cosmos|bing|cognitive|webhook|bearer|crypto|cipher|aes|rsa|ssh|pgp|gpg|jwt|admin|security|guvenlik|integration|entegrasyon|apim|rest|web|server|sunucu|sendgrid|stripe|twilio|mailgun|datadog|ws|sifre|parola|token';
const KEYED_SET = new Set(KEYED.split('|'));
// Ayraçsız küçük harfli yazım: appkey, x-apikey, uygulamaanahtari. "monkey" ya da "customerkey" değildir
const KEYED_JOINED = /(?:app|api|uygulama|access|erisim|subscription|abonelik|encryption|sifreleme|private|ozel|gizli|shared|auth|functions?|maps?|hmac|sas|master|secret|consumer|azure|aws|openai|google|storage|licen[cs]e|signing)(?:key|anahtari?)s?$/;
// Veri ambarında "…Key" sütun ve alan adlarının olağan nitelikleri
const DATA = set('customer musteri cust client product urun item date tarih time calendar takvim year month day store magaza shop account hesap acc order siparis sales satis invoice fatura employee calisan personel person kisi user kullanici region bolge geography geo country ulke city sehir category kategori segment sort siralama foreign surrogate business natural partition join group grup composite unique row line dim fact currency reseller vendor supplier tedarikci promotion channel kanal department departman organization company sirket firma warehouse depo scenario senaryo project proje parent child node table tablo column sutun index cache lookup match eslesme bridge record kayit merge');

/**
 * Ad gizli bir değere mi işaret ediyor?
 *   'secret'  parola, token, gizli anahtar       'key'    uygulama/erişim/şifreleme anahtarı
 *   'maybe'   niteliği bilinmeyen anahtar        'data'   CustomerKey gibi olağan veri anahtarı        ''  ilgisi yok
 * anywhere: gizli sözcük adın neresinde olursa olsun sayılır (parametre adı); düz yazıda yalnız son sözcüğe bakılır.
 */
function nameLevel(name, anywhere = false) {
  let w = wordsOf(name);
  const word = x => /[a-z]/.test(x), all = w.filter(word);
  while (w.length > 1 && (TAIL.has(w[w.length - 1]) || !word(w[w.length - 1]))) w = w.slice(0, -1);
  if (!w.length) return '';
  const last = w[w.length - 1], prev = w[w.length - 2] || '';
  if (ABOUT.has(last)) return /^(?:url|uri|address|adresi|endpoint)$/.test(last) && w.some(x => /webhook/.test(x)) ? 'webhook' : '';
  if (/webhook$/.test(last) || (last === 'hook' && prev === 'web')) return 'webhook';
  if (NOUN.test(last) || last === 'pass' || (last === 'bilgisi' && prev === 'kimlik') || (last === 'signature' && w.includes('access'))) return 'secret';
  if (/^(?:keys?|anahtar(?:i|lar|lari)?)$/.test(last)) {
    if (!prev) return all.length > 1 ? '' : 'bare';                                        // "Key Value" bir anahtar adı değildir; "Key 2" olabilir
    if (prev === 'account') return KEYED_SET.has(w[w.length - 3]) ? 'key' : w.length === 2 ? 'account' : 'data';
    if (KEYED_SET.has(prev)) return 'key';
    return w.some(x => DATA.has(x)) ? 'data' : 'maybe';
  }
  if (KEYED_JOINED.test(last)) return 'key';
  if (/accountkey$/.test(last)) return 'account';
  const joined = /^(.+?)(?:key|anahtari?)$/.exec(last); if (joined && DATA.has(joined[1])) return 'data';     // customerkey, datekey
  return anywhere && w.some(x => NOUN_IN.test(x) || x === 'pass') || (anywhere && /^(?:auth|jwt|sas|otp)$/.test(last)) ? 'secret' : '';
}
/** Adına bakarak parametrenin parola/anahtar taşıdığını söyler (AppKey, DB_Password, Anahtar…). CustomerKey, DateKey, KeyAccount değildir. */
export const isSecretName = name => { const l = nameLevel(name, true); return l !== '' && l !== 'data'; };

/* ---------------------------------------------------------------- Değer kuralı */

/** Adına bakmadan anahtara benzeyen değer: 32+ onaltılık ya da harf-rakam karışık uzun dizi. GUID ve sözcüklü ad değildir. */
function looksRandom(v) {
  if (/^[0-9a-f]{32,}$/i.test(v)) return /\d/.test(v) && /[a-f]/i.test(v);
  if (!/^[A-Za-z0-9+/_-]{24,}={0,2}$/.test(v) || (/\//.test(v) && !/=$/.test(v))) return false;
  return /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && (v.match(/\d(?=\D)|\D(?=\d)/g) || []).length >= 5;
}
const mixed = v => v.length >= 8 && /\d/.test(v) && !/^[\d.,:/ -]+$/.test(v);
/** Adın düzeyine göre değer gizlenir mi? ref: ad bir sütun başvurusu ([Key] = "A1" olağan bir süzgeçtir). */
function hides(level, v, ref = false) {
  if (!level || !v || v === MASK) return false;
  if (level === 'data') return looksRandom(v);
  if (level === 'secret' || level === 'webhook') return true;
  if (ref) return level === 'key' ? v.length >= 8 : looksRandom(v);
  return true;
}
/** Webhook adresinde sunucu adı görünür kalır; yolu gizlidir. */
const maskValue = (level, v) => { const m = level === 'webhook' && /^(https?:\/\/[^/?#\s]+\/)/i.exec(v); return m ? m[1] + MASK : MASK; };

/* ---------------------------------------------------------------- Düz metin */

// Yolunun kendisi gizli olan adresler (Slack, Teams, Discord, Zapier, Make, Telegram …)
const HOOKS = [
  /(\bhooks\.slack(?:-gov)?\.com\/)[^\s"'<>)]+/gi, /(\bservices\/)T\w+\/B\w+\/\w+/g,
  /(\/webhookb2\/)[^\s"'<>)]+/gi, /(\boutlook\.office(?:365)?\.com\/webhook\/)[^\s"'<>)]+/gi,
  /(\bdiscord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/)[^\s"'<>)]+/gi, /(\bapi\.telegram\.org\/bot)[^\s"'<>)/]+/gi,
  /(\bhooks?\.[\w.-]+\/(?:hooks\/|services\/|catch\/)*)[^\s"'<>)?]*\w{6,}[^\s"'<>)?]*/gi,
  /(\/(?:incoming[-_]?)?webhooks?\/)(?=[^\s"'<>)?]*\d)[^\s"'<>)?]{12,}/gi
];
// Biçiminden tanınan anahtarlar
const SHAPES = /\b(?:sk|pk|rk)[-_](?:live|test|proj|ant|svcacct)[-_][\w-]{6,}|\bsk-[A-Za-z0-9]{20,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_\w{20,}|\bglpat-[\w-]{16,}|\bxox[abeoprs]-[\w-]{10,}|\bxapp-[\w-]{10,}|\bAIza[\w-]{30,}|\bya29\.[\w-]{20,}|\bSG\.[\w-]{16,}\.[\w-]{16,}|\bdapi[0-9a-f]{32}\b|\b(?:AKIA|ASIA)[0-9A-Z]{16}\b|\beyJ[\w-]{10,}\.[\w-]{10,}(?:\.[\w-]+)?|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g;
const URL_KEY = /^(?:code|sig|auth|signature|x-amz-(?:signature|credential|security-token))$/i;
const urlLevel = n => (URL_KEY.test(n) ? 'secret' : nameLevel(n, true) || (/(?:key|sig|pwd)$/i.test(n) ? 'maybe' : ''));
/** Adres ya da Query/Headers alanı. appid bazı servislerde anahtarın kendisidir; GUID ise uygulama kimliğidir, gizli sayılmaz. */
const urlHides = (n, v) => (/^app_?id$/i.test(n) ? v !== MASK && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v) : hides(urlLevel(n), v));
const urlDecode = s => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (e) { return s; } };

/** "ad = değer", "ad: değer", "ad is değer": bağlantı dizesi, SQL, JSON, açıklama ve yorum. */
function maskPairs(s) {
  const sep = /(["'\]]{0,2}\s*(?:=(?![=>])|:(?!\/\/|=))\s*|\s+(?:is|->|→)\s+)/g; let out = '', at = 0, m;
  while ((m = sep.exec(s))) {
    if (m.index < at) continue;
    const head = s.slice(Math.max(at, m.index - 160), m.index), name = (/(?:[@\p{L}\p{N}_.-]+[ \t]+){0,2}[@\p{L}\p{N}_.-]+$/u.exec(head) || [''])[0];
    const level = name && nameLevel(name); if (!level) continue;
    const start = m.index + m[0].length, rest = s.slice(start), says = /^\s+(?:is|->|→)/.test(m[1]), loose = !m[1].includes('=');
    const sure = level === 'secret' || level === 'key' || level === 'webhook';
    const q = /^(""|"|'|\{(?=[^"{]))/.exec(rest); let a = start, len, v;
    if (q) {
      const brace = q[1] === '{', from = q[1].length, j = rest.indexOf(brace ? '}' : q[1], from);
      if (q[1] === '""' && j < 0) continue;                                                                           // boş değer: password=""
      len = (j < 0 ? rest.length : j) - from; a = start + from; v = rest.slice(from, from + len);
      if (brace) { a = start; len = Math.min(rest.length, len + 2); }
    } else {
      // Bağlantı dizesinde değer ; işaretine kadardır (boşluk içerebilir); düz yazıda tek sözcüktür
      const conn = !loose && (rest.includes(';') || s.slice(0, m.index).includes(';'));
      v = (conn ? /^(?:[^;"\n]|"")*/ : /^[^\s;&",<>]*/).exec(rest)[0]; if (!conn) v = v.replace(/[)\]}.']+$/, ''); len = v.length;
      const other = /^(?:@\w+|[\p{L}_]\w*\.[\p{L}_]\w*)\s*$/u.test(v) && nameLevel(v.replace(/^.*\./, ''));
      if (/^[\w.]*\(/.test(v) || other) continue;                                                                     // işlev çağrısı, SQL değişkeni, t.Sütun
      // "Parola: BT'den isteyin" ve "password is required" birer değer değildir; tek başına duran ya da rakam/işaret içeren sözcük değerdir
      if (loose && !/[\d!@#$%^*_+=?]/.test(v) && (says || /^[^\S\n]+\S/.test(rest.slice(len)))) continue;
      if (!sure && (/^\d{1,9}$/.test(v.trim()) || (!conn && !mixed(v)))) continue;                                     // Account Key = 1020: hesap planı
    }
    if (!hides(level, v)) continue;
    out += s.slice(at, a) + maskValue(level, v); at = a + len; sep.lastIndex = at;
  }
  return out + s.slice(at);
}
function maskText(s) {
  // Yetki başlığı: "Bearer …". "Basic Paket" gibi adlar rakam içermez
  s = s.replace(/\b(Bearer\s+)(?!tokens?\b)[A-Za-z0-9+/_.~=-]{6,}|\b((?:Basic|Token|ApiKey)\s+)(?=\S*[\d=])[A-Za-z0-9+/_.~=-]{8,}/gi, (all, b, o) => (b || o) + MASK);
  HOOKS.forEach(re => { s = s.replace(re, `$1${MASK}`); });
  // Adresteki anahtarlar: ?appkey=…&sig=…&anahtar=…
  s = s.replace(/(&amp;|[?&#])([\p{L}\p{N}_.%$+[\]-]+)=([^&"'\s#;<>]+)/gu, (all, p, n, v) => (!/^\{[^{}]*\}$/.test(v) && urlHides(urlDecode(n), v) ? p + n + '=' + MASK : all));
  // Adres içindeki kullanıcı:parola@
  s = s.replace(/(:\/\/[^/\s:@"]+:)[^@\s/"]+@/g, `$1${MASK}@`).replace(SHAPES, MASK);
  return maskPairs(s);
}

/* ---------------------------------------------------------------- M ve DAX */

/** Kodu parçalara ayırır: yorum, metin ve gerisi. DAX'ta 'Tablo' ve [Ad], M'de #"ad" koddur; içindeki tırnak metin başlatmaz. */
function split(s, dax) {
  const out = [], n = s.length; let i = 0, from = 0;
  const push = (t, j) => { if (i > from) out.push({ t: 'code', v: s.slice(from, i) }); out.push({ t, v: s.slice(i, j) }); i = from = j; };
  const end = (q, j) => { while (j < n) { if (s[j] === q) { if (s[j + 1] === q) { j += 2; continue; } return j + 1; } j++; } return n; };
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if ((c === '/' && d === '/') || (dax && c === '-' && d === '-')) { const j = s.indexOf('\n', i); push('comment', j < 0 ? n : j); continue; }
    if (c === '/' && d === '*') { const j = s.indexOf('*/', i + 2); push('comment', j < 0 ? n : j + 2); continue; }
    if (c === '"') { push('str', end('"', i + 1)); continue; }
    if (!dax && c === '#' && d === '"') { i = end('"', i + 2); continue; }
    if (dax && c === "'") { const j = end("'", i + 1), k = s.indexOf('\n', i); i = k >= 0 && k < j ? k : j; continue; }
    if (dax && c === '[') { i = end(']', i + 1); continue; }
    i++;
  }
  if (n > from) out.push({ t: 'code', v: s.slice(from) });
  return out;
}
function maskCode(s, dax, owner) {
  const parts = split(s, dax), lits = parts.filter(p => p.t === 'str');
  // Adı gizli olan öğenin kendi değeri: AppKey = "…" ya da VAR x = "…" RETURN x. Hesap yapan formülde (işlev çağrısı) uygulanmaz.
  const own = owner && !parts.some(p => p.t === 'code' && p.v.includes('(')) ? nameLevel(owner, true) : '', ownHides = v => (own === 'secret' || own === 'key' || own === 'webhook' ? v.length >= 4 : own && own !== 'data' && mixed(v));
  let code = '', ctx = '', prev = null, glued = false;                                                                // code: önceki metinden bu yana; ctx: kayıt bağlamı
  return parts.map(p => {
    if (p.t !== 'str') { const x = p.t === 'comment' ? ' ' : p.v; code += x; ctx = (ctx + x).slice(-2000); return p.t === 'comment' ? maskText(p.v) : p.v; }
    const closed = p.v.length > 1 && p.v.endsWith('"'), raw = p.v.slice(1, closed ? -1 : undefined), q = x => '"' + x + (closed ? '"' : '');
    const gap = code.length < 400 ? code : null, near = code.slice(-300), joined = prev != null && gap != null && /^\s*[&,]\s*$/.test(gap);
    const web = /\b(?:Query|Headers)\s*=\s*\[[^\[\]]*$/.test(ctx), nav = /\{\s*\[[^\[\]]*$/.test(ctx), before = prev;
    code = ''; ctx = (ctx + '""').slice(-2000); prev = raw;
    // Parçalı yazım: "…;pwd=" & "değer" & "devamı". Gizli bölüm ; ya da & ile biter
    const cont = !!raw && joined && (opensSecret(before) || (glued && gap.includes('&') && !/^[;&]/.test(raw))); glued = cont;
    if (cont) return q(MASK);
    const asg = /(?:#"((?:[^"]|"")*)"|\[([^\[\]]*)\]|([\p{L}_][\p{L}\p{N}_.]*))\s*(?:==?|<>|\bIN\s*\{)\s*$/iu.exec(near);
    const ref = !!asg && asg[2] != null, name = asg ? asg[1] != null ? asg[1] : ref ? asg[2] : asg[3] : '', masked = maskText(raw);
    if (own && ownHides(raw)) return q(maskValue(own, raw));
    if (name && web && !ref && (/^(?:authorization|cookie)$/i.test(name) ? masked === raw && raw : raw && urlHides(name, raw))) return q(MASK);
    const level = name ? nameLevel(name, !ref) : '', weak = level === 'bare' || level === 'maybe' || level === 'account';
    if (hides(level, raw, ref) && (ref || !weak || (!dax && !nav) || mixed(raw))) return q(maskValue(level, raw));
    // Ad ve değer ardışık iki metin: ROW("AppKey", "…"), Table.AddColumn(t, "AppKey", each "…")
    if (before != null && gap != null && /^\s*,\s*(?:each\s+)?$/.test(gap) && /^(?:secret|key|webhook)$/.test(nameLevel(before)) && !/\s/.test(raw) && raw.length >= 6 && /\d/.test(raw)) return q(maskValue(nameLevel(before), raw));
    if (looksRandom(raw) && !/Binary\.FromText\s*\(\s*$/.test(near)) return q(MASK);
    return q(masked);
  }).join('');
}
/** Metnin sonu gizli bir değerin başını mı açıyor? "…?token=", "…;pwd='", "Bearer ", "https://hooks.slack.com/services/" */
function opensSecret(s) {
  if (s == null) return false;
  s = s.slice(-200);
  if (/\b(?:Bearer|Basic)\s+$/i.test(s) || /\bhooks\.slack\.com\/(?:services\/)?$|\/webhookb2\/$/i.test(s)) return true;
  const m = /((?:[\p{L}\p{N}_.-]+ ){0,2}[\p{L}\p{N}_.-]+)\s*[=:]\s*(?:'|\{|"")?$/u.exec(s); if (!m) return false;
  const l = /[?&]$/.test(s.slice(0, m.index)) ? urlLevel(m[1]) : nameLevel(m[1]);
  return l !== '' && l !== 'data';
}
/** M kodunda gizli değerin yerinde kullanılan adlar: "?token=" & Deger, Headers=[#"x-api-key"=Kod]. Parametrenin kendi adı masum olabilir. */
export function secretArguments(expr) {
  const out = new Set(), parts = split(String(expr || ''), false); let ctx = '', prev = null;
  parts.forEach((p, i) => {
    if (p.t === 'str') { prev = p.v.slice(1, -1); ctx = (ctx + '""').slice(-2000); return; }
    if (p.t === 'comment') return;
    const id = '(#"(?:[^"]|"")*"|[\\p{L}_][\\p{L}\\p{N}_.]*)', bare = x => (x[0] === '#' ? x.slice(2, -1).replace(/""/g, '"') : x);
    const m = prev != null && i && parts[i - 1].t === 'str' && new RegExp('^\\s*&\\s*' + id, 'u').exec(p.v);
    if (m && opensSecret(prev)) out.add(bare(m[1]));
    for (const a of p.v.matchAll(new RegExp(id + '\\s*=(?![=>])\\s*' + id + '(?!\\s*[\\p{L}\\p{N}_.(])', 'gu'))) {
      const web = /\b(?:Query|Headers)\s*=\s*\[[^\[\]]*$/.test(ctx + p.v.slice(0, a.index)), n = bare(a[1]), l = web ? (/^authorization$/i.test(n) ? 'secret' : urlLevel(n)) : nameLevel(n);
      if (l && l !== 'data') out.add(bare(a[2]));
    }
    ctx = (ctx + p.v).slice(-2000);
  });
  return out;
}

/**
 * Metindeki parola/anahtar değerlerini *** yapar. Gösterim ve belge içindir; kuşkulu değer maskelenir.
 * Adı görünür kalır ki neyin gizlendiği anlaşılsın.
 * kind: 'dax' | 'm' | 'text' (verilmezse tırnaklı metin M kodu sayılır). owner: ifadenin sahibi olan öğenin adı.
 */
export function redactSecrets(text, kind, owner = '') {
  if (text == null || text === '') return text;
  const s = String(text), k = kind || (s.includes('"') ? 'm' : 'text');
  return k === 'text' ? maskText(s) : maskCode(s, k === 'dax', owner);
}
/** Adı ve değeri ayrı duran alan (parametre): ad gizliyse değerin tamamı, değilse içindeki gizli bölüm maskelenir. */
export function redactNamed(name, value) {
  if (value == null) return value;
  const v = String(value), l = nameLevel(name, true);
  return hides(l, v) ? maskValue(l, v) : looksRandom(v) ? MASK : maskText(v);
}
/** Maskelenmeyen (çalıştırılacak) bir çıktı gizliye benzeyen değer taşıyor mu? */
export const carriesSecret = text => !!text && redactSecrets(text, 'text') !== String(text);

/* ---------------------------------------------------------------- Çıktı görünümü */

const views = new WeakMap();
/**
 * analyze() sonucunun gösterilecek hâli: formül, süzgeç, açıklama ve görsel başlığı maskelenmiştir; kimlikler, adlar ve
 * ilişkiler aynıdır. Ekran, belge, Excel kopyası ve MCP yalnız bunu okur. Betik ve temizlenmiş kopya asıl sonucu kullanır.
 */
export function redactedView(res) {
  if (!res) return res;
  if (views.has(res)) return views.get(res);
  const dax = (x, owner) => redactSecrets(x, 'dax', owner), txt = x => redactSecrets(x, 'text');
  const title = v => (v && typeof v === 'object' && v.title ? { ...v, title: txt(v.title) } : v);
  const use = u => ({ ...u, visual: title(u.visual) });
  const items = list => (list || []).map(c => ({ ...c, expr: dax(c.expr, c.name), ...(c.dax != null ? { dax: dax(c.dax, c.name) } : {}), ...(c.formatExpr != null ? { formatExpr: dax(c.formatExpr) } : {}) }));
  const nodes = res.nodes.map(n => ({ ...n, expr: dax(n.expr, n.name), extras: dax(n.extras), more: Object.fromEntries(Object.entries(n.more || {}).map(([k, v]) => [k, dax(v)])), description: txt(n.description), folder: txt(n.folder), format: txt(n.format), usages: n.usages.map(use) }));
  const tables = res.tables.map(t => ({ ...t, expr: dax(t.expr, t.name), description: txt(t.description), calcItems: items(t.calcItems), selectionExprs: items(t.selectionExprs) }));
  const view = { ...res, nodes, tables, items: res.items.map(n => nodes[n.id]), tableItems: res.tableItems.map(t => tables[t.id]),
    missing: res.missing.map(m => ({ ...m, where: m.where.map(use) })),
    roles: (res.roles || []).map(r => ({ ...r, expr: dax(r.expr) })),
    roleDefs: (res.roleDefs || []).map(r => ({ ...r, tables: r.tables.map(x => ({ ...x, expr: dax(x.expr) })) })) };
  views.set(res, view); views.set(view, view); return view;
}
