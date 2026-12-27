"""Kural envanteri: uygulamanın "kullanılıyor" saydığı her yer için küçük bir model. Her modelde kuralı tetikleyen öğe ve yanındaki komşusu
(aynı türden, kullanılmayan) birlikte durur: "Boş Ölçü", "Not" ve aşağıda eklenen komşular aday çıkmalı. Model kuralları TMDL ve BIM ile,
rapor kuralları PBIR ve eski biçimle sorulur. Dizin BENI-OKU.md'de. Doğru liste kurucunun kaydından çıkar (hesap.gercek)."""
import itertools
import json

from defter import KM, KS, gorsel, olcu, rapor_kur, suz, temel
from model import C, alan, dosya, kol, lit, olc, paketle, tablo

TT = olcu("Toplam Tutar")


def goster(M, *alanlar, sayfa=0, **k):
    """Alanları yeni bir görsele koyar."""
    R = M.reports[0]
    P = R["pages"][sayfa]
    P["visuals"].append(gorsel(20 + len(P["visuals"]), list(alanlar), **k))
    R["kok"] += [(x, "görsel") for x in alanlar if x[0] in "mc"]


def kullan(M, *x):
    M.zorla_kullan += list(x)


def olcu_ekle(M, ad, ifade, deps, **k):
    M.tables[0]["meas"].append(olc(ad, ifade, deps, **k))
    goster(M, olcu(ad))


def kosede(ifade, *deps, **k):
    """Görseldeki yeni ölçü köşe öğesini bu yazımla kullanır."""
    return lambda M: olcu_ekle(M, "Kullanan", ifade, list(deps), **k)


def beklenen_durum(M, **durumlar):
    """Belgede yazılı durum adı (docs/PROJE.md): görünen görselde "used", yalnız gizli sayfada, yer iminde ya da metinde "review"."""
    M.durumlar = {**getattr(M, "durumlar", {}), **{"|".join(x): d for d, xs in durumlar.items() for x in xs}}


def durumla(kur, **durumlar):
    def f(M):
        kur(M)
        beklenen_durum(M, **durumlar)
    return f


def ayni_adli_sutun(ifade, dep):
    """Köşe adı iki tabloda var; yalnız ifadedeki kullanılır, öteki komşudur."""
    def f(M):
        M.t("Ürün")["cols"].append(kol("Köşe"))
        olcu_ekle(M, "Kullanan", ifade, [dep])
    return f


def kpi(yer):
    def f(M):
        p = ["1", "1", [KM]] + (["1"] if yer == 3 else [])
        p[yer] = "IF([Köşe Ölçüsü] > 1, 1, -1)"
        M.tables[0]["meas"][0]["more"]["kpi"] = tuple(p)
    return f


def duzey_adi(kullanan):
    def f(M):
        M.t("Ürün")["cols"] += [kol("Kat1"), kol("Kat2"), kol("Raf Adı")]
        M.t("Ürün")["hier"].append(dict(name="Raf", levels=["Kat1", "Kat2"], ad={"Kat1": "Bölüm", "Kat2": "Raf Adı"}))
        M.reports[0]["pages"][0]["visuals"].append(gorsel(20, [("h", "Ürün", "Raf", kullanan)]))
        M.reports[0]["kok"] += [(C("Ürün", "Kat1"), "düzey"), (C("Ürün", "Kat2"), "düzey")]
    return f


def kullanilmayan_hiyerarsi(M):
    """Hiyerarşi hiçbir görselde yok: sütunları yine de aday."""
    M.t("Ürün")["hier"].append(dict(name="Boş Hiyerarşi", levels=["Marka", "Sıra"]))


def kaynak_adi(M):
    S = M.tables[0]
    S["cols"] += [kol("Güncel Ad", src="ESKI_AD"), kol('Tırnak"lı', src='T"KOD')]


def sorgu(baslangic, ortak=None):
    """Satış'ın Power Query sorgusu başka bir sorguyu adıyla kullanır: tablo ve anılan sütunları durmalı."""
    def f(M):
        Y, B = tablo("Kur Tablosu"), tablo("Bağımsız Liste")
        Y["cols"], B["cols"] = [kol("Kur Kodu"), kol("Kur Değeri", "double"), kol("Kur Notu")], [kol("Kod")]
        M.tables += [Y, B]
        S = M.tables[0]
        S["m"] = f'let\n    K = Sql.Database("s", "d"),\n    B = Table.NestedJoin(K, {{"Köşe"}}, {baslangic}, {{"Kur Kodu"}}, "Y"),\n    G = Table.ExpandTableColumn(B, "Y", {{"Kur Değeri"}})\n    // #"Bağımsız Liste" yalnız yorumda, "Kod"\n    /* #"Bağımsız Liste" */,\n    Son = Table.SelectColumns(G, {{"Kod", "Köşe"}}) meta [Belge = "Bağımsız Liste"]\nin\n    Son'
        if ortak:
            M.expressions.append(ortak)
        kullan(M, C("Kur Tablosu", "Kur Kodu"), C("Kur Tablosu", "Kur Değeri"))
        M.gri |= {("t", "Kur Tablosu")}
    return f


def sorgu_komsu(m):
    """Power Query'de tablo adı geçiyor ama başvuru değil: yerel adım, kayıt alanı, alan okuma ya da metin. "Kod" sütunu aday kalır."""
    def f(M):
        B = tablo("Bağımsız Liste")
        B["cols"] = [kol("Kod")]
        M.tables.append(B)
        M.tables[0]["m"] = m
    return f


def kirik_olcu(M):
    """Komşu: silinmiş bir sütuna başvuran ölçü. Uygulama bunu kırık diye göstermeli, ötekilerini göstermemeli."""
    olcu_ekle(M, "Kırık", "SUM('Satış'[Silinmiş]) + [Köşe Ölçüsü] + [Olmayan Ölçü]", [KM])
    H = tablo("Kırık Tablo")
    H.update(part="calculated", texpr="FILTER('Satış', 'Satış'[Eski Sütun] > 0)", cols=[dict(kol("Ürün No"), src="Satış[Ürün No]")])
    M.tables.append(H)
    M.kirik = ["Silinmiş", "Olmayan Ölçü", "Eski Sütun"]


