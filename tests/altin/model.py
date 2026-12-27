"""Altın soruların model ve rapor kurucusu (birinci alan sözlüğü): TMDL, model.bim, PBIR ve eski rapor biçimi yazar.
Her öğe eklenirken neyi kullandığı da yazılır (deps, kok); doğru liste bu kayıttan hesap.py'de çıkar. Uygulamanın kodu okunmaz, çalıştırılmaz.
"""

import copy
import json
import random
import re

W = json.dumps
TOHUM = 0  # taze soru setinde uret.py değiştirir
# ------------------------------------------------------------------ alan sözlüğü
ALAN = {
    "satis": dict(
        olgu=("Satış", ["Tutar", "Adet", "İskonto Tutarı", "Birim Maliyet", "KDV", "Fatura No", "Kanal"]),
        olgu2=("Hedef", ["Hedef Tutar", "Hedef Adet", "Revizyon"]),
        boyut=[
            ("Ürün", ["Ürün Adı", "Kategori", "Alt Kategori", "Marka", "Renk", "Beden", "Barkod"]),
            ("Müşteri", ["Müşteri Adı", "Segment", "Şehir", "Bölge", "Vergi No"]),
            ("Mağaza", ["Mağaza Adı", "İl", "İlçe", "Metrekare", "Açılış Yılı"]),
            ("Personel", ["Ad Soyad", "Unvan", "Ekip", "Sicil No"]),
        ],
    ),
    "depo": dict(
        olgu=("Toplama Hareketleri", ["Miktar", "Süre (sn)", "Koli Sayısı", "Hatalı Adet", "Fiş No", "Vardiya"]),
        olgu2=("Sayım", ["Sayılan", "Sistem Stoğu", "Fark"]),
        boyut=[
            ("Lokasyon", ["Koridor", "Raf", "Göz", "Kat", "Bölge Tipi"]),
            ("Operatör", ["Operatör Adı", "Ekip Lideri", "Vardiya Grubu", "İşe Giriş Yılı"]),
            ("Ürün Kartı", ["SKU", "Koli İçi", "Hacim (dm³)", "Ağırlık", "ABC Sınıfı"]),
            ("Depo", ["Depo Adı", "Şehir", "Tip"]),
        ],
    ),
    "ik": dict(
        olgu=("Bordro", ["Brüt Ücret", "Net Ücret", "Fazla Mesai", "SGK Payı", "Dönem Kodu"]),
        olgu2=("Devamsızlık", ["Gün", "Saat", "Neden Kodu"]),
        boyut=[
            ("Çalışan", ["Çalışan Adı", "Cinsiyet", "Doğum Yılı", "Eğitim", "Kıdem Grubu"]),
            ("Departman", ["Departman Adı", "Müdürlük", "Maliyet Merkezi"]),
            ("Pozisyon", ["Pozisyon Adı", "Kademe", "Yaka"]),
        ],
    ),
    "uretim": dict(
        olgu=("Üretim", ["Üretilen", "Fire", "Duruş Dakika", "Planlanan", "İş Emri No"]),
        olgu2=("Bakım", ["Bakım Süresi", "Parça Maliyeti", "Arıza Kodu"]),
        boyut=[("Makine", ["Makine Adı", "Hat", "Model Yılı", "Üretici"]), ("Mamul", ["Mamul Adı", "Grup", "Ölçü Birimi", "Reçete Sürümü"]), ("Vardiya", ["Vardiya Adı", "Başlangıç Saati", "Amir"])],
    ),
    "finance": dict(
        olgu=("Fact Sales", ["Sales Amount", "Order Qty", "Unit Cost", "Freight", "Channel", "Invoice"]),
        olgu2=("Budget", ["Budget Amount", "Forecast", "Version"]),
        boyut=[
            ("Product", ["Product Name", "Category", "Subcategory", "Color", "List Price"]),
            ("Customer", ["Customer Name", "Country", "City", "Education"]),
            ("Store", ["Store Name", "Region", "Manager", "Square Feet"]),
        ],
    ),
}


def dax_t(rnd, t):
    if re.fullmatch(r"[A-Za-z_]\w*", t, re.A) and rnd.random() < 0.5:
        return t
    return "'" + t.replace("'", "''") + "'"


br = lambda s: "[" + s.replace("]", "]]") + "]"


def tq(s):  # TMDL adı
    return "'" + s.replace("'", "''") + "'" if re.search(r"[^\w#%-]", s) else s


class Model:
    def __init__(s, ad):
        s.ad = ad
        s.tables = []
        s.rels = []
        s.roles = []
        s.functions = []
        s.expressions = []
        s.reports = []
        s.zorla = set()
        s.gri = set()
        s.persp = []
        s.ozellik = set()

    def t(s, n):
        return next(t for t in s.tables if t["name"] == n)


def tablo(n, **k):
    return dict(name=n, cols=[], meas=[], hier=[], part="m", texpr="", tdeps=[], hidden=False, cg=None, detail=None, cover=None, param=False, desc="", **k)


def kol(n, dt="string", **k):
    return dict(name=n, dt=dt, expr=None, deps=[], sort=None, hidden=False, key=False, **k)


def olc(n, e, deps, **k):
    return dict(name=n, expr=e, deps=deps, fmt=k.pop("fmt", None), folder=k.pop("folder", None), more=k, hidden=False)


C = lambda t, c: ("c", t, c)


def Mz(M, n):
    for t in M.tables:
        for m in t["meas"]:
            if m["name"] == n:
                return ("m", t["name"], n)
    raise KeyError(n)


