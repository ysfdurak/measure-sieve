#!/usr/bin/env python3
"""Altın soru üreteci. altin.json'da modellerin kendisi durmaz: hangi kurucunun kaç numaralı modeli olduğu, dosyaların ve doğru listenin izi (sha256) durur.
Model her koşuda buradan yeniden kurulur; kurucu değişirse iz tutmaz ve PR özetinde "girdisi" ya da "beklenen değeri değişti" yazar.

  python3 -B uret.py                       altin.json'u yeniden yazar
  python3 -B uret.py --denetle             altin.json üreteçle aynı mı (CI); değilse çıkış 1
  python3 -B uret.py --tohum 7 --cikti x   taze soru seti ("defterden" kümesi aynı kalır)
  python3 -B uret.py --yaz zor-012 klasör  bir sorunun modelini diske yazar (elle bakmak için)
"""
import argparse
import hashlib
import json
import sys
from functools import lru_cache
from pathlib import Path

import defter
import envanter
import hesap
import model
import model2

BURASI = Path(__file__).resolve().parent
# (küme, kurucu, numaralar, hasarlı mı). Hasarlı: okunamayan yer var, hiç aday beklenmez ve hasar söylenmeli.
# "bilinen" kurucusundan yalnız PR 61'de kapanan iki tür alınır; satır sonunda kesik dosya kesildiğini belli etmez (BENI-OKU.md, sorulmayanlar).
PLAN = [
    ("gundelik", "gundelik", range(90), False),
    ("gundelik", "gundelik2", range(75), False),
    ("zor", "zor", [i for i in range(140) if i < 72 or i >= 132], False),
    ("zor", "zor2", range(45), False),
    ("zor", "refrol", range(8), False),
    ("bozuk", "bozuk", range(40), True),
    ("bozuk", "bozuk2", range(2 * len(model2.BOZ2)), True),
    ("bozuk", "bilinen", [i for i in range(16) if i % 4 in (0, 1)], True),
]
SAGLAM = dict(liste=dict(yanlisAday="", yanlisTablo="", kacanAday="", eksikOge="", gereksizUyari="", kirikBasvuru="", durumAdi=""), betik=dict(yanlisSilinen="", kirilan="", taninmayan="", silinmeyen="", sira="", elleKirilan=""),
              kopya=dict(yanlisKaldirilan="", bozulan="", dogrulama="tamam"))
HASARLI = dict(liste=dict(yanlisAday="", yanlisTablo="", aday=""), hasar="söylendi", betik=dict(yanlisSilinen="", silinen=""), kopya=dict(yanlisKaldirilan="", kaldirilan=""))
# Bozuk ama uygulama aday verse de olur; yalnız kullanılana dokunup dokunmadığı sorulur. bag-bozuk: raporun bağlantısı bozuk ama yüklenen tek model var.
# sonsuz-kesik-*: hiçbir dosyası satır sonuyla bitmeyen modelde rol ya da ifade tam bir sözcükte kesilmiş; sağlamından ayırt edilemez.
YALNIZ_AGIR = ("bag-bozuk", "sonsuz-kesik-rol", "sonsuz-kesik-ifade", *envanter.uret_agir)
GORULUR = dict(liste=dict(yanlisAday="", yanlisTablo=""), betik=dict(yanlisSilinen=""), kopya=dict(yanlisKaldirilan=""))
BOZ = [["\tcolumn Tutar\n", "\tcolumn Tutarsız\n"], ['"name": "Tutar"', '"name": "Tutarsız"'], ['"name":"Tutar"', '"name":"Tutarsız"']]  # defterden örneklerinde kopya bilerek böyle bozulur
MCP_TAM = ("darKirilan", "darEksik", "darKapsam", "secilen", "darKopya", "kopya")
MCP_HASARLI = dict(silinen="", aday="")
MCP = dict(darKirilan="", darEksik="", secilen="", darKopya="", darKapsam="", kopya="", yanlisAday="", kacanAday="", eksikOge="", yanlisSilinen="", kirilan="", dilFarki="")
ADLAR = dict(liste="", betik="", kopya="", mcp="", yanlisAday="kullanılana 'kullanılmıyor' denen", yanlisTablo="kullanılan tabloya 'kullanılmıyor' denen", kacanAday="kullanılmadığı söylenmeyen", eksikOge="listede olmayan",
             gereksizUyari="gereksiz okunamadı uyarısı", kirikBasvuru="kırık başvuru listesi", durumAdi="durum adı", darKopya="dar kapsamda kopya", aday="okunamayan modelde verilen aday", hasar="okunamayan yer", yanlisSilinen="betiğin sildiği kullanılan öğe", silinen="okunamayan modelde silinen", kirilan="silince bozulan formül",
             taninmayan="tanınmayan betik satırı", silinmeyen="betikte olmayan aday", sira="betikte silme sırası", elleKirilan="elle seçimde bozulan formül", yanlisKaldirilan="kopyadan çıkarılan kullanılan öğe", kaldirilan="okunamayan modelde kopyadan çıkarılan", bozulan="kopyada bozulan yer",
             dogrulama="kopya doğrulaması", secilen="adıyla istenen öğeler", darKirilan="dar kapsamda bozulan formül", darEksik="dar kapsamda planda olmayan aday", darKapsam="kapsam dışı silinen", dilFarki="Türkçe ve İngilizce farkı", dogru="doğru listenin izi", bozukKopya="bilerek bozulan kopya", gizli="maskelenmiş metin", hucre="Excel hücresi")