def birlesen_sutun(M):
    """Birleştirilen tablonun sütun adları listeyle açılıyor: Satış'taki karşılığı yüzünden kaynak sütun da durmalı."""
    sorgu('#"Kur Tablosu"')(M)
    S = M.tables[0]
    S["cols"].append(kol("Kur Notu"))
    S["m"] = 'let\n    K = Sql.Database("s", "d"),\n    B = Table.NestedJoin(K, {"Köşe"}, #"Kur Tablosu", {"Kur Kodu"}, "Y"),\n    G = Table.ExpandTableColumn(B, "Y", Table.ColumnNames(#"Kur Tablosu"))\nin\n    G'
    M.zorla_kullan.remove(C("Kur Tablosu", "Kur Değeri"))
    kullan(M, C("Kur Tablosu", "Kur Notu"))


def otomatik_tarih(M):
    """Rapor, otomatik tarih tablosunun düzeyini kullanıyor: asıl tarih sütunu durmalı."""
    lt = "LocalDateTable_1a2b3c4d-0000-4000-8000-000000000001"
    c, t = kol("Kayıt Zamanı", "dateTime"), tablo(lt)
    c["var"] = (lt, "r0001-aaaa")
    M.tables[0]["cols"].append(c)
    y = kol("Yıl", "int64")
    y["expr"] = "YEAR([Date])"
    t.update(hidden=True, part="calculated", texpr="Calendar(Date(2024, 1, 1), Date(2024, 12, 31))", cols=[dict(kol("Date", "dateTime"), src="[Date]"), y], hier=[dict(name="Date Hierarchy", levels=["Yıl"])])
    M.tables.append(t)
    M.rels.append(dict(f=("Satış", "Kayıt Zamanı"), t=(lt, "Date"), active=True, both=False, ad="r0001-aaaa"))
    M.reports[0]["pages"][0]["visuals"].append(gorsel(20, [("c", lt, "Yıl"), TT]))
    kullan(M, C("Satış", "Kayıt Zamanı"))
    beklenen_durum(M, used=[C("Satış", "Kayıt Zamanı")])


def hesapli_zincir(M):
    U = M.t("Ürün")
    a, b = kol("Adım A"), kol("Adım B")
    a.update(expr="'Ürün'[Marka] & \"-\"", deps=[C("Ürün", "Marka")])
    b.update(expr="[Adım A] & [Sıra]", deps=[C("Ürün", "Adım A"), C("Ürün", "Sıra")])
    U["cols"] += [a, b]
    goster(M, C("Ürün", "Adım B"))


def hesapli_ayni_ad(M):
    """Hesaplanmış sütundaki niteliksiz [Adet] kendi tablosunun sütunudur; aynı adlı ölçü başka tabloda komşudur."""
    M.t("Ürün")["cols"].append(kol("Adet", "double"))
    c = kol("Etiket")
    c.update(expr="[Adet] * 2", deps=[C("Ürün", "Adet")])
    M.t("Ürün")["cols"].append(c)
    M.gri.add(C("Satış", "Adet"))
    goster(M, C("Ürün", "Etiket"))


def hesapli_olcu(M):
    c = kol("Sınıf")
    c.update(expr="IF([Köşe Ölçüsü] > 0, \"A\", \"B\")", deps=[KM])
    M.t("Ürün")["cols"].append(c)
    goster(M, C("Ürün", "Sınıf"))


def hesapli_tablo(ifade, deps, cols, kullanilan, gri=()):
    def f(M):
        H = tablo("Hesap Tablosu")
        H.update(part="calculated", texpr=ifade, tdeps=[], cols=[dict(kol(a), src=k) for a, k in cols])
        M.tables.append(H)
        goster(M, C("Hesap Tablosu", kullanilan))
        kullan(M, *deps)
        M.gri |= {C("Hesap Tablosu", a) for a, _ in cols} | set(gri)
    return f


def tablo_zinciri(M):
    A, B = tablo("Ara Tablo"), tablo("Son Tablo")
    A.update(part="calculated", texpr="FILTER(VALUES('Satış'[Köşe]), [Köşe Ölçüsü] > 0)", tdeps=[KS, KM], cols=[dict(kol("Köşe"), src="Satış[Köşe]")])
    B.update(part="calculated", texpr="DISTINCT('Ara Tablo'[Köşe])", tdeps=[C("Ara Tablo", "Köşe")], cols=[dict(kol("Değer"), src="Ara Tablo[Köşe]")])
    M.tables += [A, B]
    goster(M, C("Son Tablo", "Değer"))


def hesap_ogesi(ifade, fmt=None):
    def f(M):
        g = tablo("Biçim Grubu")
        g.update(part="cg", cols=[dict(kol("Biçim"), src="Name")], cg=[dict(name="Tam", expr=ifade, fmt=fmt, deps=[KM]), dict(name="Boş", expr="SELECTEDMEASURE()", deps=[])])
        M.tables.append(g)
    return f


def kopru_cift_yon(M):
    K, B = tablo("Bölge Köprüsü"), tablo("Bölge")
    K["cols"], B["cols"] = [kol("Ürün No", "int64"), kol("Bölge No", "int64"), kol("Köprü Notu")], [kol("Bölge No", "int64"), kol("Bölge Adı"), kol("Bölge Notu")]
    M.tables += [K, B]
    M.rels += [dict(f=("Bölge Köprüsü", "Ürün No"), t=("Ürün", "Ürün No"), active=True, both=True), dict(f=("Bölge Köprüsü", "Bölge No"), t=("Bölge", "Bölge No"), active=True, both=False)]
    goster(M, C("Bölge", "Bölge Adı"), TT)
    kullan(M, C("Bölge Köprüsü", "Ürün No"), C("Bölge Köprüsü", "Bölge No"), C("Bölge", "Bölge No"), C("Ürün", "Ürün No"))


def uzun_yol(M):
    """Satış → Ürün → Alt → Üst → Kart: aradaki iki tablo hiçbir görselde yok ama süzgeci taşır."""
    onceki = "Ürün"
    for ad in ("Alt", "Üst", "Kart"):
        t = tablo(ad)
        t["cols"] = [kol(f"{ad} No", "int64"), kol(f"{ad} Adı"), kol(f"{ad} Notu")]
        M.t(onceki)["cols"].append(kol(f"{ad} No", "int64"))
        M.tables.append(t)
        M.rels.append(dict(f=(onceki, f"{ad} No"), t=(ad, f"{ad} No"), active=True, both=False))
        kullan(M, C(onceki, f"{ad} No"), C(ad, f"{ad} No"))
        onceki = ad
    goster(M, C("Kart", "Kart Adı"), TT)


