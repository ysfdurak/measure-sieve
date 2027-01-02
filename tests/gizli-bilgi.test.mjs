// Gizli bilgi maskeleme: parametre adı, adres, webhook, DAX formülü, rol süzgeci, açıklama; her çıktı sınırında aynı kural.
// N1 ve N2: 16 Aralık 2026 çok gözlü denetiminin yeniden kontrolünde bulunanlar. Buradaki değerlerin hepsi uydurmadır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { extractGroup, buildProjects, analyze, removalPlan, teScript } from '../web/js/core.js';
import { redactSecrets, redactNamed, isSecretName, secretArguments, carriesSecret, redactedView } from '../web/js/redact.js';
import { buildLineage } from '../web/js/lineage.js';
import { explainAll } from '../web/js/explain.js';
import { sourcesHtml, measuresHtml, modelHtml, pagesHtml, lineageHtml, resultTsv, scriptWarning } from '../web/js/docview.js';
import { handoverMarkdown, handoverHtml } from '../web/js/docgen.js';
import { cleanupPlan, buildCleanFiles } from '../web/js/clean.js';
import { makeT } from '../web/js/i18n.js';

const here = path.dirname(fileURLToPath(import.meta.url)), req = createRequire(path.join(here, '../mcp/package.json'));
const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s)), t = makeT('en'), META = { date: '2026-12-16', file: 'x.pbit' };
// Biçiminden tanınan anahtarlar parça parça yazılır: depoyu tarayan araçlar bunları gerçek anahtar sanmasın
const SLACK = 'https://hooks.slack' + '.com/services/T000/B000/abcDEFghi123', TEAMS = 'https://firma.webhook' + '.office.com/webhookb2/8d1f0c2b-77aa@aa77-b2c1/IncomingWebhook/0f1e2d3c/9b8a';

test('N1: gizli değer taşıyan parametre adları tanınır (TR/EN, bitişik, ayraçlı, ortam ekli)', () => {
  for (const n of ['AppKey', 'App Key', 'app_key', 'appkey', 'x-api-key', 'APIKey2', 'SubscriptionKey', 'Ocp-Apim-Subscription-Key', 'EncryptionKey', 'PrivateKey', 'SharedKey', 'HmacKey', 'AuthKey', 'FunctionKey', 'MapsKey', 'GoogleKey', 'OpenAIKey', 'SecretKey', 'AccountKey', 'StorageAccountKey',
    'AccessKey', 'Anahtar', 'API Anahtarı', 'ApiAnahtari', 'Uygulama Anahtarı', 'Erişim Anahtarı', 'Abonelik Anahtarı', 'Şifreleme Anahtarı', 'ÖZEL ANAHTAR', 'AppKeyProd', 'App Key Test', 'key', 'Parola', 'ŞİFRE', 'KullaniciSifre', 'ServisSifresi', 'DB_PASSWORD', 'Pass', 'pwd', 'SasToken', 'ClientSecret', 'ClientSecretValue', 'Auth', 'Jwt', 'Bearer', 'Webhook', 'SlackWebhookUrl'])
    assert.ok(isSecretName(n), n);
});

test('N1: olağan adlar gizli sayılmaz (KeyAccount, CustomerKey, Anahtar Müşteri)', () => {
  for (const n of ['KeyAccount', 'Key Account', 'CustomerKey', 'Customer Key', 'DateKey', 'ProductKey', 'SalesOrderKey', 'Müşteri Anahtarı', 'Tarih Anahtarı', 'Anahtar Müşteri', 'Anahtar Kelime', 'KeyColumn', 'Key Value', 'KeyMetrics', 'Monkey', 'Turkey', 'PassengerTable', 'Compass', 'Secretary', 'Token Count', 'TokenType', 'Password Reset', 'Sunucu', 'RangeStart', 'Keyboard', ''])
    assert.ok(!isSecretName(n), n);
  assert.equal(redactNamed('CustomerKey', 'C-1001'), 'C-1001'); assert.equal(redactNamed('DateKey', '20240101'), '20240101');
  assert.equal(redactNamed('Anahtar', 'abc'), '***'); assert.equal(redactNamed('WebhookUrl', 'https://h.firma.com/x/y'), 'https://h.firma.com/***');
});

