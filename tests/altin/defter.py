"""Hata defterindeki ve denetimlerdeki her kullanım hatasının küçük örneği. Her örnekte bir öğe yalnız anlatılan köşede kullanılır;
"Boş Ölçü" ve "Not" sütunu hiçbir yerde kullanılmaz. Doğru liste yine kurucunun kaydından çıkar (hesap.gercek)."""
import json
import re

from model import C, Model, kol, olc, paketle, tablo

olcu = lambda ad, tb="Satış": ("m", tb, ad)


def temel(ad):
    """Satış (olgu) → Ürün; görselde Toplam Tutar ve Kategori."""
    M = Model(ad)
    S, U = tablo("Satış"), tablo("Ürün")
    S["cols"] = [kol("Ürün No", "int64"), kol("Tutar", "double"), kol("Adet", "double"), kol("Not"), kol("Köşe")]
    U["cols"] = [kol("Ürün No", "int64"), kol("Kategori"), kol("Marka"), kol("Sıra", "int64")]
    S["meas"] = [olc("Toplam Tutar", "SUM('Satış'[Tutar])", [C("Satış", "Tutar")]), olc("Boş Ölçü", "SUM('Satış'[Adet])", [C("Satış", "Adet")]), olc("Köşe Ölçüsü", "1", [])]
    M.tables, M.rels = [S, U], [dict(f=("Satış", "Ürün No"), t=("Ürün", "Ürün No"), active=True, both=False)]
    M.reports = [rapor_kur(ad, [olcu("Toplam Tutar"), C("Ürün", "Kategori")])]
    return M


def gorsel(no, alanlar, **k):
    return {**dict(name=f"v{no}", type="tableEx", f={"Values": alanlar}, filters=[], sort=None, color=None, title=None, tip=None, mobile=None), **k}


def rapor_kur(ad, alanlar, bicim="pbir"):
    P = dict(name="sayfa1", display="Özet", state="normal", filters=[], visuals=[gorsel(1, alanlar)], type=None)
    return dict(ad=ad, bicim=bicim, pages=[P], rf=[], bm=[], ext=[], kok=[(x, "görsel") for x in alanlar])


def suz(x):
    from model import suzgec
    import random
    return suzgec(random.Random(1), x, 1)


def yer(M, x, tur):
    """x öğesini raporda yalnız verilen yerde kullanır."""
    R = M.reports[0]
    R["kok"].append((x, tur))
    if tur == "rapor süzgeci":
        R["rf"].append(suz(x))
    elif tur == "sayfa süzgeci":
        R["pages"][0]["filters"].append(suz(x))
    elif tur == "yer imi":
        R["bm"].append(dict(name="Bookmark1", display="A", x=x))
    elif tur == "detaya git":
        R["pages"].append(dict(name="dg1", display="Kart", state="drill", drill=x, filters=[], visuals=[gorsel(9, [olcu("Toplam Tutar")])], type="Drillthrough"))
    else:
        alan = {"görsel süzgeci": "filters", "koşullu biçim": "color", "dinamik başlık": "title", "görsel sıralaması": "sort", "mobil düzen": "mobile"}[tur]
        R["pages"][0]["visuals"].append(gorsel(2, [olcu("Toplam Tutar")], **{alan: [suz(x)] if alan == "filters" else x}))


KM, KS = olcu("Köşe Ölçüsü"), C("Satış", "Köşe")


def _tablo_butun(M):
    G = tablo("Senaryo")
    G["cols"] = [kol("Kod"), kol("Açıklama")]
    M.tables.append(G)
    M.gri |= {C("Senaryo", "Kod"), C("Senaryo", "Açıklama")}  # hangisinin kalacağına insan karar verir: tablo durmalı, sütunları sorulmaz
    M.tables[0]["meas"].append(olc("Senaryo Sayısı", "COUNTROWS('Senaryo')", [("t", "Senaryo")]))
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [olcu("Senaryo Sayısı")]))
    M.reports[0]["kok"].append((olcu("Senaryo Sayısı"), "görsel"))