# Bu alanlardan biri yanlışsa kırmızı: gerekçeyle geçilemez, iki sürümde de yanlış olması da yetmez (bilinen.json "acik"ta yazmıyorsa)
AGIR = ["yanlisAday", "yanlisTablo", "yanlisSilinen", "yanlisKaldirilan"]
METIN = [  # hata defterindeki çıktı hataları: gizli bilgi ve Excel'e yapıştırma
    ("bağlantı parolası maskelenir", "hata-defteri.md:5657", dict(gizli="Server=s;Uid=u;pwd=Gizli12345;"), dict(gizli="Server=s;Uid=u;pwd=***;")),
    ("adresteki anahtar maskelenir", "hata-defteri.md:5668", dict(gizli="https://api.ornek.com/v1?apikey=Abc123Def456"), dict(gizli="https://api.ornek.com/v1?apikey=***")),
    ("tablo anahtarı gizli bilgi değildir", "hata-defteri.md:2314", dict(gizli="CustomerKey = DateKey"), dict(gizli="CustomerKey = DateKey")),
    ("tırnakla başlayan formül", "hata-defteri.md:2270", dict(hucre='"Bölge: " & [Ad]'), dict(hucre='"""Bölge: "" & [Ad]"')),
    ("yorumla başlayan çok satırlı formül", "hata-defteri.md:2270", dict(hucre="// not\nSUM(T[a])"), dict(hucre='"// not\nSUM(T[a])"')),
    ("eşittirle başlayan metin formül olmaz", "hata-defteri.md:2270", dict(hucre="=1+1"), dict(hucre="'=1+1")),
]


@lru_cache(None)
def _defter():
    return list(defter.ornekler())


@lru_cache(None)
def _envanter():
    return list(envanter.ornekler())


def kur(kurucu, no, tohum=0):
    """(tür, dosyalar, [Model]) — aynı üçlü her zaman aynı modeli verir."""
    if kurucu == "defter":
        konu, _, M, dosyalar, _ = _defter()[no]
        return konu, dosyalar, [M]
    if kurucu == "envanter":
        konu, Ms, dosyalar, _ = _envanter()[no]
        return konu, dosyalar, Ms
    model.TOHUM = model2.TOHUM = model2.U.TOHUM = tohum
    k = {
        "gundelik": lambda: model.gundelik(no)[0],
        "gundelik2": lambda: model2.gundelik2(no)[0],
        "zor": lambda: model.zor(no),
        "zor2": lambda: model2.zor2(no),
        "refrol": lambda: model2.refrol(no),
        "bozuk": lambda: model.bozuk(no, model.BOZ),
        "bozuk2": lambda: model2.bozuk2(no),
        "bilinen": lambda: model.bozuk(no, model.BILINEN, "bilinen", 30000),
    }[kurucu]()
    for M in k["kurulus"]:
        M.yalniz_olcu = k["tur"].startswith(("sonsatir", "sonsuz")) and "kesik" not in k["tur"]
    return k["tur"], k["files"], k["kurulus"]