def kur(rnd, ad, zor=False, buyuk=False):
    M = Model(ad)
    A = ALAN[rnd.choice(list(ALAN))]
    en = A is ALAN["finance"]
    of, okol = A["olgu"]
    F = tablo(of)
    boy = rnd.sample(A["boyut"], rnd.randint(2, len(A["boyut"])))
    # tarih
    TN = "Date" if en else rnd.choice(["Tarih", "Takvim"])
    D = tablo(TN)
    n = dict(d="Date", y="Year", q="Quarter", mn="Month No", m="Month", w="Week", g="Weekday") if en else dict(d="Tarih", y="Yıl", q="Çeyrek", mn="Ay No", m="Ay Adı", w="Hafta", g="Gün Adı")
    hesapT = rnd.random() < 0.4
    D["cols"] = [
        kol(
            n["d"],
            "dateTime",
        )
    ]
    ref = dax_t(rnd, TN) + br(n["d"])
    for k, (e, dt) in dict(
        y=(f"YEAR({ref})", "int64"),
        q=(f'"Ç" & QUARTER({ref})', "string"),
        mn=(f"MONTH({ref})", "int64"),
        m=(f'FORMAT({ref}, "MMMM")', "string"),
        w=(f"WEEKNUM({ref}, 2)", "int64"),
        g=(f'FORMAT({ref}, "dddd")', "string"),
    ).items():
        c = kol(n[k], dt)
        if hesapT or rnd.random() < 0.3:
            c["expr"] = e
            c["deps"] = [C(TN, n["d"])]
        D["cols"].append(c)
    D["cols"][4]["sort"] = n["mn"]
    D["cols"][3]["hidden"] = True
    if rnd.random() < 0.6:
        D["hier"].append(dict(name="Takvim Hiyerarşisi" if not en else "Calendar", levels=[n["y"], n["q"], n["m"]]))
    if rnd.random() < 0.35:
        D["cols"][0]["key"] = True
    if hesapT:
        D["part"] = "calculated"
        D["cols"][0]["src"] = "[Date]"
        D["texpr"] = f"CALENDAR(MIN({dax_t(rnd,of)}[{n['d'] if not en else 'Order Date'}]), MAX({dax_t(rnd,of)}[{n['d'] if not en else 'Order Date'}]))"
        D["tdeps"] = [C(of, n["d"] if not en else "Order Date")]
    fd = n["d"] if not en else "Order Date"
    F["cols"] = [kol(fd, "dateTime")]
    for bn, bk in boy:
        B = tablo(bn)
        key = bn + (" ID" if en else " No")
        B["cols"] = [kol(key, "int64")] + [kol(x) for x in bk]
        F["cols"].append(
            kol(
                key,
                "int64",
            )
        )
        F["cols"][-1]["hidden"] = rnd.random() < 0.5
        M.tables.append(B)
        M.rels.append(dict(f=(of, key), t=(bn, key), active=True, both=rnd.random() < 0.08))
        if rnd.random() < 0.4:
            B["hier"].append(dict(name=bn + " Kırılımı", levels=[bk[1], bk[0]]))
        if rnd.random() < 0.35:
            c = kol(bn + (" Etiketi" if not en else " Label"))
            a, b = rnd.sample(bk, 2)
            c["expr"] = f'{dax_t(rnd,bn)}{br(a)} & " - " & {dax_t(rnd,bn)}{br(b)}'
            c["deps"] = [C(bn, a), C(bn, b)]
            B["cols"].append(c)
        if rnd.random() < 0.35:
            c = kol(bk[1] + (" Sırası" if not en else " Order"), "int64")
            B["cols"].append(c)
            next(x for x in B["cols"] if x["name"] == bk[1])["sort"] = c["name"]
    F["cols"] += [kol(x, "double") for x in okol]
    M.rels.append(dict(f=(of, fd), t=(TN, n["d"]), active=True, both=False))
    M.tables[:0] = [F, D]
    olgular = [(F, okol)]
    if rnd.random() < 0.5:
        o2, k2 = A["olgu2"]
        G = tablo(o2)
        key = M.rels[0]["f"][1]
        b0 = M.rels[0]["t"][0]
        G["cols"] = [kol(fd, "dateTime"), kol(key, "int64")] + [kol(x, "double") for x in k2]
        M.tables.append(G)
        olgular.append((G, k2))
        M.rels += [dict(f=(o2, fd), t=(TN, n["d"]), active=True, both=False), dict(f=(o2, key), t=(b0, key), active=True, both=False)]
    if rnd.random() < 0.4:  # ikinci tarih, pasif ilişki
        y = "Teslim Tarihi" if not en else "Ship Date"
        F["cols"].append(kol(y, "dateTime"))
        M.rels.append(dict(f=(of, y), t=(TN, n["d"]), active=False, both=False))
        M.pasif = (of, y)
    # ölçü tablosu
    ot = F
    if rnd.random() < 0.5:
        ot = tablo("Ölçüler" if not en else "_Measures")
        ot["cols"] = [kol("Sütun" if not en else "Column1")]
        ot["cols"][0]["hidden"] = True
        M.tables.append(ot)
    adlar = set(c["name"].lower() for t in M.tables for c in t["cols"])
    hep = []

    def ekle(nm, e, deps, tb=None, **k):
        if nm.lower() in adlar:
            nm = nm + " Ö"
        if nm.lower() in adlar:
            return None
        adlar.add(nm.lower())
        tb = tb or ot
        m = olc(nm, e, deps, **k)
        tb["meas"].append(m)
        x = ("m", tb["name"], nm)
        hep.append(x)
        return x

    def mref(x):
        return br(x[2]) if rnd.random() < 0.85 else dax_t(rnd, x[1]) + br(x[2])

    M.mref = mref
    M.ekle = ekle
    M.hep = hep
    M.F = F
    M.D = D
    M.n = n
    M.TN = TN
    M.of = of
    M.fd = fd
    M.boy = boy
    M.ot = ot
    M.en = en
    T_ = "Toplam " if not en else "Total "
    for t, ks in olgular:
        tt = dax_t(rnd, t["name"])
        for k in ks[:4]:
            if rnd.random() < 0.9:
                ekle(T_ + k, f"SUM({tt}{br(k)})", [C(t["name"], k)], fmt="#,0.00", folder=rnd.choice([None, "Temel", "Temel\\Toplamlar"]))
        ekle(t["name"] + (" Satır Sayısı" if not en else " Rows"), f"COUNTROWS({tt})", [("t", t["name"])], fmt="#,0")
    sayi = rnd.randint(10, 40) if not buyuk else 60
    for i in range(sayi):
        k = rnd.randrange(9)
        a = rnd.choice(hep)
        b = rnd.choice(hep)
        bn, bk = rnd.choice(boy)
        bc = rnd.choice(bk)
        yk = okol[rnd.randrange(len(okol) - 1)]
        td = dax_t(rnd, TN) + br(n["d"])
        if k == 0:
            ekle(f"{a[2]} GY" if not en else f"{a[2]} LY", f"CALCULATE({mref(a)}, SAMEPERIODLASTYEAR({td}))", [a, C(TN, n["d"])])
        elif k == 1:
            ekle(
                f"{a[2]} YoY %", f"\nVAR Simdi = {mref(a)}\nVAR Once = CALCULATE({mref(a)}, DATEADD({td}, -1, YEAR))\nRETURN\n    DIVIDE(Simdi - Once, Once)", [a, C(TN, n["d"])], fmt="0.0%;-0.0%;0.0%"
            )
        elif k == 2:
            ekle(f"{a[2]} / {b[2]}"[:60], f"DIVIDE({mref(a)}, {mref(b)})", [a, b], fmt="0.0%")
        elif k == 3:
            ekle(f"{bc} Sayısı" if not en else f"{bc} Count", f"DISTINCTCOUNT({dax_t(rnd,bn)}{br(bc)})", [C(bn, bc)], fmt="0")
        elif k == 4:
            ekle(f"{a[2]} {bc} Payı", f"DIVIDE({mref(a)}, CALCULATE({mref(a)}, ALL({dax_t(rnd,bn)}{br(bc)})))", [a, C(bn, bc)])
        elif k == 5:
            ekle(f"Ort {yk} x{i}", f"\nAVERAGEX(\n    VALUES({dax_t(rnd,bn)}{br(bc)}),\n    {mref(a)} -- satır bazında\n)", [C(bn, bc), a])
        elif k == 6:
            ekle(f"Seçili Ölçü {i}", f"SWITCH(TRUE(), {mref(a)} > 0, {mref(a)}, {mref(b)} > 100, {mref(b)}, BLANK())", [a, b])
        elif k == 7:
            ekle(f"{yk} Süzülmüş {i}", f'CALCULATE(SUM({dax_t(rnd,of)}{br(yk)}), {dax_t(rnd,bn)}{br(bc)} IN {{"A", "B"}})', [C(of, yk), C(bn, bc)])
        else:
            ekle(f"Renk {a[2]}", f'IF({mref(a)} >= {mref(b)}, "#1B7F3B", "#B3261E")', [a, b])
    # hesaplama grubu
    if rnd.random() < 0.3:
        g = tablo("Zaman Hesabı" if not en else "Time Calc")
        a = rnd.choice(hep)
        td = dax_t(rnd, TN) + br(n["d"])
        g["cg"] = [
            dict(name="Cari", expr="SELECTEDMEASURE()", deps=[]),
            dict(name="YBK", expr=f"CALCULATE(SELECTEDMEASURE(), DATESYTD({td}))", deps=[C(TN, n["d"])]),
            dict(name="Endeks", expr=f"DIVIDE(SELECTEDMEASURE(), {mref(a)})", deps=[a], fmt='"0.0%"'),
        ]
        g["cols"] = [kol("Hesap"), kol("Sıra No", "int64")]
        g["cols"][0]["src"] = "Name"
        g["cols"][1]["src"] = "Ordinal"
        g["cols"][0]["sort"] = "Sıra No"
        g["part"] = "cg"
        M.tables.append(g)
        M.ozellik.add("hesap grubu")
    if rnd.random() < 0.35:
        g = tablo("Eksen Seçimi" if not en else "Axis")
        pn = g["name"]
        al = []
        for bn, bk in rnd.sample(boy, 2):
            al.append((bk[1], C(bn, bk[1])))
        for x in rnd.sample(hep, min(3, len(hep))):
            al.append((x[2], x))
        sat = [f'    ("{ad_}", NAMEOF({dax_t(rnd,x[1])}{br(x[2])}), {i})' for i, (ad_, x) in enumerate(al)]
        g["part"] = "calculated"
        g["param"] = True
        g["texpr"] = "{\n" + ",\n".join(sat) + "\n}"
        g["tdeps"] = [x for _, x in al]
        c1, c2, c3 = kol(pn), kol(pn + " Alanları"), kol(pn + " Sırası", "int64")
        c1["src"], c2["src"], c3["src"] = "[Value1]", "[Value2]", "[Value3]"
        c1["sort"] = c2["sort"] = c3["name"]
        c2["hidden"] = c3["hidden"] = True
        c1["groupby"] = c2["name"]
        c2["pm"] = True
        g["cols"] = [c1, c2, c3]
        M.tables.append(g)
        M.param = pn
        M.ozellik.add("alan parametresi")
    if rnd.random() < 0.4:
        bn, bk = rnd.choice(boy)
        x = rnd.choice(bk)
        M.roles.append(
            dict(
                name=rnd.choice(["Bölge Müdürü", "Mağaza", "Region Manager"]),
                perms=[(bn, f"{dax_t(rnd,bn)}{br(x)} = USERPRINCIPALNAME()" if rnd.random() < 0.6 else f'{br(x)} IN {{"Ege", "Marmara"}}', [C(bn, x)])],
                ols=[],
            )
        )
        M.ozellik.add("RLS")
    if rnd.random() < 0.25:
        M.expressions.append(("Sunucu", '"sql.sirket.local" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]'))
    if rnd.random() < 0.15:
        a = rnd.choice(hep)
        M.functions.append(dict(name="YuzdeFark", expr=f"(yeni : numeric, eski : numeric) =>\n    DIVIDE(yeni - eski, eski)", deps=[]))
    if rnd.random() < 0.2:
        t = rnd.choice(M.tables)
        M.persp.append(dict(name="Yönetim", tables=[(t["name"], [m["name"] for m in t["meas"][:3]], [c["name"] for c in t["cols"][:2]])]))
    for t in M.tables:  # kaynakta adı farklı sütunlar: modelde yeniden adlandırılmış
        if t["part"] == "m" and not t["cg"]:
            for c in t["cols"][1::4]:
                if not c["expr"] and not c.get("src"):
                    c["src"] = "SRC_" + re.sub(r"\W", "_", c["name"].upper())
    return M


# ------------------------------------------------------------------ rapor
def alan(x, src=None):
    if x[0] == "h":
        return {"HierarchyLevel": {"Expression": {"Hierarchy": {"Expression": {"SourceRef": ({"Source": src} if src else {"Entity": x[1]})}, "Hierarchy": x[2]}}, "Level": x[3]}}
    k = {"m": "Measure", "c": "Column", "a": "Column"}[x[0]]
    f = {k: {"Expression": {"SourceRef": ({"Source": src} if src else {"Entity": x[1]})}, "Property": x[2]}}
    return {"Aggregation": {"Expression": f, "Function": 0}} if x[0] == "a" else f


lit = lambda v: {"expr": {"Literal": {"Value": v}}}


def suzgec(rnd, x, i):
    al = x[1][0].lower()
    return {
        "name": f"Filter{i:06x}{rnd.randrange(16**6):06x}",
        "field": alan(x),
        "type": "Categorical" if x[0] == "c" else "Advanced",
        "filter": {
            "Version": 2,
            "From": [{"Name": al, "Entity": x[1], "Type": 0}],
            "Where": [
                {
                    "Condition": (
                        {"In": {"Expressions": [alan(x, al)], "Values": [[{"Literal": {"Value": "'A'"}}]]}}
                        if x[0] == "c"
                        else {"Comparison": {"ComparisonKind": 1, "Left": alan(x, al), "Right": {"Literal": {"Value": "0L"}}}}
                    )
                }
            ],
        },
        "howCreated": "User",
    }


def eski_suzgec(f):
    g = dict(f)
    g["expression"] = g.pop("field")
    g["howCreated"] = 1
    return g


