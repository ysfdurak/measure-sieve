// Belgele modu: gizli bilgi maskeleme (ekran, devir belgesi, MCP), kaynak okuma ve "nerede kullanılıyor" satırları.
// Kimlikler (M10 …) 16 Aralık 2026 çok gözlü denetimindeki bulgulardır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { extractGroup, buildProjects, analyze } from '../web/js/core.js';
import { redactSecrets, isSecretName } from '../web/js/redact.js';
import { sourcesOfM, parameterValue, buildLineage, traceUp, traceDown } from '../web/js/lineage.js';
import { explainAll } from '../web/js/explain.js';
import { sourcesHtml, measuresHtml, modelHtml, lineageHtml, sourceLabel } from '../web/js/docview.js';
import { handoverMarkdown, handoverHtml } from '../web/js/docgen.js';
import { makeT } from '../web/js/i18n.js';

const here = path.dirname(fileURLToPath(import.meta.url)), req = createRequire(path.join(here, '../mcp/package.json'));
const enc = s => new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s));
const entry = (p, data) => ({ path: p, read: async () => enc(data) });
const t = makeT('en'), META = { date: '2026-12-16', file: 'x.pbit' };
const mp = (expression, x = {}) => ({ partitions: [{ name: 'p', mode: 'import', source: { type: 'm', expression } }], ...x });
const T = (name, cols, meas = {}, x = {}) => ({ name, columns: cols.map(c => ({ name: c, sourceColumn: c })), measures: Object.entries(meas).map(([n, e]) => ({ name: n, expression: e })), ...x });
const layout = (...ms) => ({ sections: [{ name: 's', displayName: 'Overview', visualContainers: ms.map((n, i) => ({ config: JSON.stringify({ name: 'v' + i, singleVisual: { visualType: 'card', prototypeQuery: { From: [{ Name: 's', Entity: 'Sales' }], Select: [{ Measure: { Expression: { SourceRef: { Source: 's' } }, Property: n }, Name: n }] } } }) })) }] });
async function load(entries) { const g = await extractGroup({ label: 'x', kind: 'zip', entries }); const r = analyze(buildProjects([g]).projects[0]); return { r, L: buildLineage(r), EX: explainAll(r, 'en') }; }
const model = (m, rep) => load([entry('DataModelSchema', { model: m }), ...(rep ? [entry('Report/Layout', rep)] : [])]);
const src = (m, params = new Map(), q = new Set(), tb = new Set()) => sourcesOfM(m, params, q, tb);

const SECRETS = ['Gizli123', 'Parola9', 'SECRET123KEY', 'SUPERSECRET', 'ABC123TOKEN', 'Passw0rd!', 'TOKENXYZ', 'Zzz9', 'TenantSifre', 'HamDeger77'];
const secretModel = () => ({ tables: [
  T('Sales', ['id'], { Rev: 'SUM(Sales[id])' }, mp('let S = Odbc.DataSource("dsn=Netsis;uid=sa;pwd=Gizli123", [H=true]) in S')), T('A', ['id'], {}, mp('let S = OleDb.DataSource("provider=X;data source=eski;password=Parola9") in S')),
  T('B', ['id'], {}, mp('let S = Json.Document(Web.Contents("https://api.firma.com/v1/orders?apikey=SECRET123KEY&y=1")) in S')), T('C', ['id'], {}, mp('let S = OData.Feed("https://x.com/odata/?api_key=ABC123TOKEN") in S')),
  T('D', ['id'], {}, mp('let S = Sql.Databases("srv-old;Password=Passw0rd!") in S')), T('E', ['id'], {}, mp('let S = Json.Document(Web.Contents("https://a.com", [RelativePath="v1/x", Headers=[Authorization="Bearer TOKENXYZ"], Query=[key="HamDeger77"]])) in S')),
  T('F', ['id'], {}, { partitions: [{ name: 'p', source: { type: 'query', query: 'select 1', dataSource: 'DS1' } }] }), T('G', ['id'], {}, mp('let S = Web.Contents("https://b.com/?token=" & ApiKey), Parola = "TenantSifre" in S'))
], expressions: [{ name: 'ApiKey', kind: 'm', expression: '"SUPERSECRET" meta [IsParameterQuery=true, Type="Text"]' }], dataSources: [{ type: 'provider', name: 'DS1', connectionString: 'Provider=SQLNCLI11;Data Source=legacysrv;Password=Zzz9' }] });