def cikmaz_dal(M):
    """Komşu: kullanılmayan boyut, kullanılan tabloya bağlı olsa da sütunları aday."""
    t = tablo("Boş Boyut")
    t["cols"] = [kol("Boş No", "int64"), kol("Boş Adı")]
    M.tables[0]["cols"].append(kol("Boş No", "int64"))
    M.tables.append(t)
    M.rels.append(dict(f=("Satış", "Boş No"), t=("Boş Boyut", "Boş No"), active=True, both=False))


def tarih_anahtari(M):
    M.t("Ürün")["cols"][0]["key"] = True
    kullan(M, C("Ürün", "Ürün No"))


def perspektif(M):
    M.persp.append(dict(name="Dar", tables=[("Satış", ["Toplam Tutar", "Boş Ölçü"], ["Tutar"])]))
    c = kol("Boş Hesap")
    c.update(expr="1", deps=[])
    M.tables[0]["cols"].append(c)
    M.persp[0]["tables"][0][2].append("Boş Hesap")


def siralama_ile_giden(M):
    """Kullanılmayan iki hesaplanmış sütun, biri ötekini sıralar; kopyada hiçbirinin izi kalmaz. Komşu: kullanılanı sıralayan durur."""
    a, b = kol("Boş Etiket"), kol("Boş Sıra")
    a.update(expr="\"x\"", sort="Boş Sıra")
    b.update(expr="1")
    M.t("Ürün")["cols"] += [a, b]
    next(c for c in M.t("Ürün")["cols"] if c["name"] == "Kategori")["sort"] = "Sıra"


def gizli(M):
    M.tables[0]["meas"][1]["hidden"] = True
    M.tables[0]["cols"][3]["hidden"] = True


def islev_tablo_adi(M):
    """Tablo adı bir DAX işlevinin ya da aralık sözcüğünün adıyla aynı: DATE(…) o tabloyu kullanmaz."""
    t, a = tablo("Date"), tablo("Month")
    t["cols"], a["cols"] = [kol("Boş Gün")], [kol("Boş Ay")]
    M.tables += [t, a]
    olcu_ekle(M, "Kullanan", "CALCULATE([Köşe Ölçüsü], 'Satış'[Köşe] > DATE(2024, 1, 1), DATEADD('Satış'[Köşe], -1, MONTH))", [KM, KS])


def tarih_duzeyi(M):
    """'Satış'[Köşe].[Yıl]: ikinci parça otomatik tarih düzeyidir; aynı adlı sütun kullanılmış olmaz."""
    M.t("Ürün")["cols"].append(kol("Yıl"))
    olcu_ekle(M, "Kullanan", "MAX('Satış'[Köşe].[Yıl])", [KS])


def degisken_sutunu(M):
    """ADDCOLUMNS ile üretilen [Ara] sütunu modeldeki bir öğe değildir."""
    olcu_ekle(M, "Kullanan", "VAR t = ADDCOLUMNS(VALUES('Ürün'[Marka]), \"Ara\", [Köşe Ölçüsü]) RETURN SUMX(t, [Ara])", [C("Ürün", "Marka"), KM])


def niteliksiz_sutun(M):
    """SUMX('Satış', [Köşe]): niteliksiz ad, anılan tablonun sütunudur; aynı adlı ölçü olmadığında bulunur."""
    M.tables.append({**tablo("Ölçüler"), "cols": [kol("Yer Tutucu")], "meas": [olc("Kullanan", "SUMX('Satış', [Köşe])", [KS])]})
    goster(M, ("m", "Ölçüler", "Kullanan"))


def yakindaki_tablo(M):
    """Niteliksiz [Köşe], aynı formülde anılan Satış'ındır; Ürün'deki aynı adlı sütun komşudur."""
    M.t("Ürün")["cols"].append(kol("Köşe"))
    M.tables.append({**tablo("Ölçüler"), "cols": [kol("Yer Tutucu")], "meas": [olc("Kullanan", "CALCULATE(SUM('Satış'[Tutar]), [Köşe] = \"A\")", [KS, C("Satış", "Tutar")])]})
    goster(M, ("m", "Ölçüler", "Kullanan"))


def tablodan_sayilan(M):
    """Bir tablo yalnız yaşayan hesaplanmış tablonun formülünde, bütün olarak geçiyor: tablo durur, sütunu "kontrol et"."""
    M.tables.append({**tablo("Kaynak Liste"), "cols": [kol("Kod")]})
    hesapli_tablo("SELECTCOLUMNS('Kaynak Liste', \"A\", 1)", [("t", "Kaynak Liste")], [("A", "[A]")], "A")(M)
    M.gri.add(C("Kaynak Liste", "Kod"))
    beklenen_durum(M, review=[C("Kaynak Liste", "Kod")])


def iliskili_bos_tablo(M):
    """Kullanılmayan hesaplanmış tablo bir ilişkinin ucunda: tablo da ilişki de kopyadan çıkar."""
    H = tablo("Silinecek Tablo")
    H.update(part="calculated", texpr="DISTINCT('Ürün'[Ürün No])", tdeps=[C("Ürün", "Ürün No")], cols=[dict(kol("Ürün No", "int64"), src="Ürün[Ürün No]")])
    M.tables.append(H)
    M.rels.append(dict(f=("Satış", "Köşe"), t=("Silinecek Tablo", "Ürün No"), active=True, both=False))
    M.gri |= {KS}
    M.roles.append(dict(name="Hepsi", perms=[("Silinecek Tablo", "TRUE()", []), ("Ürün", "TRUE()", [])], ols=[]))
    M.gitmeli, M.kalmali = ["Silinecek Tablo"], ["Ürün No", "Toplam Tutar"]


def ceviriler(M):
    """Silinen ölçünün, sütunun ve hiyerarşinin çevirisi, eş anlamlısı ve perspektif kaydı da gider; kalanlarınki durur."""
    M.tables[0]["meas"].append(olc("Silinecek Ölçü", "1", []))
    c = kol("Silinecek Sütun")
    c.update(expr="1")
    M.tables[0]["cols"].append(c)
    M.tables[0]["hier"].append(dict(name="Silinecek Hiyerarşi", levels=["Silinecek Sütun"]))
    M.persp.append(dict(name="Dar", tables=[("Satış", ["Toplam Tutar", "Silinecek Ölçü"], ["Tutar", "Silinecek Sütun"])]))
    M.gitmeli, M.kalmali = ["Silinecek Ölçü", "Silinecek Sütun", "Silinecek Hiyerarşi", "To be removed"], ["Total Amount", "Toplam Tutar", "tutar eşanlamı"]