def rapor(rnd, M, ad, bicim, yerler, oran=0.35, sayfa=None):
    """yerler: kullanılacak yer türleri kümesi. Dönen: rapor sözlüğü; R['kok']: [(öğe, yer)]"""
    R = dict(ad=ad, bicim=bicim, pages=[], rf=[], bm=[], ext=[], kok=[])
    hep = M.hep
    n = M.n

    def kull(x, yer):
        if x[0] == "h":
            t = M.t(x[1])
            h = next(h for h in t["hier"] if h["name"] == x[2])
            [R["kok"].append((C(x[1], l), yer + (" (düzey)" if l != x[3] else ""))) for l in h["levels"]]
        else:
            R["kok"].append((("c" if x[0] == "a" else x[0],) + tuple(x[1:]), yer))
        return x

    sec = rnd.sample(hep, max(1, int(len(hep) * oran)))
    cols = [C(TB["name"], c["name"]) for TB in M.tables if TB is not M.F and not TB["cg"] and not TB["param"] and TB is not M.ot for c in TB["cols"][1:]]
    ck = rnd.sample(cols, max(2, int(len(cols) * 0.3)))
    hier = [("h", t["name"], h["name"], h["levels"][0]) for t in M.tables for h in t["hier"]]
    adet = sayfa or rnd.randint(2, 5)
    gizli = set()
    for p in range(adet):
        P = dict(name=f"{rnd.randrange(16**10):010x}{p}", display=["Özet", "Detay", "Karşılaştırma", "Trend", "Operasyon"][p % 5], state="normal", filters=[], visuals=[], type=None)
        R["pages"].append(P)
        for v in range(rnd.randint(2, 6)):
            V = dict(
                name=f"v{p}{v}{rnd.randrange(16**8):08x}",
                type=rnd.choice(["card", "clusteredColumnChart", "tableEx", "lineChart", "pivotTable", "slicer"]),
                f={},
                filters=[],
                sort=None,
                color=None,
                title=None,
                tip=None,
                mobile=None,
            )
            if V["type"] == "slicer":
                V["f"]["Values"] = [kull(rnd.choice(ck), "dilimleyici")]
            else:
                V["f"]["Y" if "Chart" in V["type"] else "Values"] = [kull(rnd.choice(sec), "görsel") for _ in range(1 if V["type"] == "card" else rnd.randint(1, 3))]
                if V["type"] != "card":
                    x = rnd.choice(hier) if hier and rnd.random() < 0.25 else rnd.choice(ck)
                    V["f"]["Category" if "Chart" in V["type"] else "Rows"] = [kull(x, "hiyerarşi" if x[0] == "h" else "eksen")]
            if rnd.random() < 0.08:
                num = [c for c in M.F["cols"] if c["dt"] == "double"]
                x = ("a", M.of, rnd.choice(num)["name"])
                V["f"].setdefault("Values", []).append(kull(x, "örtük toplam"))
            if "görsel süzgeci" in yerler and rnd.random() < 0.2:
                V["filters"].append(suzgec(rnd, kull(rnd.choice(hep + cols), "görsel süzgeci"), v))
            if "koşullu biçim" in yerler and rnd.random() < 0.15:
                V["color"] = kull(rnd.choice(hep), "koşullu biçim")
            if "dinamik başlık" in yerler and rnd.random() < 0.15:
                V["title"] = kull(rnd.choice(hep), "dinamik başlık")
            if "sıralama" in yerler and rnd.random() < 0.1:
                V["sort"] = kull(rnd.choice(hep), "görsel sıralaması")
            if "mobil" in yerler and bicim == "pbir" and rnd.random() < 0.1:
                V["mobile"] = kull(rnd.choice(hep), "mobil düzen")
            P["visuals"].append(V)
        if "sayfa süzgeci" in yerler and rnd.random() < 0.4:
            P["filters"].append(suzgec(rnd, kull(rnd.choice(cols + hep[:3]), "sayfa süzgeci"), p))
    if "araç ipucu" in yerler:
        P = dict(
            name="ipucu" + f"{rnd.randrange(16**6):06x}",
            display="İpucu",
            state="tooltip",
            filters=[],
            visuals=[dict(name="ip1", type="card", f={"Values": [kull(rnd.choice(hep), "araç ipucu sayfası")]}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None)],
            type="Tooltip",
        )
        R["pages"].append(P)
        v = next((v for v in R["pages"][0]["visuals"] if v["type"] != "slicer"), None)
        if v:
            v["tip"] = P["name"]
    if "gizli sayfa" in yerler:
        R["pages"].append(
            dict(
                name="gizli" + f"{rnd.randrange(16**6):06x}",
                display="Taslak",
                state="hidden",
                filters=[],
                visuals=[dict(name="gz1", type="card", f={"Values": [kull(rnd.choice(hep), "gizli sayfa")]}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None)],
                type=None,
            )
        )
    if "detaya git" in yerler:
        x = kull(rnd.choice(cols), "detaya git alanı")
        R["pages"].append(
            dict(
                name="dg" + f"{rnd.randrange(16**6):06x}",
                display="Kart",
                state="drill",
                drill=x,
                filters=[],
                visuals=[dict(name="dg1", type="card", f={"Values": [kull(rnd.choice(sec), "görsel")]}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None)],
                type="Drillthrough",
            )
        )
    if "rapor süzgeci" in yerler:
        R["rf"].append(suzgec(rnd, kull(rnd.choice(cols), "rapor süzgeci"), 99))
    if "yer imi" in yerler:
        R["bm"].append(dict(name="Bookmark" + f"{rnd.randrange(16**8):08x}", display="Yalnız A", x=kull(rnd.choice(cols + hep), "yer imi")))
    if "rapor ölçüsü" in yerler:
        a = rnd.choice(hep)
        R["ext"].append(dict(name="Rapor Oranı", table=M.ot["name"], expr=f"DIVIDE({br(a[2])}, 2)"))
        R["kok"].append((a, "rapor ölçüsü"))
        R["pages"][0]["visuals"].append(dict(name="rx", type="card", f={"Values": [("m", M.ot["name"], "Rapor Oranı")]}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None))
    if getattr(M, "param", None) and "param" in yerler:
        p = M.param
        R["pages"][0]["visuals"].append(
            dict(name="pr1", type="clusteredColumnChart", f={"Category": [C(p, p)], "Y": [kull(rnd.choice(sec), "görsel")]}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None)
        )
        R["kok"] += [(C(p, p), "alan parametresi")]
    if "gorselhesap" in yerler:
        a = kull(rnd.choice(sec), "görsel")
        R["pages"][0]["visuals"].append(dict(name="gh1", type="tableEx", f={"Values": [a]}, vc=f"RUNNINGSUM({br(a[2])})", filters=[], sort=None, color=None, title=None, tip=None, mobile=None))
    return R


def objs(V):
    o, vc = {}, {}
    if V["color"]:
        o["dataPoint" if "Chart" in V["type"] else "values"] = [
            {"properties": {"fill" if "Chart" in V["type"] else "fontColor": {"solid": {"color": {"expr": alan(V["color"])}}}}, "selector": {"data": [{"dataViewWildcard": {"matchingOption": 1}}]}}
        ]
    vc["title"] = [{"properties": {"show": lit("true"), "text": ({"expr": alan(V["title"])} if V["title"] else lit(f"'{V['type']} başlığı'"))}}]
    if V["tip"]:
        vc["visualTooltip"] = [{"properties": {"show": lit("true"), "type": lit("'ReportPage'"), "section": lit(f"'{V['tip']}'")}}]
    for ad, x in (V.get("ek") or {}).items():  # envanter.py: seyrek yerler
        (vc if ad.startswith("vc:") else o)[ad.replace("vc:", "")] = x
    return o, vc


qref = lambda x: (x[1] + "." + (x[2] + "." + x[3] if x[0] == "h" else x[2])) if x[0] != "a" else f"Sum({x[1]}.{x[2]})"


def yaz_pbir(R, kok, modelyol):
    f = {}
    d = kok + "definition/"
    f[kok + "definition.pbir"] = W(
        {"$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definitionProperties/2.0.0/schema.json", "version": "4.0", "datasetReference": {"byPath": {"path": modelyol}}},
        indent=2,
        ensure_ascii=False,
    )
    f[kok + ".platform"] = W({"metadata": {"type": "Report", "displayName": R["ad"]}, "config": {"version": "2.0", "logicalId": "0"}})
    f[d + "version.json"] = W({"version": "2.0.0"})
    f[d + "report.json"] = W(
        {
            "themeCollection": {"baseTheme": {"name": "CY24SU10"}},
            **({"filterConfig": {"filters": R["rf"]}} if R["rf"] else {}),
            "objects": {"section": [{"properties": {"verticalAlignment": lit("'Top'")}}]},
            "settings": {"useStylableVisualContainerHeader": True},
        },
        indent=2,
        ensure_ascii=False,
    )
    f[d + "pages/pages.json"] = W({"pageOrder": [p["name"] for p in R["pages"]], "activePageName": R["pages"][0]["name"]}, indent=2)
    for P in R["pages"]:
        pd = f"{d}pages/{P['name']}/"
        j = {"name": P["name"], "displayName": P["display"], "displayOption": "FitToPage", "height": 720, "width": 1280}
        if P["filters"]:
            j["filterConfig"] = {"filters": P["filters"]}
        if P["state"] in ("hidden", "tooltip", "drill"):
            j["visibility"] = "HiddenInViewMode"
        if P["type"] == "Tooltip":
            j["type"] = "Tooltip"
            j["pageBinding"] = {"name": "Pod", "type": "Tooltip", "parameters": []}
        if P["state"] == "drill":
            j["pageBinding"] = {"name": "Pod", "type": "Drillthrough", "parameters": [{"name": "Param_1", "boundFilter": "F1", "fieldExpr": alan(P["drill"])}]}
            j["type"] = "Drillthrough"
        f[pd + "page.json"] = W(j, indent=2, ensure_ascii=False)
        for i, V in enumerate(P["visuals"]):
            o, vc = objs(V)
            qs = {r: {"projections": [{"field": alan(x), "queryRef": qref(x), "nativeQueryRef": x[2]} for x in xs]} for r, xs in V["f"].items()}
            if V.get("vc"):
                qs["Values"]["projections"].append({"field": {"NativeVisualCalculation": {"Language": "dax", "Expression": V["vc"], "Name": "Hesap"}}, "queryRef": "select", "nativeQueryRef": "Hesap"})
            q = {"queryState": qs}
            if V["sort"]:
                q["sortDefinition"] = {"sort": [{"field": alan(V["sort"]), "direction": "Descending"}], "isDefaultSort": False}
            j = {
                "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.1.0/schema.json",
                "name": V["name"],
                "position": {"x": 10 * i, "y": 0, "z": i, "height": 200, "width": 300, "tabOrder": i},
                "visual": {"visualType": V["type"], "query": q, "objects": o, "visualContainerObjects": vc, "drillFilterOtherVisuals": True},
            }
            if V["filters"]:
                j["filterConfig"] = {"filters": V["filters"]}
            f[f"{pd}visuals/{V['name']}/visual.json"] = W(j, indent=2, ensure_ascii=False)
            if V["mobile"]:
                f[f"{pd}visuals/{V['name']}/mobile.json"] = W(
                    {
                        "position": {"x": 0, "y": 0, "z": 0, "height": 100, "width": 100},
                        "visualContainerObjects": {"title": [{"properties": {"fontColor": {"solid": {"color": {"expr": alan(V["mobile"])}}}}}]},
                    },
                    ensure_ascii=False,
                )
    if R["bm"]:
        f[d + "bookmarks/bookmarks.json"] = W({"items": [{"name": b["name"]} for b in R["bm"]]})
        for b in R["bm"]:
            f[f"{d}bookmarks/{b['name']}.bookmark.json"] = W(
                {
                    "displayName": b["display"],
                    "name": b["name"],
                    "explorationState": {
                        "version": "1.3",
                        "activeSection": R["pages"][0]["name"],
                        "sections": {R["pages"][0]["name"]: {"filters": {"byExpr": [{"name": "F1", "type": "Categorical", "expression": alan(b["x"]), "howCreated": 1}]}, "visualContainers": {}}},
                    },
                },
                indent=2,
                ensure_ascii=False,
            )
    if R["ext"]:
        f[d + "reportExtensions.json"] = W(
            {"name": "extension", "entities": [{"name": e["table"], "measures": [{"name": e["name"], "dataType": "Double", "expression": e["expr"]}]} for e in R["ext"]]}, ensure_ascii=False
        )
    return f


