// Kural örnekleri: hatalı ve düzelmiş yazım. Hem testte (tests/is-hatasi.test.mjs) hem kural sayfasında (tools/kural-sayfasi.mjs) kullanılır; sayfadaki örnek böylece her zaman denenmiş örnektir.
// tur: olcu (varsayılan), sutun (hesaplanan sütun), sorgu (Power Query, Sales tablosu)
const Q = 'Sql.Database("srv01", "Sales")';
export const ORNEK = {
  neverTrue: { kotu: 'CALCULATE (\n    [Revenue],\n    Sales[Kind] = "Online",\n    Sales[Kind] = "Store"\n)', iyi: 'CALCULATE (\n    [Revenue],\n    Sales[Kind] IN { "Online", "Store" }\n)' },
  alwaysTrue: { kotu: 'CALCULATE (\n    [Revenue],\n    Sales[Kind] <> "Return" || Sales[Kind] <> "Cancelled"\n)', iyi: 'CALCULATE (\n    [Revenue],\n    Sales[Kind] <> "Return" && Sales[Kind] <> "Cancelled"\n)' },
  deadBranch: { ad: 'Selected', kotu: 'SWITCH (\n    SELECTEDVALUE ( Sales[Kind] ),\n    "Online", [Revenue],\n    "Online", [Cost],\n    [Units]\n)', iyi: 'SWITCH (\n    SELECTEDVALUE ( Sales[Kind] ),\n    "Online", [Revenue],\n    "Store", [Cost],\n    [Units]\n)' },
  sameResult: { ad: 'Selected', kotu: 'SWITCH (\n    SELECTEDVALUE ( Sales[Kind] ),\n    "Revenue", [Revenue],\n    "Cost", [Revenue],\n    "Units", [Units]\n)', iyi: 'SWITCH (\n    SELECTEDVALUE ( Sales[Kind] ),\n    "Revenue", [Revenue],\n    "Cost", [Cost],\n    "Units", [Units]\n)' },
  sameSides: { ad: 'Cost share', kotu: 'DIVIDE ( [Cost], [Cost] )', iyi: 'DIVIDE ( [Cost], [Revenue] )' },
  growthBase: { ad: 'Growth', format: '0.0%', kotu: "VAR Prev =\n    CALCULATE ( [Revenue], SAMEPERIODLASTYEAR ( 'Date'[Date] ) )\nRETURN\n    DIVIDE ( [Revenue] - Prev, [Revenue] )", iyi: "VAR Prev =\n    CALCULATE ( [Revenue], SAMEPERIODLASTYEAR ( 'Date'[Date] ) )\nRETURN\n    DIVIDE ( [Revenue] - Prev, Prev )" },
  varInCalc: { ad: 'Online revenue', kotu: 'VAR Total = [Revenue]\nRETURN\n    CALCULATE ( Total, Sales[Kind] = "Online" )', iyi: 'CALCULATE ( [Revenue], Sales[Kind] = "Online" )' },
  sumInIter: { ad: 'Line total', kotu: 'SUMX ( Sales, SUM ( Sales[Qty] ) * Sales[Price] )', iyi: 'SUMX ( Sales, Sales[Qty] * Sales[Price] )' },
  sumProduct: { ad: 'Line total', kotu: 'SUM ( Sales[Qty] ) * SUM ( Sales[Price] )', iyi: 'SUMX ( Sales, Sales[Qty] * Sales[Price] )' },
  wrongReturn: { ad: 'Profit', kotu: 'VAR Income = [Revenue]\nVAR Result = Income - [Cost]\nRETURN\n    Income', iyi: 'VAR Income = [Revenue]\nVAR Result = Income - [Cost]\nRETURN\n    Result' },
  periodName: { ad: 'Revenue YTD', kotu: "TOTALMTD ( [Revenue], 'Date'[Date] )", iyi: "TOTALYTD ( [Revenue], 'Date'[Date] )" },
  countFact: { ad: 'Products sold', kotu: 'COUNT ( Sales[ProductID] )', iyi: 'DISTINCTCOUNT ( Sales[ProductID] )' },
  pctTwice: { ad: 'Cost rate', format: '0.0%', kotu: 'DIVIDE ( [Cost], [Revenue] ) * 100', iyi: 'DIVIDE ( [Cost], [Revenue] )' },
  rangeGap: { ad: 'Class', kotu: 'SWITCH (\n    TRUE (),\n    [Revenue] < 100, "Low",\n    [Revenue] > 100, "High"\n)', iyi: 'SWITCH (\n    TRUE (),\n    [Revenue] < 100, "Low",\n    [Revenue] >= 100, "High"\n)' },
  sortWrong: { tur: 'sirala', kotu: 'Year', iyi: 'MonthNo' },
  fixedDays: { ad: 'Revenue LY', kotu: "CALCULATE ( [Revenue], DATEADD ( 'Date'[Date], -365, DAY ) )", iyi: "CALCULATE ( [Revenue], DATEADD ( 'Date'[Date], -1, YEAR ) )" },
  skippedStep: { tur: 'sorgu', kotu: `let\n    Source = ${Q},\n    Renamed = Table.RenameColumns(Source, {{"amt", "Price"}}),\n    OnlyValid = Table.SelectRows(Renamed, each [Qty] > 0),\n    Typed = Table.TransformColumnTypes(Renamed, {{"Qty", Int64.Type}})\nin\n    Typed`, iyi: `let\n    Source = ${Q},\n    Renamed = Table.RenameColumns(Source, {{"amt", "Price"}}),\n    OnlyValid = Table.SelectRows(Renamed, each [Qty] > 0),\n    Typed = Table.TransformColumnTypes(OnlyValid, {{"Qty", Int64.Type}})\nin\n    Typed` },
  sameQuery: { tur: 'ikinci', kotu: 'let\n    Source = Csv.Document(File.Contents("//srv/data/sales_2025.csv")),\n    Typed = Table.PromoteHeaders(Source)\nin\n    Typed', iyi: 'let\n    Source = Csv.Document(File.Contents("//srv/data/sales_2026.csv")),\n    Typed = Table.PromoteHeaders(Source)\nin\n    Typed' },
  lookupRel: { tur: 'sutun', ad: 'Product name', yan: ['relatedCol'], kotu: "LOOKUPVALUE ( 'Product'[Name], 'Product'[ID], Sales[ProductID] )", iyi: "RELATED ( 'Product'[Name] )" },
  leapDay: { ad: 'Date last year', kotu: "VAR Day = MAX ( 'Date'[Date] )\nRETURN\n    DATE ( YEAR ( Day ) - 1, MONTH ( Day ), DAY ( Day ) )", iyi: "EDATE ( MAX ( 'Date'[Date] ), -12 )" },
  lookupBidi: { ad: 'First product', bidi: true, yan: ['bidi'], kotu: "LOOKUPVALUE ( 'Product'[Name], 'Product'[ID], 1 )", iyi: "CALCULATE (\n    LOOKUPVALUE ( 'Product'[Name], 'Product'[ID], 1 ),\n    REMOVEFILTERS ( Sales )\n)" },
  lookupIferror: { ad: 'First product', yan: ['iferror'], kotu: "IFERROR (\n    LOOKUPVALUE ( 'Product'[Name], 'Product'[ID], 1 ),\n    \"?\"\n)", iyi: "LOOKUPVALUE ( 'Product'[Name], 'Product'[ID], 1, \"?\" )" },
  countRows: { ad: 'Kinds', kotu: 'SUMX ( VALUES ( Sales[Kind] ), 1 )', iyi: 'COUNTROWS ( VALUES ( Sales[Kind] ) )' },
  refStyle: { ad: 'Average price', kotu: 'AVERAGE ( [Price] )', iyi: 'AVERAGE ( Sales[Price] )' },
  unusedVar: { ad: 'Total', kotu: 'VAR Old = [Cost]\nRETURN\n    [Revenue] * 2', iyi: '[Revenue] * 2' }
};
const col = (name, dataType = 'string', o = {}) => ({ name, dataType, sourceColumn: name, summarizeBy: 'none', ...o });
const part = (name, expression) => [{ name, mode: 'import', source: { type: 'm', expression } }];
/** Örneğin kurulduğu küçük, temiz model */
export function ornekModel({ tur = 'olcu', x = null, ad = 'Example', format = '0.0', rol = null, bidi = false } = {}) {
  const m = (name, expression, formatString = '0.0') => ({ name, expression, formatString, description: 'x' });
  const sales = { name: 'Sales', columns: [col('Date', 'dateTime', { isHidden: true }), col('ProductID', 'int64', { isHidden: true }), col('Kind'), col('Qty', 'int64', { summarizeBy: 'sum' }), col('Price', 'decimal', { summarizeBy: 'sum' })], measures: [m('Revenue', 'SUMX ( Sales, Sales[Price] * 1.2 )'), m('Cost', 'SUM ( Sales[Price] )'), m('Units', 'SUM ( Sales[Qty] )')], partitions: part('Sales', `let Source = ${Q}, T = Source{[Item="Sales"]}[Data] in T`) };
  const M = { model: { tables: [sales,
    { name: 'Date', columns: [col('Date', 'dateTime'), col('Year', 'int64'), col('Month', 'string', { sortByColumn: 'MonthNo' }), col('MonthNo', 'int64')], partitions: part('Date', '#table({}, {})') },
    { name: 'Product', columns: [col('ID', 'int64'), col('Name')], partitions: part('Product', `let Source = ${Q}, T = Source{[Item="Product"]}[Data] in T`) }],
  relationships: [{ name: 'a', fromTable: 'Sales', fromColumn: 'Date', toTable: 'Date', toColumn: 'Date' }, { name: 'b', fromTable: 'Sales', fromColumn: 'ProductID', toTable: 'Product', toColumn: 'ID', ...(bidi ? { crossFilteringBehavior: 'bothDirections' } : {}) }], roles: [] } };
  if (rol) M.model.roles.push({ name: 'R', modelPermission: 'read', tablePermissions: [{ name: 'Product', filterExpression: rol }] });
  if (x == null) return M;
  if (tur === 'olcu') sales.measures.push(m(ad, x, format)); else if (tur === 'sutun') sales.columns.push({ type: 'calculated', name: ad, dataType: 'string', summarizeBy: 'none', expression: x });
  else if (tur === 'sorgu') sales.partitions = part('Sales', x); else if (tur === 'sirala') M.model.tables[1].columns[2].sortByColumn = x;
  else { sales.partitions = part('Sales', ORNEK.sameQuery.kotu); M.model.tables.push({ name: 'Sales 2026', columns: [col('Qty', 'int64', { summarizeBy: 'sum' })], partitions: part('Sales 2026', x) }); }
  return M;
}