test('N1: adresteki gizli parametreler ve webhook yolu maskelenir; sunucu ve olağan parametreler kalır', () => {
  for (const n of ['anahtar', 'appkey', 'subscription-key', 'apiKey', 'authToken', 'signature', 'pass', 'sifre', '%C5%9Fifre', 'PrivateKey', 'FunctionKey', 'code', 'key', 'sig']) assert.equal(redactSecrets(`https://x.com/v?sayfa=2&${n}=GIZLI9&y=1`), `https://x.com/v?sayfa=2&${n}=***&y=1`, n);
  for (const u of ['https://x.com/v?customerkey=C100&DateKey=20240101&sayfa=2', 'https://x.com/v?appid=8d1f0c2b-77aa-4c1e-9b55-2f0f0a1b2c3d', 'https://x.sharepoint.com/sites/Token/Shared Documents/anahtar listesi.xlsx', 'https://docs.firma.com/webhooks/nasil']) assert.equal(redactSecrets(u), u);
  assert.equal(redactSecrets(SLACK), 'https://hooks.slack.com/***');
  assert.match(redactSecrets(TEAMS), /^https:\/\/firma\.webhook\.office\.com\/webhookb2\/\*\*\*$/);
  assert.equal(redactSecrets('https://discord' + '.com/api/webhooks/123456789/abcDEF_ghi'), 'https://discord.com/api/webhooks/***');
  assert.ok(!redactSecrets('Web.Contents("https://hooks.slack' + '.com", [RelativePath="services/T000/B000/abcDEFghi123"])', 'm').includes('abcDEFghi123'));
  assert.equal(redactSecrets('Web.Contents("https://x.com", [Query=[appid="QAPPID", code="QCODE", sayfa="2"], Headers=[#"x-api-key"="HDR", Accept="json"]])', 'm'),
    'Web.Contents("https://x.com", [Query=[appid="***", code="***", sayfa="2"], Headers=[#"x-api-key"="***", Accept="json"]])');
});

test('N1: masum adlı parametre gizli yerde kullanılıyorsa değeri maskelenir', () => {
  assert.deepEqual([...secretArguments('Web.Contents("https://x.com?a=" & Sayfa & "&token=" & Deger, [Headers=[#"x-api-key"=Kod, Accept=Tur], Query=[key=#"Öbür Ad"]])')], ['Deger', 'Kod', 'Öbür Ad']);
  assert.deepEqual([...secretArguments('let Token = Json.Document(x), CustomerKey = Kaynak in Token')], []);
});

test('N2: DAX metni, yorumu ve süzgeci maskelenir; formülün geri kalanı aynen kalır', () => {
  const d = (s, o) => redactSecrets(s, 'dax', o);
  for (const [a, b, o] of [
    ['"https://x.com?api_key=MEASVAL"', '"https://x.com?api_key=***"'], ['"token=CALCVAL"', '"token=***"'], ['[Segment]="apikey=ROLEVAL"', '[Segment]="apikey=***"'],
    ['"pwd=DAXSECRET1;" & "x"', '"pwd=***;" & "x"'], ['"…?token=" & "abc" & "def" & "&y=1"', '"…?token=" & "***" & "***" & "&y=1"'], ['VAR AppKey = "kisa" RETURN 1', 'VAR AppKey = "***" RETURN 1'],
    ['Users[Password] = "hunter2"', 'Users[Password] = "***"'], ['ROW("ApiKey", "a1b2c3d4")', 'ROW("ApiKey", "***")'], ['SUM(T[a]) // pwd=abc123 eski', 'SUM(T[a]) // pwd=*** eski'], ['SUM(T[a]) -- Parola: abc!1', 'SUM(T[a]) -- Parola: ***'],
    ['"{""apiKey"":""abc""}"', '"{""apiKey"":""***""}"'], ['"degerin kendisi"', '"***"', 'App Key'], ['VAR x = "degerin kendisi" RETURN x', 'VAR x = "***" RETURN x', 'Token'], ['"9f8a7c6b5d4e3f2a1b0c9d8e7f6a5b4c"', '"***"']]) assert.equal(d(a, o), b);
});