def eski_json(R, projyalniz=False):
    sec = []
    for i, P in enumerate(R["pages"]):
        cfg = {}
        if P["state"] in ("hidden", "tooltip", "drill"):
            cfg["visibility"] = 1
        if P["type"] == "Tooltip":
            cfg["type"] = 1
            cfg["pageBinding"] = {"name": "Pod", "type": "Tooltip", "parameters": []}
        if P["state"] == "drill":
            cfg["pageBinding"] = {"name": "Pod", "type": "Drillthrough", "parameters": [{"name": "P1", "boundFilter": "F", "fieldExpr": alan(P["drill"])}]}
        vcs = []
        for k, V in enumerate(P["visuals"]):
            o, vc = objs(V)
            fr = {}

            def al(e):
                if e not in fr:
                    fr[e] = f"{e[0].lower()}{len(fr)}"
                return fr[e]

            hepsi = [x for xs in V["f"].values() for x in xs]
            sel = [{**alan(x, al(x[1])), "Name": qref(x), "NativeReferenceName": x[2]} for x in hepsi]
            if V.get("vc"):
                sel.append({"NativeVisualCalculation": {"Language": "dax", "Expression": V["vc"], "Name": "Hesap"}, "Name": "select"})
            pq = {"Version": 2, "Select": sel}
            if V["sort"]:
                pq["OrderBy"] = [{"Direction": 2, "Expression": alan(V["sort"], al(V["sort"][1]))}]
            pq["From"] = [{"Name": a, "Entity": e, "Type": 0} for e, a in fr.items()]
            sv = {
                "visualType": V["type"],
                "projections": {r: [{"queryRef": qref(x)} for x in xs] for r, xs in V["f"].items()},
                "prototypeQuery": pq,
                "drillFilterOtherVisuals": True,
                "objects": o,
                "vcObjects": vc,
            }
            if projyalniz and not V["sort"] and not any(x[0] == "h" for x in hepsi):
                del sv["prototypeQuery"]
            vcs.append(
                {
                    "config": W({"name": V["name"], "layouts": [{"id": 0, "position": {"x": 10 * k, "y": 0, "z": k, "width": 300, "height": 200}}], "singleVisual": sv}, ensure_ascii=False),
                    "filters": W([eski_suzgec(x) for x in V["filters"]], ensure_ascii=False),
                    "height": 200.0,
                    "width": 300.0,
                    "x": 10.0 * k,
                    "y": 0.0,
                    "z": float(k),
                }
            )
        s = {
            "config": W(cfg, ensure_ascii=False),
            "displayName": P["display"],
            "displayOption": 1,
            "filters": W([eski_suzgec(x) for x in P["filters"]], ensure_ascii=False),
            "height": 720.0,
            "name": P["name"],
            "ordinal": i,
            "visualContainers": vcs,
            "width": 1280.0,
        }
        sec.append(s)
    cfg = {"version": "5.59", "themeCollection": {"baseTheme": {"name": "CY24SU10"}}, "activeSectionIndex": 0}
    if R["bm"]:
        cfg["bookmarks"] = [
            {
                "displayName": b["display"],
                "name": b["name"],
                "explorationState": {"version": "1.3", "sections": {R["pages"][0]["name"]: {"filters": {"byExpr": [{"name": "F1", "type": "Categorical", "expression": alan(b["x"])}]}}}},
            }
            for b in R["bm"]
        ]
    if R["ext"]:
        cfg["modelExtensions"] = [{"name": "extension", "entities": [{"name": e["table"], "measures": [{"name": e["name"], "dataType": 3, "expression": e["expr"]}]} for e in R["ext"]]}]
    return {"config": W(cfg, ensure_ascii=False), "filters": W([eski_suzgec(x) for x in R["rf"]], ensure_ascii=False), "layoutOptimization": 0, "resourcePackages": [], "sections": sec}


def yaz_rapor(R, kok, modelyol, **k):
    if R["bicim"] == "pbir":
        return yaz_pbir(R, kok, modelyol)
    return {
        kok + "definition.pbir": W({"version": "1.0", "datasetReference": {"byPath": {"path": modelyol}}}, indent=2, ensure_ascii=False),
        kok + "report.json": W(eski_json(R, **k), indent=2, ensure_ascii=False),
    }


# ------------------------------------------------------------------ TMDL
def girinti(s, n):
    return "\n".join(("\t" * n + l if l.strip() else "\t" * n) for l in s.split("\n"))


def ifade(s, cit, n, tek=True):
    """'= ' sonrası: tek satır, alt satırda çok satırlı ya da çitli. n: gövde girintisi"""
    s = s.strip("\n")
    if "\n" not in s and not cit:
        return " " + s
    if cit:
        return " ```\n" + girinti(s, n) + "\n" + "\t" * n + "```"
    return "\n" + girinti(s, n)


def olcu_tmdl(m, cit):
    s = ""
    if m.get("desc"):
        s += "\t/// " + m["desc"] + "\n"
    s += f"\tmeasure {tq(m['name'])} ={ifade(m['expr'],cit and chr(10) in m['expr'],3)}\n"
    if m["fmt"]:
        s += f"\t\tformatString: {m['fmt']}\n"
    if m["hidden"]:
        s += "\t\tisHidden\n"
    if m["folder"]:
        s += f"\t\tdisplayFolder: {m['folder']}\n"
    s += f"\t\tlineageTag: {abs(hash(m['name']))%10**12 if False else 'm-'+re.sub(r'[^a-z0-9]','',m['name'].lower())}\n"
    mo = m["more"]
    if mo.get("fsd"):
        s += f"\n\t\tformatStringDefinition ={ifade(mo['fsd'][0],False,4)}\n"
    if mo.get("drd"):
        s += f"\n\t\tdetailRowsDefinition ={ifade(mo['drd'][0],False,4)}\n"
    if mo.get("kpi"):
        s += f"\n\t\tkpi\n\t\t\tstatusGraphic: Three Circles Colored\n\n\t\t\ttargetExpression = {mo['kpi'][0]}\n\n\t\t\tstatusExpression ={ifade(mo['kpi'][1],False,5)}\n" + (f"\n\t\t\ttrendExpression ={ifade(mo['kpi'][3],False,5)}\n" if len(mo["kpi"]) > 3 else "")
    if m.get("ann"):
        s += f'\n\t\tannotation PBI_FormatHint = {{"isGeneralNumber":true}}\n'
    return s + "\n"


def kolon_tmdl(t, c):
    s = f"\tcolumn {tq(c['name'])}" + (f" ={ifade(c['expr'],False,3)}" if c["expr"] else "") + "\n"
    if t["part"] != "calculated" or c["expr"]:
        s += f"\t\tdataType: {c['dt']}\n"
    if c["hidden"]:
        s += "\t\tisHidden\n"
    if c["key"]:
        s += "\t\tisKey\n"
    s += f"\t\tlineageTag: c-{re.sub(r'[^a-z0-9]','',c['name'].lower())}\n\t\tsummarizeBy: none\n"
    if not c["expr"]:
        s += f"\t\tsourceColumn: {c.get('src') or c['name']}\n"
    if c["sort"]:
        s += f"\t\tsortByColumn: {tq(c['sort'])}\n"
    if c.get("groupby"):
        s += f"\n\t\trelatedColumnDetails\n\t\t\tgroupByColumn: {tq(c['groupby'])}\n"
    if c.get("var"):
        s += f"\n\t\tvariation Variation\n\t\t\tisDefault\n\t\t\trelationship: {c['var'][1]}\n\t\t\tdefaultHierarchy: {c['var'][0]}.'Date Hierarchy'\n"
    if c.get("pm"):
        s += '\n\t\textendedProperty ParameterMetadata =\n\t\t\t\t{\n\t\t\t\t  "version": 3,\n\t\t\t\t  "kind": 2\n\t\t\t\t}\n'
    if c.get("alt"):
        s += f"\n\t\talternateOf\n\t\t\tsummarization: sum\n\t\t\tbaseColumn: {tq(c['alt'][1])}.{tq(c['alt'][2])}\n"
    s += "\n\t\tannotation SummarizationSetBy = Automatic\n\n"
    return s


def bolum_tmdl(t):
    n = t["name"]
    s = ""
    if t["part"] == "calculated":
        s += f"\tpartition {tq(n)} = calculated\n\t\tmode: import\n\t\tsource ={ifade(t['texpr'],False,4)}\n\n"
    elif t["part"] == "cg":
        s += f"\tpartition {tq(n)} = calculationGroup\n\t\tmode: import\n\n" if False else ""
    else:
        s += (
            f"\tpartition {tq(n)} = m\n\t\tmode: import\n\t\tsource =\n"
            + girinti(t.get("m") or f'let\n    Kaynak = Sql.Database("sql.sirket.local", "DWH"),\n    Tablo = Kaynak{{[Schema="dbo",Item="{re.sub(chr(39),"",n)}"]}}[Data]\nin\n    Tablo', 4)
            + "\n\n"
        )
        if t["cover"]:
            s += (
                f"\tpartition 'Soğuk Veri' = m\n\t\tmode: directQuery\n\t\tdataCoverageDefinition = {t['cover'][0]}\n\t\tsource =\n"
                + girinti('let\n    Kaynak = Sql.Database("sql.sirket.local", "DWH_ARSIV")\nin\n    Kaynak', 4)
                + "\n\n"
            )
    return s


def tablo_tmdl(M, t, cit):
    s = ""
    if t["desc"]:
        s += f"/// {t['desc']}\n"
    s += (
        f"table {tq(t['name'])}\n"
        + ("\tisHidden\n" if t["hidden"] else "")
        + f"\tlineageTag: t-{re.sub(r'[^a-z0-9]','',t['name'].lower())}\n"
        + (f"\tdefaultDetailRowsDefinition ={ifade(t['detail'][0],False,3)}\n" if t["detail"] else "")
        + "\n"
    )
    if t["cg"]:
        s += "\tcalculationGroup\n\t\tprecedence: 10\n\n"
        for ci in t["cg"]:
            s += f"\t\tcalculationItem {tq(ci['name'])} ={ifade(ci['expr'],False,4)}\n" + (f"\n\t\t\tformatStringDefinition = {ci['fmt']}\n" if ci.get("fmt") else "") + "\n"
        if t.get("nosel"):
            s += f"\t\tnoSelectionExpression = {t['nosel'][0]}\n\n"
    s += "".join(olcu_tmdl(m, cit) for m in t["meas"]) + "".join(kolon_tmdl(t, c) for c in t["cols"])
    for h in t["hier"]:
        s += f"\thierarchy {tq(h['name'])}\n\t\tlineageTag: h-1\n\n" + "".join(f"\t\tlevel {tq(h.get('ad', {}).get(l, l))}\n\t\t\tlineageTag: l-1\n\t\t\tcolumn: {tq(l)}\n\n" for l in h["levels"])
    if t.get("cal"):
        s += f"\tcalendar {tq(t['cal'][0])}\n\t\tlineageTag: k-1\n\n\t\tcalendarColumnGroup = year\n\t\t\tprimaryColumn: {tq(t['cal'][1])}\n\n"
    s += bolum_tmdl(t)
    s += "\tannotation PBI_ResultType = Table\n\n"
    return s


