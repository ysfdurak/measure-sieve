"""Ölçü Eleği altın soruları: doğru liste ve yargı. Uygulamanın kodu çalıştırılmaz, içe aktarılmaz (yöntem: BENI-OKU.md).

gercek():  kurucunun yazdığı "kim kimi kullanıyor" kaydından yürüyerek kullanılan öğeleri bulur. Dosya metni okunmaz.
*_yargi(): uygulamanın çıktısını o listeyle karşılaştırır. Betik ve temiz kopya burada kendi küçük okuyucumuzla açılır.
Anahtar: "m|Tablo|Ölçü", "c|Tablo|Sütun", "t|Tablo".
"""
import json
import re
from collections import Counter


def gercek(M):
    """{anahtar: "kullan" | "gri" | "bos"} ve bağımlılıklar.
    kullan: silinirse rapor, formül, güvenlik, ilişki ya da görünüm bozulur. bos: hiçbir yerde geçmez.
    gri: doğrusu tartışmalı (kullanılmayan tablonun ilişki anahtarı, tarih anahtarı, hesap grubunun sütunları); sorulmaz."""
    dep = {}
    for t in M.tables:
        ad = t["name"]
        dep[("t", ad)] = list(t["tdeps"])
        for m in t["meas"]:
            ek = m["more"]
            dep[("m", ad, m["name"])] = list(m["deps"]) + [x for k in ("fsd", "drd") if ek.get(k) for x in ek[k][1]] + (ek["kpi"][2] if ek.get("kpi") else [])
        for c in t["cols"]:
            d = list(c["deps"])
            d += [("c", ad, c[k]) for k in ("sort", "groupby") if c.get(k)]
            if t["param"]:  # alan parametresi: bir sütunu kullanan seçim listesinin tamamını kullanır
                d += [("c", ad, x["name"]) for x in t["cols"]]
            if c.get("alt"):
                d.append(tuple(c["alt"]))
            dep[("c", ad, c["name"])] = d + list(t["tdeps"])

    kok = [x for R in M.reports for x, _ in R["kok"]]
    for r in M.roles:
        kok += [x for _, _, ds in r["perms"] for x in ds] + [("c", t, c) for t, c in r["ols"]]
    for t in M.tables:
        if t["cg"]:
            kok += [x for ci in t["cg"] for x in ci["deps"]] + list(t["nosel"][1] if t.get("nosel") else [])
        kok += [x for k in ("detail", "cover") if t[k] for x in t[k][1]]
        if t.get("cal"):
            kok.append(("c", t["name"], t["cal"][1]))
        for c in t["cols"]:
            if c.get("alt"):
                kok += [("c", t["name"], c["name"]), tuple(c["alt"])]
    kok += [x for f in M.functions for x in f["deps"]] + list(getattr(M, "zorla_kullan", []))

    def yuru(basla, gorulen):
        kuyruk = list(basla)
        while kuyruk:
            x = kuyruk.pop()
            if x not in gorulen:
                gorulen.add(x)
                kuyruk += dep[x]
        return gorulen

    kullan = yuru(kok, set())
    canli = {x[1] for x in kullan}
    gri, iliski = set(M.gri) | set(M.zorla), []
    for r in M.rels:
        for uc in (("c", *r["f"]), ("c", *r["t"])):
            if r["f"][0] in canli and r["t"][0] in canli:
                iliski.append(uc)
            else:
                gri |= {uc, *dep[uc]}
    yuru(iliski, kullan)
    for t in M.tables:
        sutun = [("c", t["name"], c["name"]) for c in t["cols"]]
        if t["cg"] or (t["param"] and not any(x in kullan for x in sutun)):
            gri |= set(sutun)
        gri |= {("c", t["name"], c["name"]) for c in t["cols"] if c["key"]}
        if any(x[1] == t["name"] for x in kullan):
            kullan.add(("t", t["name"]))
        else:  # hiç kullanılmayan tablonun kendisi sorulmaz: ilişki yolunda olabilir
            gri.add(("t", t["name"]))
    # Yalnız hiçbir görselde olmayan rapor ölçüsünün kullandıkları: silinirse o ölçü bozulur ama rapor değişmez
    gri |= yuru(getattr(M, "grikok", []), set())
    if getattr(M, "yalniz_olcu", False):  # satır sonu hiç kullanmayan model: kesilmişinden ayırt edilemez, yalnız ölçüler sorulur
        gri |= yuru([x for x in dep if x[0] != "m"], set())
    durum = {"|".join(x): "kullan" if x in kullan else "gri" if x in gri else "bos" for x in dep}
    return durum, {"|".join(k): ["|".join(z) for z in v] for k, v in dep.items()}