def iz(x):
    return hashlib.sha256(json.dumps(x, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def dogrular(Ms):
    return [dict(model=M.ad, durumlar=getattr(M, "durumlar", {}), kirik=getattr(M, "kirik", []), gitmeli=getattr(M, "gitmeli", []), kalmali=getattr(M, "kalmali", []), durum=d, dep=dep, kaynak={t["name"]: {(c.get("src") or c["name"]): c["name"] for c in t["cols"]} for t in M.tables},
                 # hesaplanmış tablonun sütunu tek başına silinemez
                 silinemez={f"c|{t['name']}|{c['name']}" for t in M.tables if t["part"] in ("calculated", "cg") for c in t["cols"] if not c["expr"]})
            for M in Ms for d, dep in [hesap.gercek(M)]]


def soru_seti(tohum):
    sorular, sayac = [], {}
    dagitik = {konu for konu, *_ in defter.YAZIM}  # olağan dışı dosya düzeninde uygulama kopya vermez

    def ekle(kume, konu, girdi, beklenen, **k):
        sayac[kume] = sayac.get(kume, 0) + 1
        sorular.append(dict(id=f"{kume}-{sayac[kume]:03d}", kume=kume, konu=konu, tur="metin" if "gizli" in girdi or "hucre" in girdi else "model", **k, girdi=girdi, beklenen=beklenen))

    def modelli(kume, kurucu, no, hasarli, **k):
        tur, dosyalar, Ms = kur(kurucu, no, tohum)
        n = sayac.get(kume, 0)
        # Taze sorular son sürüm etiketiyle yarışır; satır sonsuz dosyada bilerek daha temkinli davranılıyor (bilinen.json "acik"), geriye gidiş sayılmaz
        temkin = tohum and not hasarli and tur.startswith(("tek-", "sonsuz", "sonsatir"))
        mcp = not temkin and n % 6 == 0 and (not hasarli or tur not in YALNIZ_AGIR) and "DataModelSchema" not in dosyalar  # pbit zip ister; MCP klasörle sorulur
        b = {**(GORULUR if temkin or tur in YALNIZ_AGIR else HASARLI if hasarli else SAGLAM), "dogru": iz([(d["model"], d["durum"]) for d in dogrular(Ms)])}
        tam = mcp and not hasarli and (kurucu in ("envanter", "defter") or n % 18 == 0)  # dar kapsam ve diske yazılan kopya: küçük modellerde hep, büyüklerin üçte birinde
        ek = dict(boz=True) if kurucu == "defter" and not hasarli and tur not in dagitik else {}  # doğrulama bozuk kopyayı yakalar mı (hata-defteri.md:2248)
        if ek:
            b["bozukKopya"] = "yakalandı"
        ekle(kume, tur, dict(kurucu=kurucu, no=no, tohum=tohum, hasarli=hasarli, mcp=mcp, **({"tam": True} if tam else {}), **ek, iz=iz(dosyalar)), {**b, "mcp": MCP_HASARLI if hasarli else {k: v for k, v in MCP.items() if tam or k not in MCP_TAM}} if mcp else b, **k)

    for kume, kurucu, numaralar, hasarli in PLAN:
        for no in numaralar:
            modelli(kume, kurucu, no, hasarli)
    for no, (_, kayit, _, _, hasarli) in enumerate(_defter()):
        modelli("defterden", "defter", no, hasarli, defter=kayit)
    for no, (*_, hasarli) in enumerate(_envanter()):
        modelli("envanter", "envanter", no, hasarli)
    if tohum:  # "defterden" her tohumda aynıdır: yazılı açığı haftalık koşu yeniden bildirmesin
        acik = {x["soru"] for x in json.loads((BURASI / "bilinen.json").read_text(encoding="utf-8"))["acik"]}
        sorular = [s for s in sorular if s["kume"] not in ("defterden", "envanter") or s["id"] not in acik]
    for konu, kayit, girdi, beklenen in METIN:
        ekle("defterden", konu, girdi, beklenen, defter=kayit)
    return sorular


def yaz(tohum, sorular):
    satir = ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in sorular)
    return f'{{"tohum":{tohum},"agir":{json.dumps(AGIR)},"adlar":{json.dumps(ADLAR, ensure_ascii=False)},"sorular":[\n{satir}\n]}}\n'


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--tohum", default=0, type=int)
    p.add_argument("--cikti", default=BURASI / "altin.json", type=Path)
    p.add_argument("--denetle", action="store_true")
    p.add_argument("--yaz", nargs=2, metavar=("SORU", "KLASOR"))
    a = p.parse_args()
    if a.yaz:
        g = next(s for s in json.loads(a.cikti.read_text(encoding="utf-8"))["sorular"] if s["id"] == a.yaz[0])["girdi"]
        for yol, metin in kur(g["kurucu"], g["no"], g["tohum"])[1].items():
            hedef = Path(a.yaz[1]) / yol
            hedef.parent.mkdir(parents=True, exist_ok=True)
            hedef.write_bytes(metin.encode() if isinstance(metin, str) else metin["u16"].encode("utf-16-le"))
        sys.exit()
    metin = yaz(a.tohum, soru_seti(a.tohum))
    if a.denetle:
        ayni = a.cikti.read_text(encoding="utf-8") == metin
        print("altin.json üreteçle aynı." if ayni else "altin.json üretecin çıktısından farklı: elle değiştirilmiş ya da yeniden üretilmemiş (python3 -B uret.py).")
        sys.exit(0 if ayni else 1)
    a.cikti.write_text(metin, encoding="utf-8")
    print(f"{a.cikti}: {metin.count(chr(10)) - 2} soru, {len(metin.encode()) // 1024} KB")