def iliski_tmdl(M, i, r):
    return (
        f"relationship {r.get('ad') or 'r%04d-aaaa'%i}\n"
        + ("\tisActive: false\n" if not r["active"] else "")
        + ("\tcrossFilteringBehavior: bothDirections\n" if r["both"] else "")
        + f"\tfromColumn: {tq(r['f'][0])}.{tq(r['f'][1])}\n\ttoColumn: {tq(r['t'][0])}.{tq(r['t'][1])}\n\n"
    )


def rol_tmdl(r):
    s = f"role {tq(r['name'])}\n\tmodelPermission: read\n\n"
    for t, e, _ in r["perms"]:
        s += f"\ttablePermission {tq(t)} = {e}\n\n"
    for t, c in r["ols"]:
        s += f"\ttablePermission {tq(t)}\n\n\t\tcolumnPermission {tq(c)}\n\t\t\tmetadataPermission: none\n\n"
    return s + "\tannotation PBI_Id = 0000\n\n"


dosya = lambda n: re.sub(r'[\\/:*?"<>|]', "_", n)


def yaz_tmdl(M, kok, duzen="olagan", cit=False):
    d = kok + "definition/"
    f = {
        kok + "definition.pbism": W({"version": "4.2", "settings": {}}),
        kok + ".platform": W({"metadata": {"type": "SemanticModel", "displayName": M.ad}}),
        kok + "diagramLayout.json": W({"version": "1.1.0", "diagrams": []}),
    }
    f[d + "database.tmdl"] = "database\n\tcompatibilityLevel: 1604\n\n"
    mt = (
        "model Model\n\tculture: tr-TR\n\tdefaultPowerBIDataSourceVersion: powerBI_V3\n\tsourceQueryCulture: tr-TR\n\tdataAccessOptions\n\t\tlegacyRedirects\n\t\treturnErrorValuesAsNull\n\nannotation PBI_QueryOrder = "
        + W([t["name"] for t in M.tables], ensure_ascii=False)
        + "\n\nannotation __PBI_TimeIntelligenceEnabled = 0\n\n"
    )
    rel = "".join(iliski_tmdl(M, i, r) for i, r in enumerate(M.rels))
    if duzen == "iliski-modelde":
        mt += rel
    elif duzen == "nesne":
        for i, r in enumerate(M.rels):
            f[f"{d}relationships/r{i}.tmdl"] = iliski_tmdl(M, i, r)
    elif rel:
        f[d + "relationships.tmdl"] = rel
    mt += (
        "".join(f"ref table {tq(t['name'])}\n" for t in M.tables)
        + "\n"
        + "".join(f"ref role {tq(r['name'])}\n" for r in M.roles)
        + ("\n" if M.roles else "")
        + "".join(f"ref perspective {p['name']}\n" for p in M.persp)
        + "ref cultureInfo tr-TR\n\n"
    )
    f[d + "model.tmdl"] = mt
    f[d + "cultures/tr-TR.tmdl"] = 'cultureInfo tr-TR\n\n\tlinguisticMetadata =\n\t\t\t{\n\t\t\t  "Version": "1.0.0",\n\t\t\t  "Language": "tr-TR"\n\t\t\t}\n\t\tcontentType: json\n\n'
    if M.expressions:
        f[d + "expressions.tmdl"] = "".join(f"expression {n} = {e}\n\tlineageTag: e-1\n\n\tannotation PBI_ResultType = Text\n\n" for n, e in M.expressions)
    if M.functions:
        f[d + "functions.tmdl"] = "".join(f"function {tq(x['name'])} ={ifade(x['expr'],cit,2)}\n\tlineageTag: f-1\n\n" for x in M.functions)
    for r in M.roles:
        if duzen == "rol-tabloda":
            continue
        f[f"{d}roles/{dosya(r['name'])}.tmdl"] = rol_tmdl(r)
    for p in M.persp:
        f[f"{d}perspectives/{p['name']}.tmdl"] = f"perspective {p['name']}\n\n" + "".join(
            f"\tperspectiveTable {tq(t)}\n\n" + "".join(f"\t\tperspectiveMeasure {tq(m)}\n\n" for m in ms) + "".join(f"\t\tperspectiveColumn {tq(c)}\n\n" for c in cs) for t, ms, cs in p["tables"]
        )
    for i, t in enumerate(M.tables):
        yol = f"{d}tables/{dosya(t['name'])}"
        if duzen == "nesne" and not t["cg"] and not t["param"] and t["part"] != "calculated":
            bas = f"ref table {tq(t['name'])}\n\n"
            u = copy.copy(t)
            u["meas"] = []
            u["cols"] = []
            u["hier"] = t["hier"]
            s = tablo_tmdl(M, u, cit)
            f[yol + ".tmdl"] = s.replace(bolum_tmdl(t), "")
            for m in t["meas"]:
                f[f"{yol}/measures/{dosya(m['name'])}.tmdl"] = bas + olcu_tmdl(m, cit)
            for c in t["cols"]:
                f[f"{yol}/columns/{dosya(c['name'])}.tmdl"] = bas + kolon_tmdl(t, c)
            f[f"{yol}/partitions/{dosya(t['name'])}.tmdl"] = bas + bolum_tmdl(t)
        else:
            f[yol + ".tmdl"] = tablo_tmdl(M, t, cit) + ("".join(rol_tmdl(r) for r in M.roles) if duzen == "rol-tabloda" and i == 1 else "")
    return f


# ------------------------------------------------------------------ BIM
def L(s):
    s = s.strip("\n")
    return s if "\n" not in s else [""] + s.split("\n")


def bim(M):
    ts = []
    for t in M.tables:
        o = {"name": t["name"]}
        if t["cg"]:
            o["calculationGroup"] = {
                "precedence": 10,
                "calculationItems": [{"name": c["name"], "expression": L(c["expr"]), **({"formatStringDefinition": {"expression": c["fmt"]}} if c.get("fmt") else {})} for c in t["cg"]],
                **({"noSelectionExpression": {"expression": t["nosel"][0]}} if t.get("nosel") else {}),
            }
        if t["desc"]:
            o["description"] = t["desc"]
        if t["detail"]:
            o["defaultDetailRowsDefinition"] = {"expression": L(t["detail"][0])}
        cs = []
        for c in t["cols"]:
            k = {"name": c["name"], "dataType": c["dt"], "summarizeBy": "none"}
            if c["expr"]:
                k.update(type="calculated", expression=L(c["expr"]))
            elif t["part"] == "calculated":
                k.update(type="calculatedTableColumn", sourceColumn=c.get("src") or c["name"])
            else:
                k["sourceColumn"] = c.get("src") or c["name"]
            if c["hidden"]:
                k["isHidden"] = True
            if c["key"]:
                k["isKey"] = True
            if c["sort"]:
                k["sortByColumn"] = c["sort"]
            if c.get("groupby"):
                k["relatedColumnDetails"] = {"groupByColumns": [{"groupingColumn": c["groupby"]}]}
            if c.get("pm"):
                k["extendedProperties"] = [{"type": "json", "name": "ParameterMetadata", "value": {"version": 3, "kind": 2}}]
            if c.get("var"):
                k["variations"] = [{"name": "Variation", "relationship": c["var"][1], "defaultHierarchy": {"table": c["var"][0], "hierarchy": "Date Hierarchy"}, "isDefault": True}]
            if c.get("alt"):
                k["alternateOf"] = {"summarization": "sum", "baseColumn": {"table": c["alt"][1], "column": c["alt"][2]}}
            k["annotations"] = [{"name": "SummarizationSetBy", "value": "Automatic"}]
            cs.append(k)
        o["columns"] = cs
        if t["part"] == "calculated":
            o["partitions"] = [{"name": t["name"], "mode": "import", "source": {"type": "calculated", "expression": L(t["texpr"])}}]
        elif t["part"] == "cg":
            o["partitions"] = [{"name": t["name"], "mode": "import", "source": {"type": "calculationGroup"}}]
        else:
            o["partitions"] = [{"name": t["name"], "mode": "import", "source": {"type": "m", "expression": t["m"].split("\n") if t.get("m") else ["let", '    Kaynak = Sql.Database("sql.sirket.local", "DWH")', "in", "    Kaynak"]}}]
            if t["cover"]:
                o["partitions"].append({"name": "Soğuk Veri", "mode": "directQuery", "dataCoverageDefinition": {"expression": t["cover"][0]}, "source": {"type": "m", "expression": "let a = 1 in a"}})
        if t["meas"]:
            o["measures"] = []
            for m in t["meas"]:
                k = {"name": m["name"], "expression": L(m["expr"])}
                if m["fmt"]:
                    k["formatString"] = m["fmt"]
                if m["folder"]:
                    k["displayFolder"] = m["folder"]
                mo = m["more"]
                if mo.get("fsd"):
                    k["formatStringDefinition"] = {"expression": L(mo["fsd"][0])}
                if mo.get("drd"):
                    k["detailRowsDefinition"] = {"expression": L(mo["drd"][0])}
                if mo.get("kpi"):
                    k["kpi"] = {"targetExpression": mo["kpi"][0], "statusGraphic": "Three Circles Colored", "statusExpression": L(mo["kpi"][1]), **({"trendExpression": L(mo["kpi"][3])} if len(mo["kpi"]) > 3 else {})}
                o["measures"].append(k)
        if t["hier"]:
            o["hierarchies"] = [{"name": h["name"], "levels": [{"ordinal": i, "name": h.get("ad", {}).get(l, l), "column": l} for i, l in enumerate(h["levels"])]} for h in t["hier"]]
        if t.get("cal"):
            o["calendars"] = [{"name": t["cal"][0], "calendarColumnGroups": [{"timeUnit": "year", "primaryColumn": t["cal"][1]}]}]
        o["annotations"] = [{"name": "PBI_ResultType", "value": "Table"}]
        ts.append(o)
    m = {
        "culture": "tr-TR",
        "defaultPowerBIDataSourceVersion": "powerBI_V3",
        "tables": ts,
        "relationships": [
            {
                "name": r.get("ad") or f"r{i}",
                "fromTable": r["f"][0],
                "fromColumn": r["f"][1],
                "toTable": r["t"][0],
                "toColumn": r["t"][1],
                **({"isActive": False} if not r["active"] else {}),
                **({"crossFilteringBehavior": "bothDirections"} if r["both"] else {}),
            }
            for i, r in enumerate(M.rels)
        ],
    }
    if M.roles:
        m["roles"] = [
            {
                "name": r["name"],
                "modelPermission": "read",
                "tablePermissions": [{"name": t, "filterExpression": e} for t, e, _ in r["perms"]]
                + [{"name": t, "columnPermissions": [{"name": c, "metadataPermission": "none"}]} for t, c in r["ols"]],
            }
            for r in M.roles
        ]
    if M.expressions:
        m["expressions"] = [{"name": n, "kind": "m", "expression": e} for n, e in M.expressions]
    if M.functions:
        m["functions"] = [{"name": x["name"], "expression": L(x["expr"])} for x in M.functions]
    if M.persp:
        m["perspectives"] = [{"name": p["name"], "tables": [{"name": t, "measures": [{"name": x} for x in ms], "columns": [{"name": x} for x in cs]} for t, ms, cs in p["tables"]]} for p in M.persp]
    m["cultures"] = [{"name": "tr-TR", "linguisticMetadata": {"content": {"Version": "1.0.0", "Language": "tr-TR"}, "contentType": "json"}}]
    m["annotations"] = [{"name": "PBI_QueryOrder", "value": "[]"}]
    return {"compatibilityLevel": 1604, "model": m}