def _dil(ad, tr):
    return {"Definition": {"Binding": {"ConceptualEntity": "Satış", "ConceptualProperty": ad}}, "Terms": [{tr: {"State": "Generated"}}]}


def _ceviri_dosyasi(M, d):
    ozellik = {"Version": "1.0.0", "Language": "en-US", "Entities": {"satış.tutar": _dil("Toplam Tutar", "tutar eşanlamı"), "satış.silinecek": _dil("Silinecek Ölçü", "To be removed too")}}
    for p in list(d):
        if p.endswith("model.tmdl"):
            j = "\n".join("\t\t\t" + s for s in json.dumps(ozellik, ensure_ascii=False, indent=2).split("\n"))
            d[p] = d[p].replace("ref cultureInfo tr-TR\n", "ref cultureInfo tr-TR\nref cultureInfo en-US\n")
            d[p.replace("model.tmdl", "cultures/en-US.tmdl")] = (
                "cultureInfo en-US\n\n\ttranslations\n\t\tmodel Model\n\n\t\t\ttable Satış\n\t\t\t\tcaption: Sales\n\n\t\t\t\tmeasure 'Toplam Tutar'\n\t\t\t\t\tcaption: Total Amount\n\n"
                "\t\t\t\tmeasure 'Silinecek Ölçü'\n\t\t\t\t\tcaption: To be removed\n\n\t\t\t\tcolumn 'Silinecek Sütun'\n\t\t\t\t\tcaption: To be removed\n\n"
                "\t\t\t\thierarchy 'Silinecek Hiyerarşi'\n\t\t\t\t\tcaption: To be removed\n\n\tlinguisticMetadata =\n" + j + "\n\t\tcontentType: json\n\n")
        elif p.endswith("model.bim"):
            j = json.loads(d[p])
            j["model"]["cultures"].append({"name": "en-US", "translations": {"model": {"name": "Model", "tables": [{"name": "Satış", "translatedCaption": "Sales",
                "measures": [{"name": "Toplam Tutar", "translatedCaption": "Total Amount"}, {"name": "Silinecek Ölçü", "translatedCaption": "To be removed"}],
                "columns": [{"name": "Silinecek Sütun", "translatedCaption": "To be removed"}], "hierarchies": [{"name": "Silinecek Hiyerarşi", "translatedCaption": "To be removed"}]}]}},
                "linguisticMetadata": {"content": ozellik, "contentType": "json"}})
            d[p] = json.dumps(j, ensure_ascii=False, indent=2)


# ---- dosyada yapılan ekler: üretecin yazmadığı seyrek nesneler
def ekle(tablo_, tm, bm):
    """TMDL tablo dosyasına metin, BIM tablosuna alan ekler."""
    def f(M, d):
        for p in d:
            if p.endswith(f"/tables/{dosya(tablo_)}.tmdl"):
                bas, kalan = d[p].split("\n\n", 1)
                d[p] = f"{bas}\n\n{tm}\n\n{kalan}"
            elif p.endswith("model.bim"):
                j = json.loads(d[p])
                bm(j["model"], next(t for t in j["model"]["tables"] if t["name"] == tablo_))
                d[p] = json.dumps(j, ensure_ascii=False, indent=2)
    return f


def model_eki(tm_yol, tm, bm):
    def f(M, d):
        for p in list(d):
            if p.endswith("model.tmdl"):
                y = p.replace("model.tmdl", tm_yol)
                d[y] = d.get(y, "") + tm
            elif p.endswith("model.bim"):
                j = json.loads(d[p])
                bm(j["model"])
                d[p] = json.dumps(j, ensure_ascii=False, indent=2)
    return f


def kosede_kal(*x):
    return lambda M: kullan(M, *x)


def _cg_secim(M):
    hesap_ogesi("SELECTEDMEASURE()")(M)
    M.t("Biçim Grubu")["cg"][0]["deps"] = []
    kullan(M, KM)


def _kopru_tablo(M):
    G = tablo("Özet Satır")
    G["cols"] = [kol("Ürün No", "int64"), kol("Satır Sayısı", "int64")]
    M.tables.append(G)
    M.rels.append(dict(f=("Özet Satır", "Ürün No"), t=("Ürün", "Ürün No"), active=True, both=False))
    kullan(M, C("Özet Satır", "Satır Sayısı"))
    M.gri |= {C("Özet Satır", "Ürün No")}


def _alt_say(M, d):
    for p in d:
        if p.endswith("/tables/Özet Satır.tmdl"):
            d[p] = d[p].replace("sourceColumn: Satır Sayısı\n", "sourceColumn: Satır Sayısı\n\n\t\talternateOf\n\t\t\tsummarization: count\n\t\t\tbaseTable: Satış\n")
        elif p.endswith("model.bim"):
            j = json.loads(d[p])
            c = next(c for t in j["model"]["tables"] if t["name"] == "Özet Satır" for c in t["columns"] if c["name"] == "Satır Sayısı")
            c["alternateOf"] = {"summarization": "count", "baseTable": "Satış"}
            d[p] = json.dumps(j, ensure_ascii=False, indent=2)


YENILEME = 'let\n    K = Sql.Database("s", "d"),\n    S = Table.SelectRows(K, each [Köşe] >= RangeStart)\nin\n    S'
_ols_tm = "role Dar\n\tmodelPermission: read\n\n\ttablePermission Gizli Liste\n\t\tmetadataPermission: none\n\n".replace("Gizli Liste", "'Gizli Liste'")


def _ols_tablo(M):
    t = tablo("Gizli Liste")
    t["cols"] = [kol("Kod")]
    M.tables.append(t)
    kullan(M, ("t", "Gizli Liste"))
    M.gri.add(C("Gizli Liste", "Kod"))