def _kopru(M):
    A, K = tablo("Alt Kategori"), tablo("Kategori Kartı")
    A["cols"], K["cols"] = [kol("Alt No", "int64"), kol("Kat No", "int64"), kol("Alt Ad")], [kol("Kat No", "int64"), kol("Kategori Adı")]
    M.t("Ürün")["cols"].append(kol("Alt No", "int64"))
    M.tables += [A, K]
    M.rels += [dict(f=("Ürün", "Alt No"), t=("Alt Kategori", "Alt No"), active=True, both=False), dict(f=("Alt Kategori", "Kat No"), t=("Kategori Kartı", "Kat No"), active=True, both=False)]
    x = C("Kategori Kartı", "Kategori Adı")
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [x, olcu("Toplam Tutar")]))
    # Süzgeç Kategori Kartı → Alt Kategori → Ürün → Satış yolundan geçer: aradaki tablonun anahtarları kullanılır
    M.reports[0]["kok"] += [(y, "köprü") for y in (x, C("Kategori Kartı", "Kat No"), C("Alt Kategori", "Kat No"), C("Alt Kategori", "Alt No"), C("Ürün", "Alt No"))]


def _hesap_grubu(secim_yok):
    def f(M):
        g = tablo("Biçim Grubu")
        g.update(part="cg", cols=[dict(kol("Biçim"), src="Name")], cg=[dict(name="Tam", expr="SELECTEDMEASURE()" if secim_yok else "SELECTEDMEASURE() * [Köşe Ölçüsü]", deps=[] if secim_yok else [KM])])
        if secim_yok:
            g["nosel"] = ("[Köşe Ölçüsü]", [KM])
        M.tables.append(g)
    return f


def _toplama(M):
    G, c = tablo("Satış Özet"), kol("Özet Tutar", "double")
    c["alt"] = C("Satış", "Köşe")
    G["cols"] = [kol("Ürün No", "int64"), c]
    M.tables.append(G)
    M.rels.append(dict(f=("Satış Özet", "Ürün No"), t=("Ürün", "Ürün No"), active=True, both=False))


def _parametre(M):
    g, ad = tablo("Eksen"), "Eksen"
    c1, c2, c3 = dict(kol(ad), src="[Value1]", groupby="Eksen Alanları"), dict(kol("Eksen Alanları"), src="[Value2]", pm=True), dict(kol("Eksen Sırası", "int64"), src="[Value3]")
    c1["sort"] = c2["sort"] = "Eksen Sırası"
    g.update(part="calculated", param=True, texpr="{\n    (\"Marka\", NAMEOF('Ürün'[Marka]), 0),\n    (\"Köşe\", NAMEOF('Satış'[Köşe Ölçüsü]), 1)\n}", tdeps=[C("Ürün", "Marka"), KM], cols=[c1, c2, c3])
    M.tables.append(g)
    M.param = ad
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [C(ad, ad)]))
    M.reports[0]["kok"].append((C(ad, ad), "alan parametresi"))


def _harf(baskaad, yazim):
    def f(M):
        S = M.tables[0]
        S["meas"] += [olc(baskaad, "SUM('Satış'[Köşe])", [KS]), olc("Kullanan", f"{yazim} * 2", [olcu(baskaad)])]
        M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [olcu("Kullanan")]))
        M.reports[0]["kok"].append((olcu("Kullanan"), "görsel"))
    return f


def _ikiz_harf(M):
    """Yalnız İ/ı farkı olan iki ölçü: aynen yazılan kullanılır, öteki listeden düşmez."""
    S = M.tables[0]
    S["meas"] += [olc("Kısım", "SUM('Satış'[Köşe])", [KS]), olc("Kisim", "2", []), olc("Kullanan", "[Kısım] * 2", [olcu("Kısım")])]
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [olcu("Kullanan")]))
    M.reports[0]["kok"].append((olcu("Kullanan"), "görsel"))


def _gruplama(M):
    """Alan parametresi olmayan tabloda gruplama sütunu: Kategori kullanılırsa Marka da kullanılır."""
    next(c for c in M.t("Ürün")["cols"] if c["name"] == "Kategori")["groupby"] = "Marka"


