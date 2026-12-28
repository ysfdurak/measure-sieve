"""İkinci kurucu: başka alan sözlüğü; ağırlık roller, birden çok rapor, aynı adlı rapor ölçüsü, metin içindeki JSON ve satır sonu kullanmayan dosyalar."""

import copy
import importlib.util
import json
import os
import random
import re
from pathlib import Path

# model.py ayrı bir kopya olarak yüklenir: alan sözlüğü ve rol yazıcısı burada değişir, birinci kurucuyu etkilemez
_t = importlib.util.spec_from_file_location("model_ikinci", Path(__file__).with_name("model.py"))
U = importlib.util.module_from_spec(_t)
_t.loader.exec_module(U)
globals().update({k: v for k, v in vars(U).items() if not k.startswith("__")})

U.ALAN.clear()
U.ALAN.update(
    {
        "saglik": dict(
            olgu=("Muayene", ["Ücret", "Süre Dk", "Katkı Payı", "İlaç Tutarı", "Protokol", "Kanal Kodu"]),
            olgu2=("Randevu", ["Bekleme Dk", "İptal", "Hatırlatma"]),
            boyut=[("Hasta", ["Hasta Adı", "Yaş Grubu", "İl", "Sigorta Türü", "Uyruk"]), ("Hekim", ["Hekim Adı", "Branş", "Kıdem", "Nöbet Grubu"]), ("Poliklinik", ["Poliklinik Adı", "Blok", "Kat"])],
        ),
        "nakliye": dict(
            olgu=("Sevkiyat", ["Navlun", "Desi", "Km", "Yakıt", "İrsaliye", "Yön"]),
            olgu2=("Hasar", ["Hasar Tutarı", "Parça", "Sebep Kodu"]),
            boyut=[
                ("Araç", ["Plaka", "Araç Tipi", "Kapasite", "Filo"]),
                ("Şoför", ["Şoför Adı", "Ehliyet Sınıfı", "Üs", "Prim Grubu"]),
                ("Güzergâh", ["Güzergâh Adı", "Çıkış İli", "Varış İli", "Bölge"]),
                ("Cari", ["Unvan", "Sektör", "Risk Sınıfı"]),
            ],
        ),
        "egitim": dict(
            olgu=("Kayıt", ["Tutar", "Puan", "Devamsız Saat", "Burs", "Dönem", "Şube"]),
            olgu2=("Sınav", ["Doğru", "Yanlış", "Boş"]),
            boyut=[("Öğrenci", ["Öğrenci Adı", "Sınıf", "Okul Türü", "İlçe"]), ("Ders", ["Ders Adı", "Alan", "Kredi", "Dil"]), ("Öğretmen", ["Öğretmen Adı", "Zümre", "Görev Yeri"])],
        ),
        "finance": dict(
            olgu=("Orders", ["Net Value", "Qty", "Discount", "Tax", "Source", "Doc Id"]),
            olgu2=("Targets", ["Target Value", "Stretch", "Rev"]),
            boyut=[
                ("Item", ["Item Name", "Group", "Line", "Finish", "Pack"]),
                ("Account", ["Account Name", "Tier", "Country", "City"]),
                ("Warehouse", ["Warehouse Name", "Zone", "Type"]),
                ("Rep", ["Rep Name", "Team", "Grade"]),
            ],
        ),
    }
)


def rol2(r, ref=False, izin=True):
    s = f"{'ref ' if ref else ''}role {tq(r['name'])}\n" + ("\tmodelPermission: read\n" if izin else "") + "\n"
    ts = dict()
    for t, e, _ in r["perms"]:
        ts.setdefault(t, [None, []])[0] = e
    for t, c in r["ols"]:
        ts.setdefault(t, [None, []])[1].append(c)
    for t, (e, cs) in ts.items():
        s += f"\ttablePermission {tq(t)}" + (f" ={ifade(e,False,3)}" if e else "") + "\n\n" + "".join(f"\t\tcolumnPermission {tq(c)}\n\t\t\tmetadataPermission: none\n\n" for c in cs)
    return s + ("" if r.get("annsiz") else "\tannotation PBI_Id = 0000\n\n")