test('N2: olağan DAX, M ve açıklama hiç değişmez', () => {
  for (const s of ["CALCULATE([Toplam], 'Anahtar Müşteri'[Anahtar Müşteri] = \"Evet\")", 'FILTER(Satis, Satis[CustomerKey] = 5 && Satis[DateKey] >= 20240101)', 'LOOKUPVALUE(Dim[Key], Dim[CustomerKey], "C-1001")', 'Dim[Key] = "A1"', "KeyAccount[KeyAccount] = \"Migros\"", "'Token'[Token Count] + SUM(Password[Password Reset])",
    'SWITCH(TRUE(), [x] > 1, "Key account", "Basic Paket")', '"CustomerKey: " & [x]', 'IF([x], "Basic Configuration", "Token Service")', 'FORMAT([x], "#,0.00 ₺")', 'SUM(T[a]) // CustomerKey = DimCustomer.CustomerKey'])
    assert.equal(redactSecrets(s, 'dax'), s);
  for (const n of ['Join Key', 'API Key', 'Anahtar']) assert.equal(redactSecrets('[a] & "-" & [b]', 'dax', n), '[a] & "-" & [b]', n);
  for (const s of ['let S = Table.NestedJoin(a, {"CustomerKey"}, b, {"CustomerKey"}, "Token") in S', 'S{[Key="Sales"]}[Data]', 'Table.TransformColumnTypes(S, {{"DateKey", Int64.Type}, {"Anahtar Müşteri", type text}})', '= Table.SelectRows(S, each [KeyAccount] = "Migros")', 'let Token = Kaynak in Token', 'Binary.FromText("i45WMlTSUTJUitWJVjICsoyVYmMB", BinaryEncoding.Base64)']) assert.equal(redactSecrets(s, 'm'), s);
  for (const s of ['Primary Key: CustomerID', 'CustomerKey: müşteri boyutunun anahtarı', 'Key accounts: the ten largest customers', 'Parola: BT biriminden isteyin', 'Password is required', 'Anahtar müşteri oranı = anahtar müşteri cirosu / toplam', 'Account Key = 1020', 'join on f.CustomerKey = d.CustomerKey', 'Bearer token kullanılır', 'kaynak: https://wiki.firma.com/token']) assert.equal(redactSecrets(s, 'text'), s);
});

test('N2: açıklamada "ad: değer" ve "ad = değer" maskelenir', () => {
  for (const [a, b] of [['DB password: DESCSECRET2', 'DB password: ***'], ['Şifre: abc123, sonra giriş', 'Şifre: ***, sonra giriş'], ['Portal şifresi = yaz2024! (BT)', 'Portal şifresi = *** (BT)'], ['api key is k9x8w7', 'api key is ***'], ['Server=s;Password=iki kelime;x=1', 'Server=s;Password=***;x=1'], [`Uyarı ${SLACK} adresine gider`, 'Uyarı https://hooks.slack.com/*** adresine gider']]) assert.equal(redactSecrets(a, 'text'), b);
});

test('Maskeleme yinelenince sonuç değişmez ve uzun metinde kilitlenmez', () => {
  for (const s of ['"https://x.com?api_key=A1&b=2"', 'Server=s;Password=iki kelime;x=1', SLACK, '"pwd=" & "abc"']) assert.equal(redactSecrets(redactSecrets(s)), redactSecrets(s));
  const rows = Array.from({ length: 20000 }, (_, i) => `{"C${i}", "Ad = ${i}", ${i}}`).join(', '), t0 = Date.now();
  for (const s of [`#table({"a"}, {${rows}})`, 'a'.repeat(300000), '= '.repeat(60000), '"' + 'x=1;'.repeat(40000) + '"', 'key '.repeat(50000)]) for (const k of ['m', 'dax', 'text']) redactSecrets(s, k);
  assert.ok(Date.now() - t0 < 15000, `${Date.now() - t0} ms`);
});