# (kural, model kurgusu, dosya değişikliği)
MODEL = [
    ("KPI hedefi", kpi(0), None),
    ("KPI durumu", kpi(1), None),
    ("KPI eğilimi", kpi(3), None),
    ("tablo adı ile sütun arasında boşluk", ayni_adli_sutun("SUM('Satış' [Köşe])", KS), None),
    ("aynı adlı sütun iki tabloda", ayni_adli_sutun("MAX('Ürün'[Köşe])", C("Ürün", "Köşe")), None),
    ("tırnaksız Türkçe tablo adı", ayni_adli_sutun("SUM(Satış[Köşe])", KS), None),
    ("RETURN'e bitişik ölçü", kosede("VAR a = 1 RETURN[Köşe Ölçüsü] + a", KM), None),
    ("VAR adı tablo adıyla aynı", kosede("VAR Ürün = 1 RETURN Ürün + [Köşe Ölçüsü]", KM), None),
    ("tablo adıyla nitelenmiş ölçü", kosede("'Satış'[Köşe Ölçüsü] + 1", KM), None),
    ("metin içindeki // yorum değildir", kosede('IF(TRUE(), "http://x", "") & [Köşe Ölçüsü]', KM), None),
    ("çift tırnak kaçışından sonraki başvuru", kosede('"a ""b"" [Boş Ölçü]" & [Köşe Ölçüsü]', KM), None),
    ("-- yorumundan sonraki satır", kosede("\n1 -- [Boş Ölçü]\n+ [Köşe Ölçüsü]", KM), None),
    ("blok yorumunun ardından başvuru", kosede("/* [Boş Ölçü] */ [Köşe Ölçüsü]", KM), None),
    ("adında ] olan ölçü", lambda M: (M.tables[0]["meas"].append(olc("Pay [%]", "3", [])), olcu_ekle(M, "Kullanan", "[Pay [%]]] * 2", [olcu("Pay [%]")])), None),
    ("adında kesme işareti olan tablo", lambda M: (M.tables.append({**tablo("Mağaza'nın Listesi"), "cols": [kol("Kod"), kol("Boş Kod")]}), olcu_ekle(M, "Kullanan", "MAX('Mağaza''nın Listesi'[Kod])", [C("Mağaza'nın Listesi", "Kod")])), None),
    ("NAMEOF ile anılan ölçü", kosede("IF(NAMEOF([Köşe Ölçüsü]) = \"\", 1, 2)", KM), None),
    ("DISTINCT(tablo) bütün sütunlara bağlıdır", lambda M: (olcu_ekle(M, "Kullanan", "COUNTROWS(DISTINCT('Ürün'))", [C("Ürün", c["name"]) for c in M.t("Ürün")["cols"]])), None),
    ("UNION içindeki tablo", lambda M: (olcu_ekle(M, "Kullanan", "COUNTROWS(UNION('Ürün', 'Ürün'))", [C("Ürün", c["name"]) for c in M.t("Ürün")["cols"]])), None),
    ("düzey adı sütun adından farklı", duzey_adi("Bölüm"), None),
    ("düzey adı başka sütunun adı", duzey_adi("Raf Adı"), None),
    ("görselde olmayan hiyerarşi", kullanilmayan_hiyerarsi, None),
    ("kaynakta adı farklı sütun", kaynak_adi, None),
    ("Power Query: tırnaklı sorgu başvurusu", sorgu('#"Kur Tablosu"'), None),
    ("Power Query: ortak ifade üzerinden", sorgu("Ortak", ("Ortak", 'let A = #"Kur Tablosu" in A')), None),
    ("Power Query: yerel adım tabloyla aynı adda", sorgu_komsu('let\n    #"Bağımsız Liste" = Sql.Database("s", "d"),\n    S = Table.SelectColumns(#"Bağımsız Liste", {"Kod"})\nin\n    S'), None),
    ("Power Query: iç içe let ve kayıt alanı", sorgu_komsu('let\n    a = let #"Bağımsız Liste" = 1, c = [x = {1, 2}, #"Bağımsız Liste" = 3] in c[#"Bağımsız Liste"] + #"Bağımsız Liste",\n    S = Table.SelectColumns(Kaynak, {"Kod"}),\n    Kaynak = Sql.Database("s", "d"){[Schema="dbo", Item="Bağımsız Liste"]}[Data]\nin\n    S'), None),
    ("Power Query: iç let bitince ad yeniden tablonundur", sorgu('let #"Kur Tablosu" = 1 in Table.FromValue(2), {}, "Z"), C = Table.NestedJoin(K, {"Köşe"}, #"Kur Tablosu"'), None),
    ("Power Query: açılan sütun listesi", birlesen_sutun, None),
    ("otomatik tarih tablosunun düzeyi", otomatik_tarih, None),
    ("yalnız sayılan tablonun sütunları", lambda M: (M.tables.append({**tablo("Senaryo"), "cols": [kol("Kod")]}), M.gri.add(C("Senaryo", "Kod")), olcu_ekle(M, "Kullanan", "COUNTROWS('Senaryo')", [("t", "Senaryo")]), beklenen_durum(M, review=[C("Senaryo", "Kod")], used=[("t", "Satış"), ("m", "Satış", "Kullanan")], indirect=[C("Satış", "Tutar")])), None),
    ("silinmiş öğeye başvuran ölçü", kirik_olcu, None),
    ("hesaplanmış sütun zinciri", hesapli_zincir, None),
    ("hesaplanmış sütunda niteliksiz ad", hesapli_ayni_ad, None),
    ("hesaplanmış sütunda ölçü", hesapli_olcu, None),
    ("hesaplanmış tablo, bütün tablodan", hesapli_tablo("FILTER('Ürün', TRUE())", [C("Ürün", "Marka")], [("Marka", "Ürün[Marka]"), ("Ürün No", "Ürün[Ürün No]")], "Marka", gri=[C("Ürün", "Sıra"), C("Ürün", "Ürün No")]), None),
    ("hesaplanmış tablo, SELECTCOLUMNS", hesapli_tablo("SELECTCOLUMNS('Satış', \"A\", 'Satış'[Köşe], \"B\", [Köşe Ölçüsü])", [KS, KM], [("A", "[A]"), ("B", "[B]")], "A"), None),
    ("hesaplanmış tablodan hesaplanmış tablo", tablo_zinciri, None),
    ("hesaplama öğesinin biçim ifadesi", hesap_ogesi("SELECTEDMEASURE()", "IF([Köşe Ölçüsü] > 0, \"0\", \"0.0\")"), None),
    ("hesaplama öğesinde adıyla anılan ölçü", hesap_ogesi('IF(SELECTEDMEASURENAME() = "Köşe Ölçüsü", 1, SELECTEDMEASURE())'), None),
    ("çift yönlü köprü tablo", kopru_cift_yon, None),
    ("üç adımlık süzgeç yolu", uzun_yol, None),
    ("kullanılmayan boyut", cikmaz_dal, None),
    ("tablo adı işlev adıyla aynı", islev_tablo_adi, None),
    ("tarih düzeyi yazımı", tarih_duzeyi, None),
    ("formülün ürettiği sütun", degisken_sutunu, None),
    ("SUMX içinde niteliksiz sütun", niteliksiz_sutun, None),
    ("niteliksiz sütun, yanında tablosu", yakindaki_tablo, None),
    ("yalnız hesaplanmış tablonun saydığı tablo", tablodan_sayilan, None),
    ("ilişkideki kullanılmayan hesaplanmış tablo", iliskili_bos_tablo, None),
    ("çeviri, eş anlamlı ve perspektif kaydı", ceviriler, _ceviri_dosyasi),
    ("anahtar işaretli sütun", tarih_anahtari, None),
    ("perspektifteki öğe kullanım sayılmaz", perspektif, None),
    ("birlikte giden sıralama sütunu", siralama_ile_giden, None),
    ("gizli öğe yine adaydır", gizli, None),
    ("hesaplama grubunda çoklu seçim ifadesi", _cg_secim, ekle("Biçim Grubu", "", lambda m, t: t["calculationGroup"].update(multipleOrEmptySelectionExpression={"expression": "[Köşe Ölçüsü]"}))),
    ("hesaplama grubunda seçim yok biçimi", _cg_secim, ekle("Biçim Grubu", "", lambda m, t: t["calculationGroup"].update(noSelectionExpression={"expression": "SELECTEDMEASURE()", "formatStringDefinition": {"expression": "IF([Köşe Ölçüsü] > 0, \"0\")"}}))),
    ("takvimde ilişkili sütun", kosede_kal(C("Ürün", "Marka"), C("Ürün", "Kategori")), ekle("Ürün", "\tcalendar 'Mali'\n\t\tlineageTag: k-1\n\n\t\tcalendarColumnGroup = year\n\t\t\tprimaryColumn: Kategori\n\t\t\tassociatedColumn: Marka",
        lambda m, t: t.update(calendars=[{"name": "Mali", "calendarColumnGroups": [{"timeUnit": "year", "primaryColumn": "Kategori", "associatedColumns": ["Marka"]}]}]))),
    ("satır sayan toplama sütunu", _kopru_tablo, _alt_say),
    ("artımlı yenileme kaynağı", kosede_kal(KS), ekle("Satış", "\trefreshPolicy\n\t\tpolicyType: basic\n\t\trollingWindowGranularity: year\n\t\trollingWindowPeriods: 3\n\t\tincrementalGranularity: day\n\t\tincrementalPeriods: 10\n\t\tsourceExpression =\n" + "\n".join("\t\t\t\t" + s for s in YENILEME.split("\n")),
        lambda m, t: t.update(refreshPolicy={"policyType": "basic", "rollingWindowGranularity": "year", "rollingWindowPeriods": 3, "incrementalGranularity": "day", "incrementalPeriods": 10, "sourceExpression": YENILEME.split("\n")}))),
    ("artımlı yenileme değişiklik sorgusu", kosede_kal(KS), ekle("Satış", "\trefreshPolicy\n\t\tpolicyType: basic\n\t\tpollingExpression = let S = List.Max(Satış[Köşe]) in S\n\t\tsourceExpression = let K = 1 in K",
        lambda m, t: t.update(refreshPolicy={"policyType": "basic", "pollingExpression": "let S = List.Max(Satış[Köşe]) in S", "sourceExpression": "let K = 1 in K"}))),
    ("dinamik M parametresinin sütunu", kosede_kal(KS), model_eki("expressions.tmdl", 'expression Secim = "A" meta [IsParameterQuery=true, Type="Text"]\n\tlineageTag: e-1\n\tparameterValuesColumn: Satış.Köşe\n\n',
        lambda m: m.setdefault("expressions", []).append({"name": "Secim", "kind": "m", "expression": '"A" meta [IsParameterQuery=true, Type="Text"]', "parameterValuesColumn": {"table": "Satış", "name": "Köşe"}}))),
    ("nesne güvenliğiyle gizlenen tablo", _ols_tablo, model_eki("roles/Dar.tmdl", _ols_tm, lambda m: m.setdefault("roles", []).append({"name": "Dar", "modelPermission": "read", "tablePermissions": [{"name": "Gizli Liste", "metadataPermission": "none"}]}))),
    ("rolde niteliksiz ad kendi tablosunundur", lambda M: (M.t("Ürün")["cols"].append(kol("Köşe")), M.roles.append(dict(name="Dar", perms=[("Ürün", '[Köşe] = "A"', [C("Ürün", "Köşe")])], ols=[]))), None),
]