def _sayilan_tablo(M):
    """Ölçü, hesaplanmış tabloyu yalnız sayar; o tablonun formülündeki ölçü kullanılır."""
    H = tablo("Seçilen Ürün")
    H.update(part="calculated", texpr="FILTER(VALUES('Ürün'[Marka]), [Köşe Ölçüsü] > 0)", tdeps=[C("Ürün", "Marka"), KM], cols=[dict(kol("Marka"), src="Ürün[Marka]")])
    M.tables.append(H)
    M.gri.add(C("Seçilen Ürün", "Marka"))
    M.tables[0]["meas"].append(olc("Seçilen Sayısı", "COUNTROWS('Seçilen Ürün')", [("t", "Seçilen Ürün")]))
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [olcu("Seçilen Sayısı")]))
    M.reports[0]["kok"].append((olcu("Seçilen Sayısı"), "görsel"))


def _kacis(M):
    """Kullanılmayan ölçünün adında çift tırnak ve ters bölü var: betik doğru yazmalı."""
    M.tables[0]["meas"].append(olc('Oran "net" \\ brüt', "1", []))


def _ayni_adli(M):
    """İki raporda aynı adlı, farklı formüllü rapor ölçüsü."""
    M.reports.append(rapor_kur(M.ad + " R2", [olcu("Toplam Tutar")], M.reports[0]["bicim"]))
    for R, (ifade, x) in zip(M.reports, (("[Toplam Tutar]", olcu("Toplam Tutar")), ("[Köşe Ölçüsü]", KM))):
        R["ext"].append(dict(name="Pay", table="Satış", expr=f"DIVIDE({ifade}, 100)"))
        R["kok"].append((x, "rapor ölçüsü"))
        R["pages"][0]["visuals"].append(gorsel(4, [("m", "Satış", "Pay")]))


def _hiyerarsi(M):
    M.t("Ürün")["hier"].append(dict(name="Kırılım", levels=["Kategori", "Marka"]))
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [("h", "Ürün", "Kırılım", "Kategori")]))
    M.reports[0]["kok"] += [(C("Ürün", "Marka"), "hiyerarşi"), (C("Ürün", "Kategori"), "hiyerarşi")]


def _olcuye(**k):
    def f(M):
        m = M.tables[0]["meas"][0]
        m["more"].update(k)
    return f


def _ata(tb, alan, deger):
    return lambda M: M.t(tb).__setitem__(alan, deger)


def _sirala(M):
    next(c for c in M.t("Ürün")["cols"] if c["name"] == "Kategori")["sort"] = "Sıra"


def _hesapli(M):
    c = kol("Etiket")
    c.update(expr="'Ürün'[Kategori] & 'Ürün'[Marka]", deps=[C("Ürün", "Kategori"), C("Ürün", "Marka")])
    M.t("Ürün")["cols"].append(c)
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [C("Ürün", "Etiket")]))
    M.reports[0]["kok"].append((C("Ürün", "Etiket"), "eksen"))


def _iki_tarih(M):
    """Pasif ilişki, USERELATIONSHIP ile kullanılıyor."""
    M.rels.append(dict(f=("Satış", "Köşe"), t=("Ürün", "Ürün No"), active=False, both=False))
    M.tables[0]["meas"].append(olc("Öteki Yol", "CALCULATE([Toplam Tutar], USERELATIONSHIP('Satış'[Köşe], 'Ürün'[Ürün No]))", [olcu("Toplam Tutar"), KS, C("Ürün", "Ürün No")]))
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [olcu("Öteki Yol")]))
    M.reports[0]["kok"].append((olcu("Öteki Yol"), "görsel"))


def _yorum(M):
    """Adı yalnız yorumda ve metinde geçen ölçü kullanılmıyor sayılır."""
    M.tables[0]["meas"].append(olc("Yorumlu", '\nVAR a = [Toplam Tutar] // [Köşe Ölçüsü]\n/* [Boş Ölçü] */\nRETURN\n    IF(a > 0, a, "[Köşe Ölçüsü]")', [olcu("Toplam Tutar")]))
    M.reports[0]["pages"][0]["visuals"].append(gorsel(3, [olcu("Yorumlu")]))
    M.reports[0]["kok"].append((olcu("Yorumlu"), "görsel"))