/* ---------------------------------------------------------------- Çıktı sınırları */

const PARAMS = { AppKey: '9f8a7c6b5d4e3f2a1b0c9d8e7f6a5b4c', SubscriptionKey: 'SUBVAL', EncryptionKey: 'QWxhZGRpbjpvcGVu==', Anahtar: 'ANAHTARVAL', PrivateKey: 'PRIVVAL', SharedKey: 'SHAREDVAL', HmacKey: 'HMACVAL', AuthKey: 'AUTHVAL', FunctionKey: 'FUNCVAL', MapsKey: 'MAPSVAL', Hook: SLACK, Deger: 'INNOCENTVAL' };
const SECRETS = [...Object.values(PARAMS).filter(v => v !== SLACK), 'abcDEFghi123', 'URLVAL', 'QCODEVAL', 'MEASVAL', 'CALCVAL', 'ROLEVAL', 'DESCVAL', 'COLDESCVAL', 'TBLDESCVAL', 'PDESCVAL', 'KPIVAL', 'ITEMVAL', 'CTABVAL', 'TITLEVAL', 'COMMENTVAL', 'OWNVAL'];
const mp = e => ({ partitions: [{ name: 'p', mode: 'import', source: { type: 'm', expression: e } }] });
const secretModel = () => ({
  tables: [
    { name: 'Orders', description: 'token=TBLDESCVAL', columns: [{ name: 'CustomerKey', sourceColumn: 'CustomerKey', description: 'Parola: COLDESCVAL1' }, { name: 'DateKey', sourceColumn: 'DateKey' }, { name: 'Anahtar Müşteri', sourceColumn: 'Anahtar Müşteri' }, { name: 'Segment', sourceColumn: 'Segment' }, { name: 'zz calc', type: 'calculated', expression: '"token=CALCVAL"' }],
      measures: [{ name: 'Rev', expression: 'CALCULATE(COUNTROWS(Orders), Orders[CustomerKey] = 5, Orders[Anahtar Müşteri] = "Evet") // pwd=COMMENTVAL', description: 'DB password: DESCVAL', kpi: { targetExpression: '"apikey=KPIVAL"' } }, { name: 'Link', expression: '"https://x.com?api_key=MEASVAL"' }, { name: 'App Key', expression: '"OWNVAL"' }, { name: 'zz dead', expression: '1' }], ...mp('let S = Web.Contents("https://x.com/a?anahtar=URLVAL", [Query=[code="QCODEVAL", token=Deger]]) in S') },
    { name: 'Alerts', columns: [{ name: 'a', sourceColumn: 'a' }], ...mp(`let S = Web.Contents("${SLACK}") in S`) },
    { name: 'Calc', columns: [{ name: 'v', sourceColumn: '[v]', type: 'calculatedTableColumn' }], partitions: [{ name: 'p', source: { type: 'calculated', expression: 'ROW("v", "pwd=CTABVAL")' } }] },
    { name: 'Grup', columns: [{ name: 'Ad', sourceColumn: 'Ad' }], calculationGroup: { calculationItems: [{ name: 'i', expression: 'IF("token=ITEMVAL" = "", SELECTEDMEASURE())' }] } }
  ],
  roles: [{ name: 'R', modelPermission: 'read', tablePermissions: [{ name: 'Orders', filterExpression: '[Segment]="apikey=ROLEVAL"' }] }],
  expressions: Object.entries(PARAMS).map(([name, v]) => ({ name, kind: 'm', expression: `"${v}" meta [IsParameterQuery=true, Type="Text"]`, description: name === 'Hook' ? 'şifre: PDESCVAL' : '' }))
});
const card = (f, title) => ({ config: JSON.stringify({ name: 'v' + f, singleVisual: { visualType: 'card', vcObjects: title ? { title: [{ properties: { text: { expr: { Literal: { Value: `'${title}'` } } } } }] } : {}, prototypeQuery: { From: [{ Name: 's', Entity: 'Orders' }], Select: [{ Measure: { Expression: { SourceRef: { Source: 's' } }, Property: f }, Name: f }] } } }) });
const LAYOUT = { sections: [{ name: 's', displayName: 'Overview', visualContainers: [card('Rev', 'Ciro token=TITLEVAL'), card('Link'), card('App Key')] }] };
const entries = () => [['DataModelSchema', { model: secretModel() }], ['Report/Layout', LAYOUT]].map(([p, d]) => ({ path: p, read: async () => enc(d) }));
const load = async () => analyze(buildProjects([await extractGroup({ label: 'x', kind: 'zip', entries: entries() })]).projects[0]);
const noSecret = (out, where) => { const plain = out.replace(/\\/g, ''); SECRETS.forEach(s => assert.ok(!plain.includes(s), `${where}: ${s}`)); };