def ozet(liste, n=4):
    """Karşılaştırılan metin: "" ya da "3: a, b, c". Boş metin sorun yok demektir."""
    s = sorted(set(liste))
    return f"{len(s)}: {', '.join(s[:n])}{' …' if len(s) > n else ''}" if s else ""


# ---------------------------------------------------------------- liste


def liste_yargi(durum, ogeler, tablolar):
    """ogeler: {anahtar: durum adı}, tablolar: {ad: durum adı}; aday = "unused" ya da "chain"."""
    aday = {k for k, s in ogeler.items() if s in ("unused", "chain")} | {"t|" + t for t, s in tablolar.items() if s in ("unused", "chain")}
    return dict(
        yanlisAday=ozet(k for k in aday if durum.get(k) == "kullan" and k[0] != "t"),
        yanlisTablo=ozet(k for k in aday if durum.get(k) == "kullan" and k[0] == "t"),
        kacanAday=ozet(k for k, d in durum.items() if d == "bos" and k in ogeler and k not in aday),
        eksikOge=ozet(k for k in durum if k[0] != "t" and k not in ogeler and "LocalDate" not in k),
    ), aday


# ---------------------------------------------------------------- silme betiği ve Power Query adımı


def betik_oku(metin):
    """Tabular Editor betiğindeki silme satırları → anahtarlar; tanınmayan satır "??" ile döner."""
    coz = lambda s: s.replace('\\"', '"').replace("\\\\", "\\")
    cikti = []
    for satir in metin.split("\n"):
        m = re.match(r'^Model\.Tables\["((?:[^"\\]|\\.)*)"\](?:\.(Measures|Columns)\["((?:[^"\\]|\\.)*)"\])?\.Delete\(\);$', satir)
        if m:
            cikti.append("t|" + coz(m[1]) if not m[2] else ("m|" if m[2] == "Measures" else "c|") + coz(m[1]) + "|" + coz(m[3]))
        elif satir.strip() and not satir.startswith("//"):
            cikti.append("??" + satir)
    return cikti


def power_query_oku(metin):
    """Table.RemoveColumns adımları → sütun anahtarları (üstteki yorum tablo adıdır)."""
    cikti, tablo = [], None
    for satir in metin.split("\n"):
        m = re.match(r"^// (.+)$", satir)
        if m and tablo is None:
            tablo = m[1]
        m = re.search(r"\{(.*)\}\)$", satir)
        if m:
            cikti += [f"c|{tablo}|" + x.replace('""', '"') for x in re.findall(r'"((?:[^"]|"")*)"', m[1])]
            tablo = None
    return cikti


def genislet(silinen, durum):
    """Tablo silinince bütün üyeleri de gider."""
    s = set(silinen)
    for x in silinen:
        if x.startswith("t|"):
            s |= {k for k in durum if k.split("|")[1] == x[2:]}
    return s


def sira_hatasi(betik, dep):
    """Betik önce kullananı siler: yarıda durursa kalan model bozulmaz. Tablo satırı bütün üyelerini siler."""
    yer = {}
    for i, x in enumerate(betik):
        for k in genislet([x], dep):
            yer.setdefault(k, i)
    return ozet(f"{z} önce, {k} sonra" for k in yer for z in dep.get(k, []) if yer.get(z, yer[k]) < yer[k] and k not in yuru_dep(z, dep))


def yuru_dep(x, dep):
    """x'in dolaylı kullandıkları: iki öğe birbirini kullanıyorsa sıra sorulmaz."""
    g, kuyruk = set(), [x]
    while kuyruk:
        for z in dep.get(kuyruk.pop(), []):
            if z not in g:
                g.add(z)
                kuyruk.append(z)
    return g


def silme_yargi(silinen, durum, dep):
    s = genislet([x for x in silinen if not x.startswith("??")], durum)
    return dict(
        yanlisSilinen=ozet(x for x in s if durum.get(x) == "kullan"),
        kirilan=ozet(f"{k} → {z}" for k, v in dep.items() if k not in s and "LocalDate" not in k for z in v if z in s),
        taninmayan=ozet([x for x in s if x not in durum] + [x for x in silinen if x.startswith("??")]),
    ), s