ROL = lambda **k: lambda M: M.roles.append({**dict(name="Bölge", perms=[], ols=[]), **k})

# (konu, defterdeki kayıt, kurgu)
SAGLAM = [
    ("COUNTROWS ile bütün olarak anılan tablo", "hata-defteri.md:2226", _tablo_butun),
    ("kar tanesi modelde süzgeci taşıyan ara tablo", "hata-defteri.md:2226", _kopru),
    ("takvim tanımındaki sütun", "hata-defteri.md:2237", _ata("Ürün", "cal", ("Mali Takvim", "Marka"))),
    ("hesaplama grubunun seçim yok ifadesi", "hata-defteri.md:2237", _hesap_grubu(True)),
    ("hesaplama grubu öğesindeki ölçü", "hata-defteri.md:2237", _hesap_grubu(False)),
    ("gruplama sütunu ve alan parametresi", "hata-defteri.md:2237", _parametre),
    ("gruplama sütunu, parametre olmayan tabloda", "hata-defteri.md:2237", _gruplama),
    ("yalnız sayılan hesaplanmış tablonun formülündeki ölçü", "hata-defteri.md:2226", _sayilan_tablo),
    ("adında tırnak ve ters bölü olan boş ölçü", "temel davranış", _kacis),
    ("toplama tablosunun temel sütunu", "hata-defteri.md:2237", _toplama),
    ("telefon düzeni (mobile.json)", "hata-defteri.md:2237", lambda M: yer(M, KM, "mobil düzen")),
    ("nesne güvenliğindeki sütun", "hata-defteri.md:2237", ROL(ols=[("Satış", "Köşe")])),
    ("satır güvenliğindeki sütun", "ref-role", ROL(perms=[("Satış", '[Köşe] = "A"', [KS])])),
    ("satır güvenliğindeki ölçü", "ref-role", ROL(perms=[("Satış", "[Köşe Ölçüsü] > 0", [KM])])),
    ("İ ile yazılmış ölçü küçük harfle anılıyor", "hata-defteri.md:2259", _harf("Satış İadesi", "[satış iadesi]")),
    ("ölçü BÜYÜK harfle anılıyor", "hata-defteri.md:2259", _harf("Kısmi Iskonto", "[KISMI ISKONTO]")),
    ("yalnız ı ve i farkı olan iki ölçü", "hata-defteri.md:2259", _ikiz_harf),
    ("tablonun varsayılan ayrıntı satırları", "ayrinti-satirlari-ifadesi", _ata("Satış", "detail", ("SELECTCOLUMNS('Satış', \"K\", 'Satış'[Köşe], \"O\", [Köşe Ölçüsü])", [KS, KM]))),
    ("ölçünün ayrıntı satırları", "ayrinti-satirlari-ifadesi", _olcuye(drd=("SELECTCOLUMNS('Satış', \"K\", 'Satış'[Köşe])", [KS]))),
    ("DirectQuery bölümünün veri kapsamı", "veri-kapsami-ifadesi", _ata("Satış", "cover", ("'Satış'[Köşe] < 2024", [KS]))),
    ("dinamik biçim ifadesi", "taninmayan-model-parcasi", _olcuye(fsd=('IF([Köşe Ölçüsü] > 0, "0.0", "0")', [KM]))),
    ("KPI hedefi ve durumu", "taninmayan-model-parcasi", _olcuye(kpi=("[Köşe Ölçüsü]", "IF([Köşe Ölçüsü] > 1, 1, -1)", [KM]))),
    ("model işlevindeki ölçü", "taninmayan-model-parcasi", lambda M: M.functions.append(dict(name="Oran", expr="(x : numeric) =>\n    x * [Köşe Ölçüsü]", deps=[KM]))),
    ("iki raporda aynı adlı rapor ölçüsü", "ayni-adli-rapor-olcusu", _ayni_adli),
    ("sıralama sütunu", "temel davranış", _sirala),
    ("görseldeki hiyerarşinin alt düzeyi", "temel davranış", _hiyerarsi),
    ("hesaplanmış sütunun kaynağı", "temel davranış", _hesapli),
    ("pasif ilişki, USERELATIONSHIP", "temel davranış", _iki_tarih),
    ("adı yalnız yorumda ve metinde geçen ölçü", "temel davranış", _yorum),
] + [(f"yalnız {tur} içinde", "gomulu-json", (lambda tur: lambda M: yer(M, KM if tur not in ("detaya git", "rapor süzgeci") else KS, tur))(tur))
     for tur in ("rapor süzgeci", "sayfa süzgeci", "görsel süzgeci", "yer imi", "detaya git", "koşullu biçim", "dinamik başlık", "görsel sıralaması")]