test('M10: parola ve anahtar ekranda ve iki devir belgesinde görünmez; sunucu, dsn ve adres görünür', async () => {
  const { r, L, EX } = await model(secretModel(), layout('Rev')), ds = { start: { kind: 'source', id: 0 } };
  const out = { kaynaklar: sourcesHtml(t, r, L), soy: lineageHtml(t, r, L, ds), md: handoverMarkdown(t, r, L, EX, META), html: handoverHtml(t, r, L, EX, META, 'en') };
  for (const [k, v] of Object.entries(out)) for (const s of SECRETS) assert.ok(!v.includes(s), `${k}: ${s}`);
  for (const x of ['dsn=Netsis;uid=sa;pwd=***', 'data source=eski', 'srv-old', 'apikey=***', 'legacysrv', 'ApiKey</b> = <code>***']) assert.ok(out.kaynaklar.includes(x), x);
  for (const l of ['tr', 'en']) assert.match(makeT(l)('ex.note'), /\*\*\*/);
});

test('M10: MCP çıktısında da görünmez (soyagaci, devir_belgesi, modeli_tara)', async () => {
  const { Client } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')).href), { StdioClientTransport } = await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')).href), JSZip = req('jszip');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ms-gizli-')), file = path.join(dir, 'g.pbit'), z = new JSZip();
  z.file('DataModelSchema', JSON.stringify({ model: secretModel() })); z.file('Report/Layout', JSON.stringify(layout('Rev'))); await writeFile(file, await z.generateAsync({ type: 'nodebuffer' }));
  const c = new Client({ name: 'test', version: '1.0.0' }); await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(here, '../mcp/server.mjs'), dir] }));
  try {
    const calls = [['devir_belgesi', {}], ['modeli_tara', { tumu: true }], ...['Sales', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].flatMap(ad => [['soyagaci', { ad }], ['oge_detayi', { ad }]])];
    for (const [name, a] of calls) { const x = (await c.callTool({ name, arguments: { yollar: [file], dil: 'en', ...a } })).content[0].text; for (const s of SECRETS) assert.ok(!x.includes(s), `${name} ${a.ad || ''}: ${s}`); if (name === 'soyagaci' && a.ad === 'Sales') assert.match(x, /pwd=\*\*\*/); }
  } finally { await c.close(); await rm(dir, { recursive: true, force: true }); }
});

test('M10: maskeleme okunur kalır; parola olmayan metne dokunmaz', () => {
  for (const s of ['let Token = Json.Document(x), S = "C:\\veri\\parola listesi.xlsx" in S', 'each [Password Reset] = "no"', '{[Schema="dbo",Item="TokenTable"]}', 'srv-01', 'https://x.com/a?sayfa=2']) assert.equal(redactSecrets(s), s);
  assert.equal(redactSecrets('"…;pwd=" & "abc" & ";x=1"'), '"…;pwd=" & "***" & ";x=1"'); assert.equal(redactSecrets('https://ali:veli@h/x'), 'https://ali:***@h/x'); assert.equal(redactSecrets('"sk-live-abc123DEF"'), '"***"'); assert.equal(redactSecrets(null), null);
  assert.ok(isSecretName('DB_Password') && isSecretName('ApiKey') && isSecretName('Şifre') && !isSecretName('Sunucu') && !isSecretName('Monkey'));
});