# ---- rapor
def ek_nesne(ad, deger):
    return lambda M: (goster(M, TT, ek={ad: deger}))


renk = lambda x: [{"properties": {"color": {"solid": {"color": {"expr": alan(x)}}}}}]


def ekte(ad, deger, *x):
    def f(M):
        goster(M, TT, ek={ad: deger})
        M.reports[0]["kok"] += [(y, "ek") for y in x]
    return f


def sayfa(M, ad, durum, tur=None, **k):
    P = dict(name=ad, display=ad.title(), state=durum, filters=[], visuals=[], type=tur, **k)
    M.reports[0]["pages"].append(P)
    return P


def sayfada(durum, tur=None, bagla=None):
    def f(M):
        sayfa(M, "yan", durum, tur, **({"drill": C("Ürün", "Kategori")} if durum == "drill" else {}))
        goster(M, KM, sayfa=1)
        if bagla == "düğme":
            M.reports[0]["pages"][0]["visuals"][0]["ek"] = {"vc:visualLink": [{"properties": {"show": lit("true"), "type": lit("'PageNavigation'"), "navigationSection": lit("'yan'")}}]}
        elif bagla == "ipucu":
            M.reports[0]["pages"][0]["visuals"][0]["tip"] = "yan"
    return f


def ayni_adli_sayfalar(M, sira=("hidden", "normal")):
    for i, durum in enumerate(sira, 1):
        sayfa(M, f"yan{i}", durum)["display"] = "Yan"
        goster(M, KM, sayfa=i)
        M.reports[0]["pages"][i]["visuals"][0]["name"] = "aynı"


def bagi_bozuk(M, d):
    """İki model var, bir raporun hangi modele bağlı olduğu okunamıyor: iki modelde de aday olmamalı."""
    p = next(p for p in d if "R2.Report/definition.pbir" in p)
    d[p] = d[p][:40]