def dosyada(M, bicim, rapor, degistir=None):
    for R in M.reports:
        R["bicim"] = rapor
    f = paketle(None, M, bicim)
    return degistir(M, f) or f if degistir else f


D = lambda M: f"{M.ad}.SemanticModel/definition/"
SATIS, URUN = (lambda M: D(M) + "tables/Satış.tmdl"), (lambda M: D(M) + "tables/Ürün.tmdl")


def _ref_role(M, f):
    p = D(M) + "roles/Bölge.tmdl"
    f[p] = "ref " + f[p]


def _rol_tabloda(M, f):
    f[URUN(M)] += f.pop(D(M) + "roles/Bölge.tmdl")


def _iliski_modelde(M, f):
    f[D(M) + "model.tmdl"] += f.pop(D(M) + "relationships.tmdl")


def _iliski_tek_tek(M, f):
    f[D(M) + "relationships/r1.tmdl"] = f.pop(D(M) + "relationships.tmdl")


def _cr(M, f):
    f[SATIS(M)] = f[SATIS(M)].replace("\n", "\r")


def _yenileme(M, f):
    kaynak = 'let\n    K = Sql.Database("s", "d"),\n    S = Table.SelectRows(K, each [Köşe] >= RangeStart and [Köşe] < RangeEnd)\nin\n    S'
    ek = "\trefreshPolicy\n\t\tpolicyType: basic\n\t\trollingWindowGranularity: year\n\t\trollingWindowPeriods: 3\n\t\tincrementalGranularity: day\n\t\tincrementalPeriods: 10\n\t\tsourceExpression =\n"
    f[SATIS(M)] = f[SATIS(M)].replace("\n\n", "\n\n" + ek + "\n".join("\t\t\t\t" + s for s in kaynak.split("\n")) + "\n\n", 1)


def _dinamik_m(M, f):
    f[D(M) + "expressions.tmdl"] = 'expression Secim = "A" meta [IsParameterQuery=true, Type="Text", IsParameterQueryRequired=true]\n\tlineageTag: e-1\n\tparameterValuesColumn: Satış.Köşe\n\n\tannotation PBI_ResultType = Text\n\n'


# (konu, defter, model kurgusu, dosya değişikliği): sağlam ama alışılmadık yazım, yalnız TMDL
YAZIM = [
    ("ref role başlıklı rol dosyası", "ref-role", ROL(perms=[("Satış", '[Köşe] = "A"', [KS])]), _ref_role),
    ("rol, tablo dosyasının içinde", "tmdl-rol-ve-tablo", ROL(perms=[("Satış", '[Köşe] = "A"', [KS])]), _rol_tabloda),
    ("ilişkiler model.tmdl içinde", "dosya-adina-gore-okuma", None, _iliski_modelde),
    ("her ilişki kendi dosyasında", "dosya-adina-gore-okuma", None, _iliski_tek_tek),
    ("satır sonu yalnız CR", "tmdl-cr-satir-sonu", None, _cr),
    ("artımlı yenileme kuralındaki sütun", "hata-defteri.md:2237", lambda M: M.zorla_kullan.append(KS), _yenileme),
    ("dinamik M parametresinin bağlı olduğu sütun", "hata-defteri.md:2237", lambda M: M.zorla_kullan.append(KS), _dinamik_m),
]


def _parca(yol, islem):
    def f(M, d):
        p = next(p for p in d if re.search(yol, p))
        d[p] = islem(d[p])
    return f