U.rol_tmdl = rol2
_bim = U.bim


def bim2(M):
    b = _bim(M)
    for r, o in zip(M.roles, b["model"].get("roles", [])):
        ts = {}
        for t, e, _ in r["perms"]:
            ts.setdefault(t, {"name": t})["filterExpression"] = L(e)
        for t, c in r["ols"]:
            ts.setdefault(t, {"name": t}).setdefault("columnPermissions", []).append({"name": c, "metadataPermission": "none"})
        o["tablePermissions"] = list(ts.values())
    return b


U.bim = bim2


def rol_ekle(rnd, M, tur=None):
    bn, bk = rnd.choice(M.boy)
    x = rnd.choice(bk)
    y = rnd.choice(bk)
    qb = dax_t(rnd, bn)
    tur = tur or rnd.choice(["sabit", "eposta", "yetki", "lookup", "olcu", "ols", "ikisi", "ikitablo", "path"])
    r = dict(name=rnd.choice(["Bölge Müdürü", "Saha", "Yönetim Kurulu", "Dış Kullanıcı", "Region Lead"]) + f" {len(M.roles)+1}", perms=[], ols=[], annsiz=rnd.random() < 0.3)
    if tur == "sabit":
        r["perms"] = [(bn, f'{br(x)} = "Ege" || {qb}{br(y)} = "X"', [C(bn, x), C(bn, y)])]
    elif tur == "eposta":
        r["perms"] = [(bn, f"LOWER({qb}{br(x)}) = LOWER(USERPRINCIPALNAME())", [C(bn, x)])]
    elif tur in ("yetki", "lookup"):
        ad = "Yetki Listesi"
        if not any(t["name"] == ad for t in M.tables):
            G = tablo(ad)
            G["cols"] = [kol("E-posta"), kol("Kapsam"), kol("Açıklama"), kol("Geçerlilik", "dateTime")]
            G["hidden"] = True
            M.tables.append(G)
        r["perms"] = [
            (
                bn,
                (
                    f"\nVAR kapsam =\n    CALCULATETABLE(\n        VALUES('{ad}'[Kapsam]),\n        '{ad}'[E-posta] = USERPRINCIPALNAME()\n    )\nRETURN\n    {qb}{br(x)} IN kapsam"
                    if tur == "yetki"
                    else f"{br(x)} = LOOKUPVALUE('{ad}'[Kapsam], '{ad}'[E-posta], USERNAME())"
                ),
                [C(bn, x), C(ad, "Kapsam"), C(ad, "E-posta")],
            )
        ]
    elif tur == "olcu":
        m = rnd.choice(M.hep)
        r["perms"] = [(bn, f"{M.mref(m)} > 0 && {br(x)} <> BLANK()", [m, C(bn, x)])]
    elif tur == "ols":
        r["ols"] = [(bn, c) for c in dict.fromkeys([x, y])]
    elif tur == "ikisi":
        r["perms"] = [(bn, f'{br(x)} = "A"', [C(bn, x)])]
        r["ols"] = [(bn, y)]
    elif tur == "ikitablo":
        o = M.F["cols"][-1]["name"]
        r["perms"] = [(bn, f'{br(x)} <> ""', [C(bn, x)]), (M.of, f"{br(o)} <> 0", [C(M.of, o)])]
    elif tur == "path":
        r["perms"] = [(bn, f"PATHCONTAINS({qb}{br(x)}, CUSTOMDATA())", [C(bn, x)])]
    M.roles.append(r)
    M.ozellik.add("rol:" + tur)
    return r