test('N1 + N2: ekran, Markdown, HTML ve Excel kopyasında hiçbir gizli değer yok; olağan adlar okunur', async () => {
  const r = await load(), L = buildLineage(r);
  for (const lang of ['en', 'tr']) {
    const T = makeT(lang), EX = explainAll(r, lang);
    const out = { md: handoverMarkdown(T, r, L, EX, META), html: handoverHtml(T, r, L, EX, META, lang), tsv: resultTsv(T, r), kaynak: sourcesHtml(T, r, L), olcu: measuresHtml(T, r, L, EX, {}), tablo: modelHtml(T, r, L), sayfa: pagesHtml(T, r, L), soy: lineageHtml(T, r, L, { start: { kind: 'visual', id: 0 } }) };
    for (const [k, v] of Object.entries(out)) noSecret(v, `${lang} ${k}`);
    for (const s of ['Orders[CustomerKey] = 5', 'Orders[Anahtar Müşteri] = "Evet"', 'https://x.com?api_key=***', '[Segment]="apikey=***"', 'ROW("v", "pwd=***")']) assert.ok(out.md.includes(s), s);
    assert.ok(out.tsv.includes('Orders[CustomerKey] = 5') && out.kaynak.includes('hooks.slack.com/***') && out.md.replace(/\\/g, '').includes('DB password: ***'));
    assert.match(T('ex.note'), lang === 'tr' ? /tahmindir.*yakalamayabilir.*Paylaşmadan önce/ : /best guess.*can miss.*before you share/); assert.match(T('copied.tsv'), /\*\*\*/);
  }
});

test('N1 + N2: MCP çıktılarında da görünmez', async () => {
  const { Client } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')).href), { StdioClientTransport } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')).href), JSZip = req('jszip');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ms-gizli2-')), file = path.join(dir, 'g.pbit'), z = new JSZip();
  z.file('DataModelSchema', JSON.stringify({ model: secretModel() })); z.file('Report/Layout', JSON.stringify(LAYOUT)); await writeFile(file, await z.generateAsync({ type: 'nodebuffer' }));
  const c = new Client({ name: 'test', version: '1.0.0' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir] }));
  try {
    const ask = async (name, a) => (await c.callTool({ name, arguments: { dil: 'en', ...a } })).content[0].text;
    for (const [name, a] of [['devir_belgesi', {}], ['modeli_tara', { tumu: true }], ['silme_plani', {}], ...['Rev', 'Link', 'App Key', 'Orders[zz calc]', 'Orders', 'Calc', 'Alerts', 'Orders[CustomerKey]'].flatMap(ad => [['oge_detayi', { ad }], ['soyagaci', { ad }]])]) noSecret(await ask(name, { yollar: [file], ...a }), `${name} ${a.ad || ''}`);
    assert.match(await ask('oge_detayi', { yollar: [file], ad: 'Rev' }), /Orders\[CustomerKey\] = 5, Orders\[Anahtar Müşteri\] = "Evet"/);
    const copy = await ask('temiz_kopya_olustur', { yol: file }); noSecret(copy, 'temiz_kopya'); assert.match(copy, /the copy holds it too/);
  } finally { await c.close(); await rm(dir, { recursive: true, force: true }); }
});