def _catisma(aranan):
    def f(s):
        ls = s.split("\n")
        i = next(i for i, x in enumerate(ls) if aranan in x)
        ls[i : i + 1] = ["<<<<<<< HEAD", ls[i], "=======", ls[i], ">>>>>>> dal"]
        return "\n".join(ls)
    return f


def _suzgec_metni(s):
    j = json.loads(s)
    j["filters"] = j["filters"][:-5]
    return json.dumps(j, ensure_ascii=False)


# (konu, defter, model kurgusu, model biçimi, rapor biçimi, dosya değişikliği): okunamayan yer var → hiç aday olmamalı ve söylenmeli
HASARLI = [
    ("birleştirme çakışması kalmış görsel", "hata-defteri.md:3601", lambda M: yer(M, KM, "koşullu biçim"), "tmdl", "pbir", _parca(r"v2/visual\.json$", _catisma('"objects"'))),
    ("çözülemeyen süzgeç metni", "gomulu-json", lambda M: yer(M, KS, "rapor süzgeci"), "tmdl", "eski", _parca(r"report\.json$", _suzgec_metni)),
    ("0 baytlık tablo dosyası", "tmdl-bos-kesik-dosya", None, "tmdl", "pbir", _parca(r"tables/Ürün\.tmdl$", lambda s: "")),
    ("ifadenin ortasında kesilmiş tablo dosyası", "tmdl-bos-kesik-dosya", None, "tmdl", "pbir", _parca(r"tables/Satış\.tmdl$", lambda s: s[: s.index("measure 'Köşe Ölçüsü'") + 15])),
    ("yarıda kesilmiş model.bim", "tmdl-bos-kesik-dosya", None, "bim", "eski", _parca(r"model\.bim$", lambda s: s[: len(s) // 2])),
    ("tablo dosyasında çakışma işareti", "tmdl-anlasilmayan-satir", None, "tmdl", "pbir", _parca(r"tables/Satış\.tmdl$", _catisma("measure 'Köşe Ölçüsü'"))),
    ("doldurulmamış yer tutucu", "tmdl-anlasilmayan-satir", None, "tmdl", "pbir", _parca(r"tables/Satış\.tmdl$", lambda s: s.replace("\tcolumn Adet", "{{SUTUN}}\n\tcolumn Adet", 1))),
    ("ilişki başlığı silinmiş", "tmdl-yinelenen-ayar", _iki_tarih, "tmdl", "pbir", _parca(r"relationships\.tmdl$", lambda s: re.sub(r"relationship r0001[^\n]*\n", "", s))),
    ("rol başlığı silinmiş", "ref-role", ROL(perms=[("Satış", '[Köşe] = "A"', [KS])]), "tmdl", "pbir", _parca(r"roles/", lambda s: s.split("\n", 1)[1])),
    ("raporlardan biri tümden bozuk", "tumden-bozuk-rapor", _ayni_adli, "tmdl", "eski", _parca(r"R2\.Report/report\.json$", lambda s: s[: len(s) // 2])),
]


def ornekler():
    """[(küme bilgisi, konu, defter, M, dosyalar, hasarlı mı)]"""
    i = 0
    for konu, kayit, kur in SAGLAM:
        for bicim, rapor in (("tmdl", "pbir"), ("bim", "eski")):
            if rapor == "eski" and "mobile.json" in konu:
                continue
            i += 1
            M = temel(f"Defter {i}")
            M.zorla_kullan = []
            kur(M)
            yield f"{konu} ({bicim}, {'PBIR' if rapor == 'pbir' else 'eski rapor'})", kayit, M, dosyada(M, bicim, rapor), False
    for konu, kayit, kur, degistir in YAZIM:
        i += 1
        M = temel(f"Defter {i}")
        M.zorla_kullan = []
        if kur:
            kur(M)
        yield konu, kayit, M, dosyada(M, "tmdl", "pbir", degistir), False
    for konu, kayit, kur, bicim, rapor, degistir in HASARLI:
        i += 1
        M = temel(f"Defter {i}")
        M.zorla_kullan = []
        if kur:
            kur(M)
        yield konu, kayit, M, dosyada(M, bicim, rapor, degistir), True