def ext_ekle(rnd, M, R, liste):
    """liste: [(ad, ifade, model başvuruları, rapor ölçüsü başvuruları, kullanıldığı yer|None)]"""
    ev = M.ot["name"]
    mp = {a: (d, e) for a, _, d, e, _ in liste}

    def kap(a, g=None):
        g = g or set()
        if a in g:
            return []
        g.add(a)
        d, e = mp[a]
        return list(d) + [z for b in e for z in kap(b, g)]

    for a, ifa, d, e, yer in liste:
        R["ext"].append(dict(name=a, table=ev, expr=ifa))
        x = ("m", ev, a)
        if not yer:
            M.grikok = getattr(M, "grikok", []) + list(d)
            continue
        R["kok"] += [(z, "aynı adlı rapor ölçüsü") for z in kap(a)]
        V = dict(name=f'xe{len(R["ext"])}', type="card", f={"Values": [x]}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None)
        vs = R["pages"][0]["visuals"]
        if yer != "gorsel":
            b = next(iter(mp))
            V["f"]["Values"] = [M.hep[0]]
            R["kok"].append((M.hep[0], "görsel"))
            if yer == "renk":
                V["color"] = x
            elif yer == "baslik":
                V["title"] = x
            elif yer == "suzgec":
                V["filters"] = [suzgec(rnd, x, 1)]
        vs.append(V)


def aynilar(rnd, M, Rs):
    ad = rnd.choice(["Pay", "Seçili Değer", "Gösterge", "Hedef Oranı"])
    yer = lambda: rnd.choice(["gorsel", "gorsel", "renk", "baslik", "suzgec"])
    for j, R in enumerate(Rs):
        a, b = rnd.choice(M.hep), rnd.choice(M.hep)
        ara = rnd.random() < 0.3
        ayni = j > 0 and rnd.random() < 0.15
        if ayni:
            a = M._ilk
        M._ilk = a if j == 0 else M._ilk
        N = ad
        l = [(N, f"DIVIDE({br(a[2])}, 100)" if not ara else f"{br('Ara '+ad)} * 1", [a] if not ara else [], [] if not ara else ["Ara " + ad], yer())]
        if ara:
            l.append(("Ara " + ad, f"{br(b[2])} + 0", [b], [], "gorsel" if rnd.random() < 0.3 else None))
        ext_ekle(rnd, M, R, l)
        if ara and l[1][4] is None:
            M.grikok = [z for z in M.grikok if z != b]


def raporlar(rnd, M, i, nr, bic=None, oran=None):
    for r in range(nr):
        y = set(rnd.sample(YER, 4))
        if getattr(M, "param", None) and rnd.random() < 0.6:
            y.add("param")
        M.reports.append(rapor(rnd, M, f"{M.ad} R{r+1}" if r else M.ad, bic or ("eski" if (i + r) % 2 else "pbir"), y - {"rapor ölçüsü"}, oran=oran or rnd.choice([0.12, 0.2, 0.3])))


def gundelik2(i, tohum=700000):
    rnd = random.Random(TOHUM * 10**7 + tohum + i)
    M = kur(rnd, ["Klinik", "Filo", "Kurs", "Sales Hub"][i % 4] + f" {i}")
    kap = "pbit" if i % 7 == 6 else "pbip"
    for _ in range(rnd.choice([0, 1, 1, 2, 3])):
        rol_ekle(rnd, M)
    nr = 1 if kap == "pbit" else rnd.choice([1, 2, 2, 3, 4])
    raporlar(rnd, M, i, nr, "eski" if kap == "pbit" else None)
    if rnd.random() < 0.65:
        aynilar(rnd, M, M.reports)
    bic = "bim" if kap == "pbit" or i % 3 == 1 else "tmdl"
    f = paketle(rnd, M, bic, cit=i % 4 == 2, kap=kap)
    if bic == "tmdl" and i % 5 == 0:
        f = {p: (t.replace("\n", "\r\n") if p.endswith(".tmdl") else t) for p, t in f.items()}
    return kayit(f"G{i:03d}", "gundelik", f"{kap}/{bic}/{nr} rapor", [M], f, ozellik=sorted(M.ozellik)), M