test('M16: modelde olmayan öğeye başvuru açıklamada, "Dikkat edilecekler"de ve belgede yazar', async () => {
  const { r, L, EX } = await model({ tables: [T('Sales', ['a'], { Bad: '[Does Not Exist] + SUM(Sales[Gone])' })] }, layout('Bad'));
  assert.match(measuresHtml(t, r, L, EX, {}), /Reference not found in the model: Sales\[Gone\], \[Does Not Exist\]/);
  assert.match(modelHtml(t, r, L), /refer to something not in the model: Sales\[Bad\]/);
  const md = handoverMarkdown(t, r, L, EX, META); assert.match(md, /- Formulas that refer to something not in the model: Sales\\\[Bad\\\]/); assert.match(md, /\*\*Reference not found in the model/);
});

test('M28: başka ölçü üzerinden görsele ulaşan ölçü "kullanılmıyor" görünmez; belgede her ölçünün durumu var', async () => {
  const { r, L, EX } = await model({ tables: [T('Sales', ['a'], { Profit: '[Cost] * 2', Cost: 'SUM(Sales[a])', Rls: 'USERNAME()', Dead: '1' })], roles: [{ name: 'R', tablePermissions: [{ name: 'Sales', filterExpression: '[Rls] = "x"' }] }] }, layout('Profit'));
  const md = handoverMarkdown(t, r, L, EX, META), part = n => md.split(`**${n}**`)[1].split('```')[0];
  assert.match(part('Cost'), /Status: Indirect use · Used on pages: through Profit \(Overview\)/); assert.match(part('Profit'), /Status: Used · Used on pages: Overview \(1\)/);
  assert.match(part('Rls'), /not in a visual; In security role: R › Sales/); assert.match(part('Dead'), /Status: Looks unused · Used on pages: _not used in any visual_/);
  assert.match(measuresHtml(t, r, L, EX, {}), /Used in: through Profit \(Overview\)/); assert.match(handoverHtml(t, r, L, EX, META, 'en'), /through Profit \(Overview\)/);
});

test('M30: nesne güvenliği (OLS) devir belgesinin rol bölümünde', async () => {
  const { r, L, EX } = await model({ tables: [T('Sales', ['a', 'RowGUID']), T('Pay', ['x'])], roles: [{ name: 'Managers', tablePermissions: [{ name: 'Sales', columnPermissions: [{ name: 'RowGUID', metadataPermission: 'none' }] }, { name: 'Pay', metadataPermission: 'none' }] }] });
  const md = handoverMarkdown(t, r, L, EX, META); assert.match(md, /Object-level security \(OLS\): Sales\\\[RowGUID\\\]: hidden from the role/); assert.match(md, /'Pay': hidden from the role/); assert.match(md, /assigned to the security roles \(1\)/);
  assert.match(handoverHtml(t, r, L, EX, META, 'en'), /Sales\[RowGUID\]: hidden from the role/);
});

test('M31: soyağacı ölçünün durduğu tabloyu değil kullandığı tabloyu izler', async () => {
  const { r, L } = await model({ tables: [T('Sales', ['a'], { Count: "COUNTROWS('Scenario')", FromCt: 'COUNTROWS(Copy)' }, mp('Sql.Database("srv-01","DW")')), T('Scenario', [], {}, { columns: [{ name: 'S', type: 'calculatedTableColumn' }], partitions: [{ name: 'p', source: { type: 'calculated', expression: '{1}' } }] }),
    T('Copy', [], {}, { columns: [{ name: 'a', type: 'calculatedTableColumn' }], partitions: [{ name: 'p', source: { type: 'calculated', expression: "'Sales'" } }] })] }, layout('Count'));
  const id = n => ({ kind: 'node', id: r.nodes.find(x => x.name === n).id }), names = u => u.tables.map(i => r.tables[i].name).sort();
  const a = traceUp(r, L, id('Count')); assert.deepEqual(names(a), ['Scenario']); assert.deepEqual(a.sources, []);
  const b = traceUp(r, L, id('FromCt')); assert.deepEqual(names(b), ['Copy', 'Sales']); assert.equal(b.sources.length, 1);
  const down = traceDown(r, L, { kind: 'table', id: r.tables.find(x => x.name === 'Scenario').id }); assert.equal(down.visuals.length, 1, 'bütün olarak anılan tablo değişince görsel etkilenir');
  assert.deepEqual(traceDown(r, L, { kind: 'table', id: r.tables.find(x => x.name === 'Sales').id }).visuals, [], 'ölçü yalnız Sales klasöründe duruyor');
});

