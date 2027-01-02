// Gerçek bir PBIP'in iki kopyası: node ad-kopya.mjs <klasör> <yeni adlı kopya> <kırık kopya>. Raporda en çok kullanılan ölçünün adı değişir.
// Kırık kopyada yalnız model değişir, rapor eski adla kalır: Power BI'ın uyarısını gerçekten görebildiğimizi kanıtlar.
import { cp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { readPath } from '../../mcp/files.mjs';
import { analyze, buildProjects } from '../../web/js/core.js';
import { buildRename, copyRenameBlock, verifyRename } from '../../web/js/ad-degistir.js';
const [giris, yeni, kirik] = process.argv.slice(2), r = await readPath(path.resolve(giris)), R = analyze(buildProjects([r.extraction]).projects[0]);
const n = R.nodes.filter(x => x.kind === 'measure' && x.origin === 'model').sort((a, b) => b.usages.length - a.usages.length)[0], ad = `Yeni ad 'ş' ${n.name}`, b = copyRenameBlock(R, n, ad); if (b) { console.log('HATA  engellendi', b); process.exit(1); }
const o = await buildRename(R, n, ad), v = await verifyRename(R, n, ad, o); console.log(`${n.table}[${n.name}] → ${ad}: ${n.usages.length} rapor kullanımı, ${o.places.model} model + ${o.places.report} rapor dosyası, doğrulama ${v.ok}`); if (!v.ok || !o.places.report) { console.log('HATA ', v.problems); process.exit(1); }
for (const [hedef, sec] of [[yeni, () => true], [kirik, p => /\.tmdl$|\.bim$/i.test(p)]]) { await cp(giris, hedef, { recursive: true }); for (const [p, d] of o.changed) if (sec(p)) await writeFile(path.join(hedef, ...p.split('/')), d); }