TM = lambda p: p.endswith(".tmdl")
kirp = lambda t: t.rstrip("\r\n\t ")


def m_cesit(rnd, f):  # M gövdesi ve tablo sonu çeşitleri
    for p in list(f):
        if TM(p) and "/tables/" in p and " = m\n" in f[p]:
            n = os.path.basename(p)[:-5].replace('"', "")
            g = rnd.choice(
                [
                    'let\n    Source = Excel.Workbook(File.Contents("C:\\d\\%s.xlsx"), null, true),\n    #"Changed Type" = Table.TransformColumnTypes(Source, {{"a", Int64.Type}})\nin\n    #"Changed Type"'
                    % n,
                    'let Kaynak = Sql.Database("s", "d") in Kaynak',
                    'let\n    Kaynak = Sql.Database("s", "d"),\n    Veri = Kaynak{[Schema="dbo",Item="x"]}[Data]\nin\n    Veri',
                    None,
                ]
            )
            if g:
                f[p] = re.sub(r"(\tpartition [^\n]+ = m\n\t\tmode: import\n\t\tsource =\n)(?:\t\t\t\t[^\n]*\n)+", lambda m: m[1] + girinti(g, 4) + "\n", f[p], count=1)
            if rnd.random() < 0.5:
                f[p] = f[p].replace("\tannotation PBI_ResultType = Table\n\n", "")
    return f


ZOR2 = [
    "sonsuz",
    "sonsuz",
    "sonsuz-calc",
    "tek-dosya",
    "ayni-ad-3",
    "ayni-ad-zincir",
    "ols-cok",
    "dinamik-cok",
    "coklu-model",
    "gomulu-saglam",
    "rol-tabloda",
    "nesne-rol",
    "sonsuz-crlf",
    "tek-tablo-dosyasi",
    "rapor-ayri-ev",
]