def yaz_bim(M, kok):
    return {kok + "definition.pbism": W({"version": "1.0", "settings": {}}), kok + "model.bim": W(bim(M), indent=2, ensure_ascii=False)}


YER = ["görsel süzgeci", "koşullu biçim", "dinamik başlık", "sıralama", "mobil", "sayfa süzgeci", "araç ipucu", "gizli sayfa", "detaya git", "rapor süzgeci", "yer imi", "rapor ölçüsü", "param"]


def utf16(s):
    return {"u16": s}


def paketle(rnd, M, bicim, duzen="olagan", cit=False, kap="pbip", proj=False):
    """bicim: tmdl|bim. kap: pbip (klasör) | pbit"""
    if kap == "pbit":
        R = M.reports[0]
        return {
            "DataModelSchema": utf16(W(bim(M), ensure_ascii=False)),
            "Report/Layout": utf16(W(eski_json(R, proj), ensure_ascii=False)),
            "Version": utf16("1.31"),
            "Settings": utf16('{"Version":4}'),
            "Metadata": utf16('{"Version":5}'),
            "DiagramLayout": utf16('{"version":"1.1.0","diagrams":[]}'),
            "[Content_Types].xml": '<?xml version="1.0"?><Types/>',
        }
    f = {}
    k = M.ad + ".SemanticModel/"
    f.update(yaz_tmdl(M, k, duzen, cit) if bicim == "tmdl" else yaz_bim(M, k))
    for R in M.reports:
        f.update(yaz_rapor(R, R["ad"] + ".Report/", f"../{M.ad}.SemanticModel", **({"projyalniz": proj} if R["bicim"] != "pbir" else {})))
        f[R["ad"] + ".pbip"] = W({"version": "1.0", "artifacts": [{"report": {"path": R["ad"] + ".Report"}}], "settings": {"enableAutoRecovery": True}})
    return f


def kayit(id_, kume, tur, Ms, files, **k):
    return dict(id=id_, kume=kume, tur=tur, files=files, kurulus=Ms, **k)


def gundelik(i):
    rnd = random.Random(TOHUM * 10**7 + 1000 + i)
    M = kur(rnd, ["Satış Analizi", "Depo Paneli", "Yönetim Raporu", "Operasyon"][i % 4] + f" {i}")
    kap = "pbit" if i % 6 == 5 else "pbip"
    bic = "bim" if kap == "pbit" or i % 3 == 1 else "tmdl"
    nr = 1 if kap == "pbit" else rnd.choice([1, 1, 1, 2, 3])
    # yer türleri döngüyle: her tür en az onlarca modelde
    for r in range(nr):
        y = {YER[(i + r * 5) % len(YER)], YER[(i * 3 + 1 + r) % len(YER)], YER[(i * 7 + 4) % len(YER)]} | ({"görsel süzgeci", "koşullu biçim", "sayfa süzgeci"} if rnd.random() < 0.4 else set())
        if getattr(M, "param", None) and rnd.random() < 0.7:
            y.add("param")
        M.reports.append(rapor(rnd, M, f"{M.ad} R{r+1}" if r else M.ad, "eski" if kap == "pbit" or (i + r) % 2 else "pbir", y, oran=rnd.choice([0.15, 0.25, 0.35])))
        M.ozellik |= y
    if rnd.random() < 0.3:
        M.F["desc"] = "Günlük hareketler (kaynak: ERP), saat 06:00'da yenilenir"
    f = paketle(rnd, M, bic, cit=i % 5 == 2, kap=kap)
    if bic == "tmdl" and i % 4 == 0 and kap == "pbip":
        f[M.ad + ".SemanticModel/TMDLScripts/Betik 1.tmdl"] = "createOrReplace\n\n\tref table Satış\n\n\t\tmeasure X = 1\n"
    if bic == "tmdl" and i % 7 == 0:
        f = {p: (t.replace("\n", "\r\n") if p.endswith(".tmdl") else t) for p, t in f.items()}
    return kayit(f"g{i:03d}", "gundelik", f"{kap}/{bic}/{'+'.join(R['bicim'] for R in M.reports)}", [M], f, ozellik=sorted(M.ozellik)), M


ZOR = [
    "te-nesne",
    "te-json",
    "userel",
    "treatas",
    "detay",
    "kapsam",
    "coklu",
    "adlar",
    "iliski-modelde",
    "rol-tabloda",
    "ols",
    "kpi-fsd",
    "islev",
    "bosluk4",
    "sonsatir",
    "proj",
    "yorum",
    "otomatik-tarih",
    "gorselhesap",
    "toplama",
    "cr",
    "nosel",
    "cit-gir",
    "ref-takvim",
]
EK = ["direct-lake", "artimli", "aciklama-ek", "rol-uye"]