test('M32: birleştirilen sorgunun kaynağı, birleştiren tabloyu da besler', async () => {
  const { r, L } = await model({ tables: [T('Sales', ['a'], { Rev: 'SUM(Sales[a])' }, mp('let o = Sql.Database("erp","E"), j = Table.NestedJoin(o, {"k"}, Customers, {"k"}, "c") in j')), T('Customers', ['k'], {}, mp('Excel.Workbook(File.Contents("D:\\cust.xlsx"), null, true)'))] }, layout('Rev'));
  const x = L.sources.find(s => s.type === 'excel'); assert.match(sourcesHtml(t, r, L), /cust\.xlsx<\/button><\/td><td>Sales, Customers<\/td>/);
  assert.ok(traceUp(r, L, { kind: 'visual', id: 0 }).sources.includes(x.id)); assert.equal(traceDown(r, L, { kind: 'source', id: x.id }).visuals.length, 1);
});

test('M33 + M58: parametre ve önceki adımla kurulan konum eksiksiz okunur; değeri bilinmeyen parça adıyla görünür', () => {
  const P = new Map([['sunucu', { value: 'srv-9' }], ['vt', { value: 'DWH' }], ['ortam', { value: null }]]);
  assert.deepEqual(src('let S = Sql.Database(Sunucu & ".firma.local", Vt) in S', P).sources[0], { type: 'sql', location: 'srv-9.firma.local', param: 'Sunucu', database: 'DWH' });
  assert.equal(src('let S = Sql.Database(Ortam & ".firma.local", "D") in S', P).sources[0].location, '{Ortam}.firma.local');
  assert.deepEqual(src('let Path = "C:\\data\\" & Ortam & ".csv", S = Csv.Document(File.Contents(Path)) in S', P).sources.map(s => [s.type, s.location]), [['csv', 'C:\\data\\{Ortam}.csv']]);
  assert.doesNotThrow(() => src('let a = b, b = a, S = Csv.Document(File.Contents(a)) in S'), 'döngülü adım kilitlemez');
});