def zor2(i):
    tur = ZOR2[i % len(ZOR2)]
    k = i // len(ZOR2)
    rnd = random.Random(TOHUM * 10**7 + 800000 + i)
    M = kur(rnd, f"Z {i}")
    Ms = [M]
    kw = dict(bicim="tmdl")
    sonra = None
    rap = True
    if tur in ("ols-cok", "dinamik-cok", "rol-tabloda", "nesne-rol"):
        for t in {"ols-cok": ["ols", "ikisi", "ols"], "dinamik-cok": ["yetki", "lookup", "olcu", "path"], "rol-tabloda": ["ikisi", "yetki"], "nesne-rol": ["ikitablo", "ols"]}[tur]:
            rol_ekle(rnd, M, t)
    elif rnd.random() < 0.6:
        rol_ekle(rnd, M)
    if tur in ("ols-cok", "dinamik-cok", "ayni-ad-3", "ayni-ad-zincir", "rapor-ayri-ev") and k % 2:
        kw["bicim"] = "bim"
    if tur == "rol-tabloda":
        kw["duzen"] = "rol-tabloda"
    if tur == "nesne-rol":
        kw["duzen"] = "nesne"
    if tur in ("sonsuz", "sonsuz-calc", "sonsuz-crlf", "tek-dosya", "tek-tablo-dosyasi"):
        kw["cit"] = k % 3 == 1
    if tur == "sonsuz-calc":
        G = tablo("Özet")
        bn, bk = M.boy[0]
        G["part"] = "calculated"
        G["cols"] = [dict(kol(bk[0]), src=f"{bn}[{bk[0]}]"), dict(kol("Değer"), src="[Değer]")]
        G["texpr"] = [
            'SUMMARIZECOLUMNS(%s%s, "Değer", COUNTROWS(%s))' % (dax_t(rnd, bn), br(bk[0]), dax_t(rnd, M.of)),
            '\nVAR t =\n    ADDCOLUMNS(VALUES(%s%s), "Değer", 1)\nRETURN\n    t' % (dax_t(rnd, bn), br(bk[0])),
        ][k % 2]
        G["tdeps"] = [C(bn, bk[0])]
        M.tables.append(G)
        M.gri |= {C("Özet", c["name"]) for c in G["cols"]} | {C(bn, bk[0])}
        M.grikok = [C(bn, bk[0])]
    if tur == "coklu-model":
        Ms.append(kur(random.Random(TOHUM * 10**7 + 810000 + i), f"Z {i} İkinci"))
        rol_ekle(rnd, Ms[1])
    nr = {"ayni-ad-3": 3, "ayni-ad-zincir": 2, "rapor-ayri-ev": 2}.get(tur, 1 + i % 2)
    if tur == "gomulu-saglam":
        raporlar(rnd, M, i, 2, "eski")
    else:
        raporlar(rnd, M, i + k, nr)
    if tur in ("ayni-ad-3", "ayni-ad-zincir") or (tur != "rapor-ayri-ev" and rnd.random() < 0.4):
        aynilar(rnd, M, M.reports)
    if tur == "ayni-ad-zincir":
        a, b = rnd.sample(M.hep, 2)
        [
            ext_ekle(rnd, M, R, [("Son", "[Orta] + 1", [], ["Orta"], "gorsel"), ("Orta", "[İlk Adım] * 2", [], ["İlk Adım"], None), ("İlk Adım", br(z[2]), [z], [], None)])
            for R, z in zip(M.reports, (a, b))
        ]
        M.grikok = [z for z in getattr(M, "grikok", []) if z not in (a, b)]
    if tur == "rapor-ayri-ev":  # büyük/küçük harfi farklı aynı ad; ikinci raporun ölçüsü yalnız süzgeçte
        a, b = rnd.sample(M.hep, 2)
        ext_ekle(rnd, M, M.reports[0], [("Ortak Gösterge", br(a[2]), [a], [], "gorsel")])
        ext_ekle(rnd, M, M.reports[1], [("ORTAK Gösterge", br(b[2]), [b], [], "suzgec")])
    if len(Ms) > 1:
        raporlar(rnd, Ms[1], i, 2)
        aynilar(rnd, Ms[1], Ms[1].reports)
    f = {}
    for m in Ms:
        f.update(paketle(rnd, m, **kw) if m is M else paketle(rnd, m, ["tmdl", "bim"][k % 2]))
    if tur.startswith("sonsuz") or tur in ("tek-dosya", "tek-tablo-dosyasi"):
        f = m_cesit(rnd, f)
    nt = tur
    if tur == "sonsuz-crlf":
        f = {p: (t.replace("\n", "\r\n") if TM(p) else t) for p, t in f.items()}
    if tur.startswith("sonsuz"):
        f = {p: (kirp(t) if TM(p) else t) for p, t in f.items()}
    if tur in ("tek-dosya", "tek-tablo-dosyasi"):
        T = sorted(p for p in f if TM(p) and "/cultures/" not in p and "/perspectives/" not in p)
        p = rnd.choice([p for p in T if ("/tables/" in p) == (tur == "tek-tablo-dosyasi")])
        f[p] = kirp(f[p])
        nt += ": " + (os.path.basename(p) if "/tables/" not in p and "/roles/" not in p else p.split("/")[-2])
    if tur == "gomulu-saglam":
        for p in list(f):
            if p.endswith("report.json") and "/definition/" not in p:
                j = json.loads(f[p])
                s = j["sections"][0]
                v = s["visualContainers"]
                v[0]["query"] = W({"Commands": []})
                v[0]["dataTransforms"] = W({"selects": []})
                if len(v) > 1:
                    v[1]["filters"] = ""
                    v[1]["query"] = None
                    v[1]["dataTransforms"] = "null"
                s["filters"] = s["filters"] if len(s["filters"]) > 2 else ""
                j["pods"] = [{"name": "P", "boundSection": s["name"], "config": "{}", "parameters": "[]"}]
                j["publicCustomVisuals"] = ["x"]
                f[p] = W(j, indent=1, ensure_ascii=False)
    return kayit(f"Z{i:03d}", "zor", nt, Ms, f, bicim=kw["bicim"])