# ---------------------------------------------------------------- temiz kopya


def bloklar(metin):
    """TMDL dosyasının bir sekme düzeyindeki blokları: [(başlık, satırlar)]; açıklama satırı altındaki nesnenindir."""
    out, cit = [("", [])], False
    for satir in metin.replace("\ufeff", "").replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        satir = re.sub(r"^( {4})+", lambda m: "\t" * (len(m[0]) // 4), satir)
        if not cit and re.match(r"^\t?[A-Za-z/]", satir):
            out.append((satir.strip(), []))
        out[-1][1].append(satir.rstrip())
        if len(out) > 1 and out[-2][0].startswith("///") and not out[-1][0].startswith("///"):
            baslik, ls = out.pop()
            onceki = out.pop()
            out.append((baslik, onceki[1] + ls))
        cit ^= satir.count("```") % 2 == 1
    return [(b, [x for x in ls if x.strip()]) for b, ls in out]


def tmdl_adi(baslik):
    s = re.sub(r"^\w+\s+", "", baslik)
    m = re.match(r"'((?:[^']|'')*)'", s) if s[:1] == "'" else re.match(r"[^\s=]+", s)
    return m[m.lastindex or 0].replace("''", "'") if m else s  # kesik başlık olduğu gibi kalır


def _bim_farki(once, sonra, s):
    A, B, hata = json.loads(once)["model"], json.loads(sonra.lstrip("\ufeff"))["model"], []
    kalan = {t["name"]: t for t in B["tables"]}
    for t in A["tables"]:
        ad = t["name"]
        if "t|" + ad in s:
            hata += [f"tablo duruyor: {ad}"] if ad in kalan else []
            continue
        if ad not in kalan:
            hata.append(f"tablo kayıp: {ad}")
            continue
        for alan, h in (("measures", "m"), ("columns", "c")):
            bek, gel = [dict(o) for o in t.get(alan, []) if f"{h}|{ad}|{o['name']}" not in s], kalan[ad].get(alan, [])
            for o in bek:
                if o.get("sortByColumn") and f"c|{ad}|{o['sortByColumn']}" in s:
                    del o["sortByColumn"]
            if [o["name"] for o in bek] != [o["name"] for o in gel]:
                hata.append(f"{ad}: {alan} listesi farklı")
            else:
                hata += [f"{ad}[{o['name']}] değişti" for o, g in zip(bek, gel) if json.dumps(o, sort_keys=True) != json.dumps(g, sort_keys=True)]
        hata += [f"{ad}: {alan} değişti" for alan in ("partitions", "calculationGroup", "calendars", "defaultDetailRowsDefinition") if t.get(alan) != kalan[ad].get(alan)]
    if not any(x.startswith("t|") for x in s):
        hata += [f"{alan} değişti" for alan in ("roles", "functions", "expressions") if A.get(alan) != B.get(alan)]
    return hata


def kopya_farki(dosyalar, degisen, silinen, durum):
    """Temiz kopya = asıl eksi silinenler mi? Silinen dışında değişen her blok hatadır."""
    s, hata = genislet(silinen, durum), []
    for yol, yeni in degisen.items():
        if yeni is None:
            continue
        eski = dosyalar[yol]
        eski = eski["u16"] if isinstance(eski, dict) else eski
        if yol.endswith(".bim") or yol == "DataModelSchema":
            hata += _bim_farki(eski, yeni, s)
        elif yol.endswith(".tmdl") and "/tables/" in yol:
            A = bloklar(eski)
            tablo = next((tmdl_adi(b) for b, _ in A if b.startswith("table ")), None)
            bek = [x for b, ls in A if not (b.split(" ")[0] in ("measure", "column") and f"{b[0]}|{tablo}|{tmdl_adi(b)}" in s) for x in ls]
            fark = Counter(bek)
            fark.subtract(Counter(x for _, ls in bloklar(yeni) for x in ls))
            serbest = re.compile(r"^\s*(sortByColumn: |hierarchy|level|column:|lineageTag: [lh]-1)")  # silinen sütunun sıralaması ve hiyerarşi düzeyi de gider
            hata += [f"{yol.split('/')[-1]}: {x.strip()}" for x, n in fark.items() if n and not serbest.match(x)]
    return hata