test('M34 + M35: eski tarz veri kaynağı ve DirectLake tablosu kaynağına bağlanır (TMSL ve TMDL)', async () => {
  const a = await model({ tables: [T('Legacy', ['id'], {}, { partitions: [{ name: 'p', source: { type: 'query', query: 'select 1', dataSource: 'DS1' } }] }), T('Lake', ['k'], {}, { partitions: [{ name: 'p', mode: 'directLake', source: { type: 'entity', entityName: 'g', expressionSource: 'DatabaseQuery' } }] })],
    expressions: [{ name: 'DatabaseQuery', kind: 'm', expression: 'let d = Sql.Database("xyz.fabric.microsoft.com", "lh") in d' }], dataSources: [{ type: 'provider', name: 'DS1', connectionString: 'Provider=SQLNCLI11;Data Source=legacysrv;Initial Catalog=DB1' }] });
  const b = await load([entry('M.SemanticModel/definition/tables/Lake.tmdl', 'table Lake\n\tcolumn k\n\t\tsourceColumn: k\n\n\tpartition p = entity\n\t\tmode: directLake\n\t\tsource\n\t\t\tentityName: g\n\t\t\texpressionSource: DatabaseQuery\n'), entry('M.SemanticModel/definition/tables/Legacy.tmdl', 'table Legacy\n\tcolumn id\n\t\tsourceColumn: id\n\n\tpartition p = query\n\t\tsource\n\t\t\tquery = select 1\n\t\t\tdataSource: DS1\n'),
    entry('M.SemanticModel/definition/expressions.tmdl', 'expression DatabaseQuery = let d = Sql.Database("xyz.fabric.microsoft.com", "lh") in d\n'), entry('M.SemanticModel/definition/dataSources.tmdl', 'dataSource DS1 = provider\n\tconnectionString: Provider=SQLNCLI11;Data Source=legacysrv;Initial Catalog=DB1\n')]);
  for (const { r, L } of [a, b]) {
    const fed = loc => { const s = L.sources.find(x => x.location === loc); assert.ok(s, loc); return [...new Set(s.queries.map(i => L.queries[i].table).filter(Boolean))]; };
    assert.deepEqual(fed('legacysrv'), ['Legacy']); assert.deepEqual(fed('xyz.fabric.microsoft.com'), ['Lake']); assert.equal(L.sources.find(x => x.location === 'legacysrv').type, 'sql');
    assert.match(modelHtml(t, r, L), /DirectLake/); assert.doesNotMatch(sourcesHtml(t, r, L), /no external source/);
  }
});

test('M36: Fabric, Lakehouse ve SAP HANA tanınır; tanınmayan çağrı varken "dış kaynak yok" denmez', () => {
  const ty = m => src(m).sources.map(s => s.type);
  assert.deepEqual(ty('Fabric.Warehouse(null)'), ['warehouse']); assert.deepEqual(ty('Lakehouse.Contents(null)'), ['lakehouse']); assert.deepEqual(ty('SapHana.Database("h:1")'), ['saphana']);
  for (const k of ['warehouse', 'lakehouse', 'saphana']) for (const l of ['tr', 'en']) assert.doesNotMatch(sourceLabel(makeT(l), { type: k }).type, /^src\./);
  assert.deepEqual(src('let S = Acme.Warehouse("x") in S').unknown, ['Acme.Warehouse']); assert.deepEqual(src('let S = Acme.GetEverything("x") in S').unknown, ['Acme.GetEverything']);
  assert.deepEqual(src('let S = Table.FromList(List.Dates(#date(2020,1,1), 10, #duration(1,0,0,0)), Splitter.SplitByNothing()) in S').unknown, [], 'standart kitaplık bağlayıcı değildir');
});

test('M37: web adresi "Dosya" değildir ve RelativePath görünür; dosyadan JSON dosyadır', () => {
  const one = m => { const s = src(m).sources; assert.equal(s.length, 1); return [s[0].type, s[0].location]; };
  assert.deepEqual(one('Json.Document(Web.Contents("https://api.example.com", [RelativePath="v1/x", Headers=[A="b"]]))'), ['web', 'https://api.example.com/v1/x']);
  assert.deepEqual(one('Json.Document(Web.Contents("https://api.firma.com/v1/orders"))'), ['web', 'https://api.firma.com/v1/orders']); assert.deepEqual(one('Json.Document(File.Contents("C:\\a.json"))'), ['file', 'C:\\a.json']);
  assert.equal(t('src.type.web'), 'Web / API');
});

test('M38: tarih parametresinin değeri okunur', () => {
  const v = x => parameterValue(x + ' meta [IsParameterQuery=true, Type="DateTime"]').value;
  assert.equal(v('#datetime(2024, 1, 1, 0, 0, 0)'), '2024-01-01 00:00:00'); assert.equal(v('#date(2024, 11, 5)'), '2024-11-05'); assert.equal(v('#duration(1, 0, 0, 0)'), '#duration(1, 0, 0, 0)'); assert.equal(v('30'), '30'); assert.equal(v('null'), null);
});