REFR = ["ayri", "once", "ayni", "tabloda", "modelde", "ref-ols", "ref-iki", "yalniz-ref"]


def refrol(i):
    tur = REFR[i % len(REFR)]
    rnd = random.Random(TOHUM * 10**7 + 850000 + i)
    M = kur(rnd, f"R {i}")
    r = rol_ekle(rnd, M, ["ols", "ikisi"][i % 2] if tur == "ref-ols" else ["yetki", "sabit", "olcu"][i % 3])
    raporlar(rnd, M, i, 1 + i % 2, oran=0.12)
    f = paketle(rnd, M, "tmdl")
    d = M.ad + ".SemanticModel/definition/"
    rp = next(p for p in f if "/roles/" in p and f[p].startswith("role " + tq(r["name"]) + "\n"))
    bas = f"role {tq(r['name'])}\n\tmodelPermission: read\n\n"
    ek = rol2(r, ref=True, izin=False)
    if tur != "yalniz-ref":
        f[rp] = bas
    if tur in ("ayri", "ref-ols", "ref-iki"):
        f[d + "roles/zz ek.tmdl"] = ek
    elif tur == "once":
        f = {d + "roles/!ek.tmdl": ek, **f}
    elif tur == "ayni":
        f[rp] = bas + ek
    elif tur == "tabloda":
        p = f"{d}tables/{dosya(M.of)}.tmdl"
        f[p] += ek
    elif tur == "modelde":
        f[d + "model.tmdl"] += ek
    elif tur == "yalniz-ref":
        f[rp] = ek
    return kayit(f"R{i:03d}", "ref-role", tur, [M], f)


BOZ2 = [
    "gomulu-gorsel-filters",
    "gomulu-gorsel-config",
    "gomulu-sayfa-filters",
    "gomulu-rapor-filters",
    "gomulu-rapor-config",
    "gomulu-query",
    "iki-rapor-kesik",
    "iki-rapor-bos",
    "iki-rapor-layout",
    "bag-bozuk",
    "sonsuz-kesik-tablo",
    "sonsuz-kesik-rol",
    "sonsuz-kesik-iliski",
    "sonsuz-kesik-ifade",
    "kesik-tablo",
    "rol-basliksiz",
    "rol-kesik",
    "catisma-rol",
    "kesik-pbir-ext",
    "bos-rol",
]