def zor(i):
    tur = ZOR[i % len(ZOR)] if i < 120 else EK[i % 4]
    rnd = random.Random(TOHUM * 10**7 + 5000 + i)
    M = kur(rnd, f"Zor {i}")
    Ms = [M]
    mref = M.mref
    n = M.n
    kw = dict(bicim="tmdl" if (i // len(ZOR)) % 3 != 2 else "bim")
    sonra = None
    ek = []
    y = set(rnd.sample(YER, 3))
    of, TN = M.of, M.TN
    a = rnd.choice(M.hep)
    bn, bk = rnd.choice(M.boy)
    qf = dax_t(rnd, of)
    qb = dax_t(rnd, bn)

    def kokle(x):
        ek.append(x)

    if tur == "te-nesne":
        kw.update(bicim="tmdl", duzen="nesne")
    elif tur == "userel":
        M.F["cols"] += [kol("Sevk Tarihi", "dateTime"), kol("Boş Tarih", "dateTime")]
        M.rels.append(dict(f=(of, "Sevk Tarihi"), t=(TN, n["d"]), active=False, both=False))
        kokle(M.ekle("Sevk Tarihine Göre", f"CALCULATE({mref(a)}, USERELATIONSHIP({qf}[Sevk Tarihi], {dax_t(rnd,TN)}{br(n['d'])}))", [a, C(of, "Sevk Tarihi"), C(TN, n["d"])]))
    elif tur == "treatas":
        G = tablo("Bütçe Girişi")
        G["cols"] = [kol("Kategori Kodu"), kol("Bütçe Değeri", "double"), kol("Not")]
        M.tables.append(G)
        kokle(
            M.ekle(
                "Bütçe (TREATAS)",
                f"\nCALCULATE(\n    SUM('Bütçe Girişi'[Bütçe Değeri]),\n    TREATAS(VALUES({qb}{br(bk[1])}), 'Bütçe Girişi'[Kategori Kodu])\n)",
                [C("Bütçe Girişi", "Bütçe Değeri"), C(bn, bk[1]), C("Bütçe Girişi", "Kategori Kodu")],
            )
        )
    elif tur == "detay":
        M.F["cols"] += [kol("Belge Satırı"), kol("Belge Boş")]
        x = M.ekle("Detay Tutarı", f"SUM({qf}{br(M.F['cols'][-3]['name'])})", [C(of, M.F["cols"][-3]["name"])])
        M.F["cols"][-3]
        if (i // 24) % 2 == 0:
            M.F["detail"] = (f'\nSELECTCOLUMNS(\n    {qf},\n    "Belge", {qf}[Belge Satırı],\n    "Tutar", [Detay Tutarı]\n)', [C(of, "Belge Satırı"), x])
            M.zorla |= {C(of, c["name"]) for c in M.F["cols"]}
        else:
            kokle(M.ekle("Ayrıntılı", f"COUNTROWS({qf})", [], drd=(f'SELECTCOLUMNS({qf}, "Belge", {qf}[Belge Satırı], "Tutar", [Detay Tutarı])', [C(of, "Belge Satırı"), x])))
    elif tur == "kapsam":
        M.F["cols"].append(kol("Arşiv Yılı", "int64"))
        M.F["cover"] = (f"{qf}[Arşiv Yılı] < 2024", [C(of, "Arşiv Yılı")])
    elif tur == "coklu":
        for k in range(1 + (i // 24) % 2):
            Ms.append(kur(random.Random(TOHUM * 10**7 + 9000 + i * 3 + k), f"Zor {i} Model{k+2}"))
    elif tur == "adlar":
        for nm in [
            "VAR Toplam",
            "Satış // Net",
            "Ciro (KDV'li)",
            "Kâr = Gelir - Gider",
            "Oran [%]",
            '"Alıntı" Tutar',
            "RETURN",
            "Tarih: Son",
            "<<< Yeni >>>",
            "İşlem ``",
            "Ağırlık /* kg */",
            "ığüşöç İĞÜŞÖÇ",
        ][(i // 24) * 3 % 12 :][:5]:
            if "``" in nm:
                continue
            x = M.ekle(nm, f"{mref(a)} * 2", [a])
            if rnd.random() < 0.6 and x:
                kokle(M.ekle("Kullanan " + nm, f"{br(nm)} + {dax_t(rnd,x[1])}{br(nm)}", [x]))
        B = M.t(bn)
        B["cols"] += [kol("Kod: Yeni"), kol("Müşteri'nin Adı"), kol("A.B"), kol("Boş = Alan")]
        kokle(C(bn, "Kod: Yeni"))
        kokle(M.ekle("Ad Sayısı", f"DISTINCTCOUNT({qb}[Müşteri'nin Adı]) + DISTINCTCOUNT({qb}[A.B])", [C(bn, "Müşteri'nin Adı"), C(bn, "A.B")]))
    elif tur == "iliski-modelde":
        kw.update(bicim="tmdl", duzen="iliski-modelde")
    elif tur == "rol-tabloda":
        kw.update(bicim="tmdl", duzen="rol-tabloda")
        if not M.roles:
            M.roles.append(dict(name="Bölge", perms=[(bn, f'{br(bk[2])} = "Ege"', [C(bn, bk[2])])], ols=[]))
    elif tur == "ols":
        M.roles.append(dict(name="Ücret Gizli", perms=[], ols=[(of, M.F["cols"][-1]["name"])]))
    elif tur == "kpi-fsd":
        h = M.ekle("Hedef Değeri", "1000000", [])
        r_ = M.ekle("Biçim Seçici", '"#,0"', [])
        kokle(M.ekle("KPI Ciro", mref(a), [a], kpi=(br(h[2]), f"\nVAR x = [KPI Ciro]\nRETURN\n    IF(x > {br(h[2])}, 1, -1)", [h]), fsd=(f'IF({mref(a)} > 1000, {br(r_[2])}, "0.00")', [a, r_])))
        x = M.ekle("Hedef Boş", "2", [])
    elif tur == "islev":
        x = M.ekle("Taban Tutar", f"SUM({qf}{br(M.F['cols'][-1]['name'])})", [C(of, M.F["cols"][-1]["name"])])
        M.functions = [dict(name="Marj", expr="(oran : scalar) =>\n    [Taban Tutar] * oran", deps=[x]), dict(name="IkiKati", expr="(x : numeric) => x * 2", deps=[])]
        kokle(M.ekle("Marjlı", f"Marj(0.2) + IkiKati({mref(a)})", [a, x]))
    elif tur == "bosluk4":
        kw.update(bicim="tmdl")
        sonra = lambda f: {p: (re.sub(r"^\t+", lambda m: "    " * len(m[0]), t, flags=re.M) if p.endswith(".tmdl") else t) for p, t in f.items()}
    elif tur == "sonsatir":
        kw.update(bicim="tmdl")
        sonra = lambda f: {p: (t.rstrip("\n\t ") if p.endswith(".tmdl") else t) for p, t in f.items()}
    elif tur == "proj":
        kw["proj"] = True
    elif tur == "yorum":
        b = M.ekle("Yalnız Yorumda", "3", [])
        kokle(M.ekle("Yorumlu", f"\n// [Yalnız Yorumda] eskiden kullanılırdı (\n/* [Yalnız Yorumda] * 2\n   )) */\n{mref(a)} -- [Yalnız Yorumda]", [a]))
    elif tur == "otomatik-tarih":
        lt = "LocalDateTable_1a2b3c4d-0000-4000-8000-000000000001"
        c = kol("Kayıt Zamanı", "dateTime")
        M.F["cols"].append(c)
        c["var"] = (lt, "rel-oto")
        T = tablo(lt)
        T["hidden"] = True
        T["part"] = "calculated"
        T["texpr"] = f"Calendar(Date(Year(MIN({qf}[Kayıt Zamanı])), 1, 1), Date(Year(MAX({qf}[Kayıt Zamanı])), 12, 31))"
        T["tdeps"] = []
        T["cols"] = [dict(kol("Date", "dateTime"), src="[Date]")] + [dict(kol(z), src=None) for z in ()]
        yy = kol("Year", "int64")
        yy["expr"] = "YEAR([Date])"
        T["cols"].append(yy)
        T["hier"] = [dict(name="Date Hierarchy", levels=["Year"])]
        M.tables.append(T)
        M.rels.append(dict(f=(of, "Kayıt Zamanı"), t=(lt, "Date"), active=True, both=False, ad="rel-oto"))
        M.zorla |= {C(lt, "Date"), C(lt, "Year")}
        M.gri.add(C(of, "Kayıt Zamanı"))
        M.otarih = 1
    elif tur == "toplama":
        G = tablo("Satış Özet")
        k0 = M.rels[0]
        c = kol("Özet Tutar", "double")
        x = M.F["cols"][-1]["name"]
        c["alt"] = C(of, x)
        G["cols"] = [kol(k0["f"][1], "int64"), c, kol("Özet Boş")]
        M.tables.append(G)
        M.rels.append(dict(f=("Satış Özet", k0["f"][1]), t=k0["t"], active=True, both=False))
    elif tur == "cr":
        kw.update(bicim="tmdl")
        sonra = lambda f: {p: ("\ufeff" if (i // 24) % 2 else "") + t.replace("\n", "\r\n") if p.endswith(".tmdl") else t for p, t in f.items()}
    elif tur == "nosel":
        x = M.ekle("Seçim Yok Ölçüsü", "0", [])
        g = tablo("Biçim Grubu")
        g["cg"] = [dict(name="Tam", expr="\nVAR s = SELECTEDMEASURE()\nRETURN s", deps=[])]
        g["nosel"] = ("[Seçim Yok Ölçüsü]", [x])
        g["cols"] = [dict(kol("Biçim"), src="Name")]
        g["part"] = "cg"
        M.tables.append(g)
    elif tur == "cit-gir":
        kw.update(bicim="tmdl", cit=True)
        kokle(M.ekle("Çok Satırlı", f'\nVAR a = {mref(a)}\n\nVAR b =\n    "metin: ("\nRETURN\n    a', [a]))
        M.F["m"] = 'let\n    // kaynak: ERP (canlı\n    Kaynak = Csv.Document(File.Contents("C:\\Veri\\satis.csv"), [Delimiter=";"]),\n    Tip = Table.TransformColumnTypes(Kaynak, {})\nin\n    Tip'
    elif tur == "ref-takvim":
        M.D["cal"] = ("Mali Takvim", n["y"])
    elif tur == "direct-lake":
        kw.update(bicim="tmdl" if i % 8 < 4 else "bim")

        def sonra(f):
            import json as J

            for p in list(f):
                if p.endswith(".tmdl") and "/tables/" in p:
                    f[p] = re.sub(
                        r"(\tpartition [^\n]+) = m\n\t\tmode: import\n\t\tsource =\n(?:\t\t\t\t[^\n]*\n)+",
                        lambda m: m[1] + " = entity\n\t\tmode: directLake\n\t\tsource\n\t\t\tentityName: tablo\n\t\t\tschemaName: dbo\n\t\t\texpressionSource: DatabaseQuery\n",
                        f[p],
                    )
                elif p.endswith(".bim"):
                    j = J.loads(f[p])
                    [
                        q.update(mode="directLake", source={"type": "entity", "entityName": "tablo", "schemaName": "dbo", "expressionSource": "DatabaseQuery"})
                        for t in j["model"]["tables"]
                        for q in t["partitions"]
                        if q["source"]["type"] == "m"
                    ]
                    j["model"].setdefault("expressions", []).append({"name": "DatabaseQuery", "kind": "m", "expression": ["let", '    database = Sql.Database("x", "y")', "in", "    database"]})
                    f[p] = W(j, indent=2, ensure_ascii=False)
            d = next((p for p in f if p.endswith("definition/model.tmdl")), None)
            if d:
                q = d.replace("model.tmdl", "expressions.tmdl")
                f[q] = (
                    f.get(q, "")
                    + 'expression DatabaseQuery =\n\t\tlet\n\t\t    database = Sql.Database("x", "y")\n\t\tin\n\t\t    database\n\tlineageTag: e-9\n\n\tannotation PBI_IncludeFutureArtifacts = False\n\n'
                )
            return f

    elif tur == "artimli":
        kw.update(bicim="tmdl" if i % 8 < 4 else "bim")
        M.zorla.add(C(of, M.fd))
        M.expressions += [
            ("RangeStart", '#datetime(2024, 1, 1, 0, 0, 0) meta [IsParameterQuery=true, Type="DateTime", IsParameterQueryRequired=true]'),
            ("RangeEnd", '#datetime(2026, 1, 1, 0, 0, 0) meta [IsParameterQuery=true, Type="DateTime", IsParameterQueryRequired=true]'),
        ]

        def sonra(f):
            import json as J

            src = 'let\n    Kaynak = Sql.Database("s", "d"),\n    Suzulen = Table.SelectRows(Kaynak, each [%s] >= RangeStart and [%s] < RangeEnd)\nin\n    Suzulen' % (M.fd, M.fd)
            for p in list(f):
                if p.endswith(f"/tables/{dosya(of)}.tmdl"):
                    f[p] = f[p].replace(
                        "\n\n",
                        "\n\n\trefreshPolicy\n\t\tpolicyType: basic\n\t\trollingWindowGranularity: year\n\t\trollingWindowPeriods: 3\n\t\tincrementalGranularity: day\n\t\tincrementalPeriods: 10\n\t\tsourceExpression =\n"
                        + girinti(src, 4)
                        + "\n\n",
                        1,
                    )
                elif p.endswith(".bim"):
                    j = J.loads(f[p])
                    next(t for t in j["model"]["tables"] if t["name"] == of)["refreshPolicy"] = {
                        "policyType": "basic",
                        "rollingWindowGranularity": "year",
                        "rollingWindowPeriods": 3,
                        "incrementalGranularity": "day",
                        "incrementalPeriods": 10,
                        "sourceExpression": src.split("\n"),
                    }
                    f[p] = W(j, indent=2, ensure_ascii=False)
            return f

    elif tur == "aciklama-ek":
        kw.update(bicim="tmdl")
        for m in M.ot["meas"][:4]:
            m["desc"] = "Brüt tutar (KDV dahil): iade düşülmez"

        def sonra(f):
            for p in list(f):
                if p.endswith(f"/tables/{dosya(of)}.tmdl"):
                    f[p] += '\tannotation TabularEditor_Not =\n\t\t\t{\n\t\t\t  "kural": [\n\t\t\t    "A",\n\t\t\t    "B"\n\t\t\t  ]\n\t\t\t}\n\n\tchangedProperty = Name\n\n'
                if p.endswith("definition/model.tmdl"):
                    f[p] = f[p].replace("ref table", "queryGroup 'Ham Veri'\n\n\tannotation PBI_QueryGroupOrder = 0\n\nref table", 1)
            return f

    elif tur == "rol-uye":
        kw.update(bicim="tmdl")
        M.roles.append(dict(name="Dinamik Rol", perms=[(bn, f"\nVAR u = USERPRINCIPALNAME()\nRETURN\n    {qb}{br(bk[2])} = u", [C(bn, bk[2])])], ols=[]))

        def sonra(f):
            for p in list(f):
                if "/roles/Dinamik" in p:
                    f[p] = (
                        "role 'Dinamik Rol'\n\tmodelPermission: read\n\n\ttablePermission "
                        + tq(bn)
                        + " =\n\t\t\tVAR u = USERPRINCIPALNAME()\n\t\t\tRETURN\n\t\t\t    "
                        + f"{qb}{br(bk[2])} = u"
                        + "\n\n\tmember 'ali@sirket.com' = activeDirectory\n\n\tmember 'BI Ekibi' = group\n\n\tannotation PBI_Id = 1\n\n"
                    )
            return f

    for m_ in Ms:
        if m_ is M:
            yy = y | ({"gorselhesap"} if tur == "gorselhesap" else set())
            R = rapor(rnd, M, M.ad, "eski" if tur == "proj" or (i // 24 if i < 120 else i // 4) % 2 else "pbir", yy, oran=0.25)
            if ek:
                R["pages"][0]["visuals"].append(dict(name="zk1", type="tableEx", f={"Values": ek}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None))
                R["kok"] += [(x, "görsel (" + tur + ")") for x in ek]
            M.reports.append(R)
        else:
            m_.reports.append(rapor(rnd, m_, m_.ad, rnd.choice(["eski", "pbir"]), set(rnd.sample(YER, 3)), oran=0.25))
    if tur == "te-json":  # Tabular Editor "Save to folder" (JSON) düzeni: modelde .bim/.tmdl yok
        b = bim(M)
        f = {}
        m = b["model"]
        ts = m.pop("tables")
        f["database.json"] = W({"name": "DB", "compatibilityLevel": 1604, "model": m}, indent=2, ensure_ascii=False)
        for t in ts:
            tk = f"tables/{dosya(t['name'])}/"
            for k in ("measures", "columns", "partitions", "hierarchies"):
                for x in t.pop(k, []):
                    f[f"{tk}{k}/{dosya(x['name'])}.json"] = W(x, ensure_ascii=False)
            f[f"{tk}{dosya(t['name'])}.json"] = W(t, ensure_ascii=False)
        f = {M.ad + ".SemanticModel/" + p: t for p, t in f.items()}
        f.update(yaz_rapor(M.reports[0], M.ad + ".Report/", f"../{M.ad}.SemanticModel"))
    else:
        f = {}
        for m_ in Ms:
            f.update(paketle(rnd, m_, **kw) if m_ is M else paketle(rnd, m_, rnd.choice(["tmdl", "bim"])))
    if sonra:
        f = sonra(f)
    return kayit(f"z{i:03d}", "zor", tur, Ms, f, bicim=kw["bicim"])


def bozuk(i, BOZ, kume="bozuk", tohum=20000):
    tur = BOZ[i % len(BOZ)]
    rnd = random.Random(TOHUM * 10**7 + tohum + i)
    g = None
    iste = {"kesik-bim": "bim", "bos-bim": "bim", "catisma-bim": "bim", "bos-pbit-duzen": "pbit"}.get(tur, "tmdl")
    M = kur(rnd, f"Bozuk {i}")
    if tur in ("rol-basliksiz", "ref-role") and not M.roles:
        bn, bk = M.boy[0]
        M.roles.append(dict(name="Bölge", perms=[(bn, f'{dax_t(rnd,bn)}{br(bk[2])} = "Ege"', [C(bn, bk[2])])], ols=[]))
    eski = tur in ("suzgec-metni", "kesik-rapor", "config-metni")
    nr = 2 if tur in ("iki-rapor", "iki-rapor-pbir") else 1
    y = {"görsel süzgeci", "sayfa süzgeci", "rapor süzgeci", "yer imi", "rapor ölçüsü"} if not eski else {"görsel süzgeci", "sayfa süzgeci", "rapor süzgeci"}
    for r in range(nr):
        M.reports.append(rapor(rnd, M, M.ad + (f" R{r+1}" if r else ""), "eski" if eski or tur == "iki-rapor" else "pbir", y, oran=0.3))
    f = paketle(rnd, M, "bim" if iste == "bim" else "tmdl")
    sm = M.ad + ".SemanticModel/"
    rp = M.ad + ".Report/"
    d = sm + "definition/"
    tabs = [p for p in f if p.startswith(d + "tables/")]
    olc_t = f"{d}tables/{dosya(M.ot['name'])}.tmdl"
    olgu = f"{d}tables/{dosya(M.of)}.tmdl"
    vis = [p for p in f if p.endswith("/visual.json")]
    hedef = rnd.choice(tabs or [""])
    not_ = ""
    if tur == "kesik-tmdl":
        p = olc_t
        t = f[p]
        k = rnd.randrange(len(t) // 4, len(t) * 9 // 10)
    if tur == "kesik-tmdl":
        while t[k - 1] == "\n" or t[k] == "\n":
            k += 1
        f[p] = t[:k]
        not_ = f"{p}@{k}"
    elif tur == "kesik-satirsonu":
        t = f[olc_t]
        ks = [m.end() for m in re.finditer("\n", t)]
        k = ks[rnd.randrange(len(ks) // 4, len(ks) * 9 // 10)]
        f[olc_t] = t[:k]
        not_ = f"@{k}"
    elif tur == "bos-tmdl":
        f[hedef] = ""
        not_ = hedef
    elif tur == "bosluk-tmdl":
        f[olc_t] = "\n\n"
    elif tur == "catisma-tmdl":
        p = olc_t
        ls = f[p].split("\n")
        b = [j for j, l in enumerate(ls) if l.startswith("\tmeasure ")]
        j = b[len(b) // 2]
        ls[j : j + 1] = ["<<<<<<< HEAD", ls[j], "=======", ls[j] + " + 0", ">>>>>>> dal/yeni"]
        f[p] = "\n".join(ls)
    elif tur == "catisma-iliski":
        p = d + "relationships.tmdl"
        ls = f[p].split("\n")
        j = [k for k, l in enumerate(ls) if "fromColumn" in l][-1]
        ls[j : j + 1] = ["<<<<<<< HEAD", ls[j], "=======", ls[j], ">>>>>>> dal"]
        f[p] = "\n".join(ls)
    elif tur == "iliski-basliksiz":
        p = d + "relationships.tmdl"
        ls = f[p].split("\n")
        b = [k for k, l in enumerate(ls) if l.startswith("relationship")]
        del ls[b[1]]
        f[p] = "\n".join(ls)
    elif tur == "rol-basliksiz":
        p = next(p for p in f if "/roles/" in p)
        f[p] = f[p].split("\n", 1)[1]
    elif tur == "girinti-kaymis":
        ls = f[olc_t].split("\n")
        b = [j for j, l in enumerate(ls) if l.startswith("\tmeasure ")]
        j = b[len(b) // 2]
        ls[j] = "  " + ls[j].strip()
        f[olc_t] = "\n".join(ls)
    elif tur == "yer-tutucu":
        ls = f[olgu].split("\n")
        b = [j for j, l in enumerate(ls) if l.startswith("\tcolumn ")]
        ls.insert(b[len(b) // 2], "{{EK_SUTUNLAR}}")
        f[olgu] = "\n".join(ls)
    elif tur == "kesik-bim":
        p = sm + "model.bim"
        f[p] = f[p][: rnd.randrange(len(f[p]) // 3, len(f[p]) * 9 // 10)]
    elif tur == "bos-bim":
        f[sm + "model.bim"] = ""
    elif tur == "catisma-bim":
        p = sm + "model.bim"
        ls = f[p].split("\n")
        j = len(ls) // 2
        ls[j : j + 1] = ["<<<<<<< HEAD", ls[j], "=======", ls[j], ">>>>>>> dal"]
        f[p] = "\n".join(ls)
    elif tur == "bos-gorsel":
        f[rnd.choice(vis)] = ""
    elif tur == "kesik-gorsel":
        p = rnd.choice(vis)
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "catisma-gorsel":
        p = rnd.choice(vis)
        ls = f[p].split("\n")
        j = len(ls) // 2
        ls[j : j + 1] = ["<<<<<<< HEAD", ls[j], "=======", ls[j], ">>>>>>> dal"]
        f[p] = "\n".join(ls)
    elif tur == "kesik-sayfa":
        p = next(p for p in f if p.endswith("page.json"))
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "kesik-yerimi":
        p = next(p for p in f if p.endswith(".bookmark.json"))
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "kesik-ekolcu":
        p = next(p for p in f if p.endswith("reportExtensions.json"))
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "kesik-rapor-ayar":
        p = rp + "definition/report.json"
        f[p] = f[p][: len(f[p]) // 2]
    elif tur == "kesik-rapor":
        p = rp + "report.json"
        f[p] = f[p][: len(f[p]) * 2 // 3]
    elif tur == "config-metni":
        p = rp + "report.json"
        j = json.loads(f[p])
        v = j["sections"][0]["visualContainers"][0]
        v["config"] = v["config"][: len(v["config"]) // 2]
        f[p] = W(j, ensure_ascii=False)
    elif tur in ("iki-rapor", "iki-rapor-pbir"):
        r2 = M.ad + " R2.Report/"
        if tur == "iki-rapor":
            p = r2 + "report.json"
            f[p] = f[p][: len(f[p]) * 2 // 3]
        else:
            for p in list(f):
                if p.startswith(r2) and "/pages/" in p:
                    f[p] = f[p][: len(f[p]) // 2]
    elif tur == "suzgec-metni":
        p = rp + "report.json"
        j = json.loads(f[p])
        j["filters"] = j["filters"][:-5]
        for s in j["sections"]:
            if len(s["filters"]) > 4:
                s["filters"] = s["filters"][:-5]
            for v in s["visualContainers"]:
                if len(v["filters"]) > 4:
                    v["filters"] = v["filters"][:-5]
        f[p] = W(j, ensure_ascii=False)
    elif tur == "ref-role":
        p = next(p for p in f if "/roles/" in p)
        f[p] = "ref " + f[p]
    return kayit(f'{"b" if kume=="bozuk" else "k"}{i:03d}', kume, tur, [M], f, not_=not_)


BOZ = [
    "kesik-tmdl",
    "bos-tmdl",
    "catisma-tmdl",
    "bos-gorsel",
    "kesik-bim",
    "catisma-iliski",
    "iliski-basliksiz",
    "kesik-gorsel",
    "rol-basliksiz",
    "girinti-kaymis",
    "yer-tutucu",
    "bos-bim",
    "catisma-bim",
    "catisma-gorsel",
    "kesik-sayfa",
    "kesik-yerimi",
    "kesik-ekolcu",
    "kesik-rapor-ayar",
    "config-metni",
    "iki-rapor-pbir",
]
BILINEN = ["iki-rapor", "suzgec-metni", "ref-role", "kesik-satirsonu"]