test('Temizlenmiş kopya ve analiz sonucu maskelenmez: kopya çalışır kalır', async () => {
  const r = await load(), before = r.nodes.map(n => n.expr), view = redactedView(r);
  assert.equal(redactedView(view), view); assert.deepEqual(r.nodes.map(n => n.expr), before); assert.ok(view.items.every((n, i) => n === view.nodes[n.id] && n.name === r.items[i].name));
  const dead = r.items.find(n => n.name === 'zz dead'), plan = cleanupPlan(r, [{ kind: 'node', id: dead.id }]), out = await buildCleanFiles(r, plan.rm), text = new TextDecoder().decode([...out.changed.values()][0]).replace(/\0/g, '');
  assert.ok(!text.includes('zz dead') && !text.includes('***')); for (const s of ['MEASVAL', 'CALCVAL', 'ROLEVAL', 'ANAHTARVAL', 'DESCVAL']) assert.ok(text.includes(s), s);
});

test('Betik maskelenmez; adda gizliye benzeyen değer varsa uyarı çıkar, yoksa çıkmaz', async () => {
  const m = { tables: [{ name: 'T', columns: [{ name: 'a', sourceColumn: 'a' }, { name: 'DateKey', sourceColumn: 'DateKey' }], measures: [{ name: 'eski token=ADVAL1', expression: '1' }, { name: 'KeyAccount', expression: '2' }] }] };
  const r = analyze(buildProjects([await extractGroup({ label: 'x', kind: 'zip', entries: [{ path: 'DataModelSchema', read: async () => enc({ model: m }) }] })]).projects[0]);
  const run = names => { const p = removalPlan(r, r.items.filter(n => names.includes(n.name)).map(n => ({ kind: 'node', id: n.id }))); return teScript(r, p, t); };
  const sc = run(['eski token=ADVAL1', 'KeyAccount']); assert.ok(sc.script.includes('Measures["eski token=ADVAL1"].Delete()') && sc.script.includes('Measures["KeyAccount"]'));
  assert.equal(scriptWarning(t, sc), t('script.secret')); assert.notEqual(t('script.secret'), makeT('tr')('script.secret')); assert.equal(scriptWarning(t, run(['KeyAccount', 'DateKey'])), '');
  assert.ok(carriesSecret('pwd=abc123') && !carriesSecret('') && !carriesSecret('Model.Tables["Key"].Columns["CustomerKey"].Delete();'));
});

test('Çıktı sınırı: ekran ve MCP yalnız maskelenmiş görünümü okur; asıl sonuç yalnız plan, betik ve kopyada', async () => {
  const app = await readFile(path.join(here, '../web/js/app.js'), 'utf8'), mcp = await readFile(path.join(here, '../mcp/server.mjs'), 'utf8');
  const fns = [...app.matchAll(/^(?:async )?function (\w+)[\s\S]*?(?=^(?:async )?function |^\/\* -----|(?![\s\S]))/gm)].filter(m => /const R = state\.res\b/.test(m[0])).map(m => m[1]);
  assert.deepEqual(fns.sort(), ['buildClean', 'buildRenameCopy', 'jumpTo', 'outputs', 'renderPanel']);
  assert.match(app, /scriptWarning\(t, teScript\(R, plan, t\)\)/); assert.match(app, /return resultTsv\(t, R\)/);
  assert.equal((mcp.match(/= pickProject\(r, model\)/g) || []).length, 2, 'yalnız silme planı ve ölçüm sorguları asıl sonucu okur');
  // app.js'in gerçekten çizdiği satır ayrıntısı: formül ve tablo formülü görünümden gelir
  assert.match(app, /function renderList\(\) \{\s+const R = state\.view;/); assert.match(app, /function itemsOfTab\(\) \{ const R = state\.view;/);
});