def bozuk2(i):
    tur = BOZ2[i % len(BOZ2)]
    k = i // len(BOZ2)
    rnd = random.Random(TOHUM * 10**7 + 900000 + i)
    M = kur(rnd, f"B {i}")
    rol_ekle(rnd, M, ["yetki", "sabit", "ikisi", "olcu"][k % 4])
    eski = tur.startswith("gomulu") or tur in ("iki-rapor-kesik", "iki-rapor-bos")
    nr = 2 if "iki-rapor" in tur or tur in ("bag-bozuk", "kesik-pbir-ext") else 1 + k % 2
    for r in range(nr):
        M.reports.append(rapor(rnd, M, f"{M.ad} R{r+1}" if r else M.ad, "eski" if eski else "pbir", {"görsel süzgeci", "sayfa süzgeci", "rapor süzgeci", "yer imi", "koşullu biçim"}, oran=0.2))
    if tur == "kesik-pbir-ext" or k % 2:
        aynilar(rnd, M, M.reports)
    if tur == "sonsuz-kesik-ifade" and not M.expressions:
        M.expressions = [("Sunucu", '"s" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]')]
    f = m_cesit(rnd, paketle(rnd, M, "tmdl"))
    d = M.ad + ".SemanticModel/definition/"
    not_ = ""
    rp = next(p for p in f if "/roles/" in p)
    r1 = [R["ad"] for R in M.reports]
    lj = lambda a: f"{a}.Report/report.json"
    if tur.startswith("sonsuz"):
        f = {p: (kirp(t) if TM(p) else t) for p, t in f.items()}

    def orta(t, a=0.25, b=0.95):
        while 1:
            q = rnd.randrange(int(len(t) * a), max(int(len(t) * b), int(len(t) * a) + 1))
            if q and t[q - 1] != "\n" and t[q] != "\n" and t[t.rfind("\n", 0, q) + 1 : q].strip():
                return t[:q]

    if tur.startswith("gomulu"):
        p = lj(r1[-1])
        j = json.loads(f[p])
        kes = lambda s: s[: max(2, len(s) * 2 // 3)]
        S = j["sections"]
        vs = [v for s in S for v in s["visualContainers"]]
        if tur.endswith("gorsel-filters"):
            c = [v for v in vs if len(v["filters"]) > 4]
            v = c[0] if c else vs[0]
            if not c:
                v["filters"] = W([eski_suzgec(suzgec(rnd, rnd.choice(M.hep), 1))], ensure_ascii=False)
            v["filters"] = kes(v["filters"])
        elif tur.endswith("gorsel-config"):
            v = rnd.choice(vs)
            v["config"] = kes(v["config"])
        elif tur.endswith("sayfa-filters"):
            s = next((s for s in S if len(s["filters"]) > 4), S[0])
            s["filters"] = kes(s["filters"] if len(s["filters"]) > 4 else W([eski_suzgec(suzgec(rnd, rnd.choice(M.hep), 1))]))
        elif tur.endswith("rapor-filters"):
            j["filters"] = kes(j["filters"])
        elif tur.endswith("rapor-config"):
            j["config"] = kes(j["config"])
        else:
            vs[0]["query"] = W({"Commands": [{"SemanticQueryDataShapeCommand": {"Query": {"Version": 2}}}]})[:-4]
        f[p] = W(j, ensure_ascii=False)
    elif tur == "iki-rapor-kesik":
        p = lj(r1[1])
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "iki-rapor-bos":
        f[lj(r1[1])] = ""
    elif tur == "iki-rapor-layout":
        a = f"{r1[1]}.Report/"
        q = eski_json(M.reports[1])
        f = {p: t for p, t in f.items() if not p.startswith(a + "definition/")}
        f[a + "report.json"] = W(q, ensure_ascii=False)[:-200]
    elif tur == "bag-bozuk":
        p = f"{r1[1]}.Report/definition.pbir"
        f[p] = f[p][:40]
    elif tur in ("sonsuz-kesik-tablo", "kesik-tablo"):
        p = f"{d}tables/{dosya(M.ot['name'] if k%2 else M.of)}.tmdl"
        f[p] = orta(f[p])
        not_ = f[p][-60:]
    elif tur in ("sonsuz-kesik-rol", "rol-kesik"):
        f[rp] = orta(f[rp], 0.45, 0.9)
        not_ = f[rp][-60:]
    elif tur == "sonsuz-kesik-iliski":
        p = d + "relationships.tmdl"
        f[p] = orta(f[p])
        not_ = f[p][-60:]
    elif tur == "sonsuz-kesik-ifade":
        p = d + "expressions.tmdl"
        f[p] = orta(f[p])
        not_ = f[p][-60:]
    elif tur == "rol-basliksiz":
        f[rp] = f[rp].split("\n", 1)[1]
    elif tur == "catisma-rol":
        ls = f[rp].split("\n")
        j = next(j for j, l in enumerate(ls) if "tablePermission" in l)
        ls[j:j] = ["<<<<<<< HEAD", "=======", ">>>>>>> x"]
        f[rp] = "\n".join(ls)
    elif tur == "kesik-pbir-ext":
        p = [p for p in f if p.endswith("reportExtensions.json")][-1]
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "bos-rol":
        f[rp] = ""
    return kayit(f"B{i:03d}", "bozuk", tur, [M], f, not_=not_)