def raporu_kesik(M, d):
    """İkinci rapor yarıda kesik: yalnız onda kullanılan ölçü, bağlı olduğu modelde aday olmamalı."""
    for p in d:
        if "R2.Report" in p and p.endswith(("/visual.json", ".Report/report.json")):
            d[p] = d[p][: len(d[p]) // 2]


def taninmayan_nesne(M, d):
    """Modelde uygulamanın bilmediği ifade taşıyan bir nesne var: orada ne kullanıldığı bilinmez."""
    model_eki("yeni.tmdl", "yeniNesne Kural = [Köşe Ölçüsü]\n\tlineageTag: y-1\n\n", lambda m: m.setdefault("expressions", []).append({"name": "Kural", "kind": "dax", "expression": "[Köşe Ölçüsü]"}))(M, d)


def toplanan(M):
    M.reports[0]["pages"][0]["visuals"].append(gorsel(20, [("a", "Satış", "Köşe")]))
    M.reports[0]["kok"].append((KS, "toplanan sütun"))


def ikinci_rapor(M):
    M.reports.append(rapor_kur(M.ad + " R2", [KM], M.reports[0]["bicim"]))


def rapor_olcusu(suzgecte=False, zincir=False):
    def f(M):
        R = M.reports[0]
        R["ext"].append(dict(name="Pay", table="Satış", expr="DIVIDE([Köşe Ölçüsü], 100)"))
        if zincir:
            R["ext"].append(dict(name="Son Pay", table="Satış", expr="[Pay] + 1"))
        x = ("m", "Satış", "Son Pay" if zincir else "Pay")
        if suzgecte:
            R["pages"][0]["visuals"].append(gorsel(20, [TT], filters=[suz(x)]))
        else:
            R["pages"][0]["visuals"].append(gorsel(20, [x]))
        R["kok"].append((KM, "rapor ölçüsü"))
    return f


def gorsel_hesabi(M):
    M.reports[0]["pages"][0]["visuals"].append(gorsel(20, [TT], vc="[Toplam Tutar] - [Köşe Ölçüsü]"))
    M.reports[0]["kok"].append((KM, "görsel hesaplama"))


def hiyerarsi_nesnesi(M):
    M.t("Ürün")["hier"].append(dict(name="Kırılım", levels=["Marka", "Sıra"]))
    ekte("data", [{"properties": {"x": {"expr": {"Hierarchy": {"Expression": {"SourceRef": {"Entity": "Ürün"}}, "Hierarchy": "Kırılım"}}}}}], C("Ürün", "Marka"), C("Ürün", "Sıra"))(M)


def yer_imi_grubu(M, d):
    """Yer imi bir grubun içinde: eski biçimde children, PBIR'de yalnız dizin değişir."""
    for p in d:
        if p.endswith("report.json") and "/definition/" not in p:
            j = json.loads(d[p])
            c = json.loads(j["config"])
            c["bookmarks"] = [{"displayName": "Grup", "name": "g1", "children": c["bookmarks"]}]
            j["config"] = json.dumps(c, ensure_ascii=False)
            d[p] = json.dumps(j, ensure_ascii=False)
        elif p.endswith("bookmarks.json"):
            d[p] = json.dumps({"items": [{"name": "g1", "displayName": "Grup", "children": ["Bookmark1"]}]})


def _yer_imi(M):
    M.reports[0]["bm"].append(dict(name="Bookmark1", display="A", x=KS))
    M.reports[0]["kok"].append((KS, "yer imi"))


def yalniz_dizge(M, d):
    """Eski görselde yalnız "Tablo.Ad" metni var (prototypeQuery yok). PBIR'de karşılığı olmadığından aynı kalır."""
    for p in d:
        if p.endswith("report.json") and "/definition/" not in p:
            j = json.loads(d[p])
            for v in j["sections"][0]["visualContainers"]:
                c = json.loads(v["config"])
                c["singleVisual"].pop("prototypeQuery", None)
                v["config"] = json.dumps(c, ensure_ascii=False)
            d[p] = json.dumps(j, ensure_ascii=False)


def gomulu_alan(ad, deger):
    """Eski biçimde alan yalnız gömülü query/dataTransforms metninde; PBIR'de görselin nesnesinde."""
    def f(M, d):
        for p in d:
            if p.endswith("report.json") and "/definition/" not in p:
                j = json.loads(d[p])
                j["sections"][0]["visualContainers"][0][ad] = json.dumps(deger, ensure_ascii=False)
                d[p] = json.dumps(j, ensure_ascii=False)
            elif p.endswith("/v1/visual.json"):
                j = json.loads(d[p])
                j["visual"]["objects"]["ek"] = [{"properties": deger}]
                d[p] = json.dumps(j, ensure_ascii=False)
    return f


def pods(M, d):
    """Detaya inme alanı eski biçimde yalnız pods'ta, PBIR'de pageBinding'de."""
    for p in d:
        if p.endswith("report.json") and "/definition/" not in p:
            j = json.loads(d[p])
            j["pods"] = [{"name": "P1", "boundSection": "sayfa1", "parameters": json.dumps([{"name": "a", "boundFilter": "F", "fieldExpr": alan(KS)}], ensure_ascii=False)}]
            d[p] = json.dumps(j, ensure_ascii=False)
        elif p.endswith("/pages/sayfa1/page.json"):
            j = json.loads(d[p])
            j["pageBinding"] = {"name": "Pod", "type": "Drillthrough", "parameters": [{"name": "P", "boundFilter": "F", "fieldExpr": alan(KS)}]}
            d[p] = json.dumps(j, ensure_ascii=False)


def ayni_adli_rapor_olcusu(M):
    """Rapor, modeldeki ölçünün adıyla başka formül tanımlıyor: hangisinin geçerli olduğu bilinmez, ikisi de durmalı."""
    R = M.reports[0]
    R["ext"].append(dict(name="Köşe Ölçüsü", table="Satış", expr="[Toplam Tutar] * 2"))
    R["pages"][0]["visuals"].append(gorsel(20, [KM]))
    R["kok"].append((KM, "aynı adlı rapor ölçüsü"))


def rapor_ayari(M, d):
    for p in d:
        if p.endswith("definition/report.json"):
            j = json.loads(d[p])
            j["objects"]["ek"] = renk(KM)
            d[p] = json.dumps(j, ensure_ascii=False)
        elif p.endswith("report.json"):
            j = json.loads(d[p])
            c = json.loads(j["config"])
            c["objects"] = {"ek": renk(KM)}
            j["config"] = json.dumps(c, ensure_ascii=False)
            d[p] = json.dumps(j, ensure_ascii=False)


def kok(*x):
    return lambda M: M.reports[0]["kok"].extend((y, "dosyada") for y in x)


GRUP = {"GroupRef": {"Expression": {"SourceRef": {"Entity": "Satış"}}, "Property": "Köşe", "GroupedColumns": []}}
YALIN_VARY = {"PropertyVariationSource": {"Expression": {"SourceRef": {"Entity": "Satış"}}, "Name": "Variation", "Property": "Köşe"}}
YANLIS_TUR = {"Column": {"Expression": {"SourceRef": {"Entity": "Satış"}}, "Property": "Köşe Ölçüsü"}}
VARY = {"HierarchyLevel": {"Expression": {"Hierarchy": {"Expression": {"PropertyVariationSource": {"Expression": {"SourceRef": {"Entity": "Satış"}}, "Name": "Variation", "Property": "Köşe"}}, "Hierarchy": "Date Hierarchy"}}, "Level": "Year"}}
RAPOR = [
    ("toplanan sütun (Aggregation)", toplanan, None),
    ("gruplanmış alan (GroupRef)", ekte("data", [{"properties": {"x": {"expr": GRUP}}}], KS), None),
    ("otomatik tarih düzeyi (PropertyVariationSource)", ekte("data", [{"properties": {"x": {"expr": VARY}}}], KS), None),
    ("otomatik tarih alanı, düzeysiz", ekte("data", [{"properties": {"x": {"expr": YALIN_VARY}}}], KS), None),
    ("ölçü, sütun diye yazılmış", ekte("data", [{"properties": {"x": {"expr": YANLIS_TUR}}}], KM), None),
    ("modeldeki ölçüyle aynı adlı rapor ölçüsü", ayni_adli_rapor_olcusu, None),
    ("yalnız rapor ayarlarında geçen ölçü", kok(KM), rapor_ayari),
    ("hiyerarşinin kendisi", hiyerarsi_nesnesi, None),
    ("alt başlık", ekte("vc:subTitle", [{"properties": {"show": lit("true"), "text": {"expr": alan(KM)}}}], KM), None),
    ("arka plan rengi", ekte("vc:background", renk(KM), KM), None),
    ("hata çubuğu, etiket ve eksen sınırı", ekte("valueAxis", [{"properties": {"start": {"expr": alan(KM)}, "end": {"expr": alan(olcu("Boş Ölçü"))}}}], KM, olcu("Boş Ölçü")), None),
    ("görsel hesaplama", gorsel_hesabi, None),
    ("gizli sayfa", durumla(sayfada("hidden"), review=[KM]), None),
    ("gizli sayfa, düğmeyle açılır", durumla(sayfada("hidden", bagla="düğme"), used=[KM]), None),
    ("araç ipucu sayfası", durumla(sayfada("tooltip", "Tooltip", "ipucu"), used=[KM]), None),
    ("gizli sayfa, görselin ipucu", durumla(sayfada("hidden", bagla="ipucu"), used=[KM]), None),
    ("detaya inme sayfasındaki görsel", durumla(sayfada("drill", "Drillthrough"), used=[KM]), None),
    ("aynı adlı biri gizli iki sayfa", durumla(ayni_adli_sayfalar, used=[KM]), None),
    ("aynı adlı iki sayfa, gizlisi sonra", durumla(lambda M: ayni_adli_sayfalar(M, ("normal", "hidden")), used=[KM]), None),
    ("ikinci raporda kullanılan ölçü", ikinci_rapor, None),
    ("rapor ölçüsü", rapor_olcusu(), None),
    ("rapor ölçüsü yalnız süzgeçte", rapor_olcusu(suzgecte=True), None),
    ("rapor ölçüsü zinciri", rapor_olcusu(zincir=True), None),
    ("gruplanmış yer imi", durumla(_yer_imi, review=[KS]), yer_imi_grubu),
    ("sorgusuz eski görsel", lambda M: goster(M, KM, KS), yalniz_dizge),
    ("gömülü sorgu metni", kok(KS), gomulu_alan("query", {"Commands": [{"SemanticQueryDataShapeCommand": {"Query": {"Version": 2, "From": [{"Name": "s", "Entity": "Satış"}], "Select": [alan(KS, "s")]}}}]})),
    ("gömülü görünüm dönüşümü", kok(KM), gomulu_alan("dataTransforms", {"selects": [{"expr": alan(KM)}]})),
    ("detaya inme alanı yalnız bağlantıda", kok(KS), pods),
]


uret_agir = ("iki model, birinin raporu kesik",)  # öteki modelde aday olabilir: yalnız ağır yanlış sorulur
HASARLI = [("iki model, bağı okunamayan rapor", 2, bagi_bozuk), (uret_agir[0], 2, raporu_kesik), ("tanınmayan nesne türü", 1, taninmayan_nesne)]


def ornekler():
    """[(konu, modeller, dosyalar, hasarlı mı)] — her kural iki kez: TMDL + PBIR, BIM + eski rapor."""
    i = 0
    for konu, kur, degistir in MODEL + RAPOR:
        for bicim, rapor in (("tmdl", "pbir"), ("bim", "eski")):
            i += 1
            M = temel(f"Kural {i}")
            M.zorla_kullan = []
            for R in M.reports:
                R["bicim"] = rapor
            kur(M)
            f = paketle(None, M, bicim)
            if degistir:
                f = degistir(M, f) or f
            if "çoklu seçim" in konu or "seçim yok biçimi" in konu:
                p = next((p for p in f if p.endswith("Biçim Grubu.tmdl")), None)
                if p:
                    ek = "\t\tmultipleOrEmptySelectionExpression = [Köşe Ölçüsü]\n\n" if "çoklu" in konu else "\t\tnoSelectionExpression = SELECTEDMEASURE()\n\n\t\t\tformatStringDefinition = IF([Köşe Ölçüsü] > 0, \"0\")\n\n"
                    f[p] = f[p].replace("\t\tprecedence: 10\n\n", "\t\tprecedence: 10\n\n" + ek)
            yield f"{konu} ({bicim}, {'PBIR' if rapor == 'pbir' else 'eski rapor'})", [M], f, False
    for (konu, sayi, degistir), (bicim, rapor) in itertools.product(HASARLI, (("tmdl", "pbir"), ("bim", "eski"))):
        i += 1
        Ms = [temel(f"Kural {i} {x}") for x in ("A", "B")[:sayi]]
        if sayi == 2:
            ikinci_rapor(Ms[0])
        for M in Ms:
            M.zorla_kullan = []
            for R in M.reports:
                R["bicim"] = rapor
        f = {y: x for M in Ms for y, x in paketle(None, M, bicim).items()}
        degistir(Ms[0], f)
        yield konu if konu in uret_agir else f"{konu} ({bicim}, {rapor})", Ms, f, True
