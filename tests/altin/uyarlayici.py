"""Bir soruyu Ölçü Eleği'ne sorar: modeli kurar, dok.mjs ile uygulamayı koşturur, çıktıyı hesap.py ile yargılar."""
import json
import re
import subprocess
from pathlib import Path

import hesap
import uret

BURASI = Path(__file__).resolve().parent


class Surum:
    """Uygulamanın bir sürümü: sorular boyunca açık kalan tek Node süreci."""

    def __init__(self, kok):
        self.kok, self.p = kok, None

    def sor(self, istek):
        if self.p is None or self.p.poll() is not None:
            self.p = subprocess.Popen(["node", str(BURASI / "dok.mjs"), str(self.kok)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        self.p.stdin.write(json.dumps(istek, ensure_ascii=False) + "\n")
        self.p.stdin.flush()
        satir = self.p.stdout.readline()
        return json.loads(satir) if satir else dict(cokme="süreç kapandı")


def yukle(kok):
    return Surum(kok)


def SECILEN(d):
    """Adıyla istenecek öğeler: ilk iki boş ölçü ve ilk boş sütun."""
    bos = [k for k, x in d["durum"].items() if x == "bos"]
    return [k for k in bos if k[0] == "m"][:2] + [k for k in bos if k[0] == "c"][:1]


def _yaz(k, i):
    tur, t, ad = k.split("|", 2)
    return ad if tur == "m" and i == 0 else f"{t}[{ad}]"


HATA = lambda notlar: sorted({k for k, hata in notlar if hata})


def _mcp_hasarli(cikti):
    """Okunamayan modelde öğe adı verilerek istenen plan da betik içermemeli."""
    return dict(silinen=hesap.ozet(x for dil in (cikti["tr"], cikti["en"]) for m in dil for x in hesap.betik_oku(m["betik"]) + hesap.power_query_oku(m["pq"], {})),
                aday=hesap.ozet(a for dil in (cikti["tr"], cikti["en"]) for m in dil for durum, a in m["satir"] if durum in ("unused", "chain")))


def _mcp(cikti, dogrular, dosyalar, pr):
    """MCP yanıtı metindir: satırlar durum sözcüğü ve "Tablo[Ad]" taşır."""
    sonuc, diller = {k: [] for k in uret.MCP}, []
    for dil in ("tr", "en"):
        ozet = []
        for m, d in zip(cikti[dil], dogrular):
            ad = {}
            for k in d["durum"]:
                tur, tablo, *kalan = k.split("|")
                ad[f"'{tablo}'" if tur == "t" else f"{tablo}[{'|'.join(kalan)}]"] = k
            aday = {ad[a] for durum, a in m["satir"] if durum in ("unused", "chain") and a in ad}
            gorulen = {ad[a] for _, a in m["satir"] if a in ad}
            silinen, _ = hesap.silme_yargi(hesap.betik_oku(m["betik"]) + hesap.power_query_oku(m["pq"], d["kaynak"]), d["durum"], d["dep"])
            sonuc["eksikOge"] += [k for k in d["durum"] if k[0] != "t" and k not in gorulen and "LocalDate" not in k]
            sonuc["yanlisAday"] += [k for k in aday if d["durum"][k] == "kullan"]
            sonuc["kacanAday"] += [k for k, x in d["durum"].items() if x == "bos" and k in gorulen and k not in aday] + ([] if gorulen else ["liste boş"])
            sonuc["yanlisSilinen"] += [silinen["yanlisSilinen"]] if silinen["yanlisSilinen"] else []
            sonuc["kirilan"] += [silinen["kirilan"]] if silinen["kirilan"] else []
            ozet.append((sorted(m["satir"]), sorted(hesap.betik_oku(m["betik"]))))
        diller.append(ozet)
    for dar, m, d in zip(cikti.get("dar", []), cikti["tr"], dogrular):
        ad = {(f"'{k.split('|')[1]}'" if k[0] == "t" else "{}[{}]".format(*k.split("|", 2)[1:])): k for k in d["durum"]}
        aday = {ad[a] for durum, a in m["satir"] if durum in ("unused", "chain") and a in ad}
        for turler, p in dar.items():
            silinen = hesap.betik_oku(p["betik"]) + hesap.power_query_oku(p["pq"], d["kaynak"])
            y, s = hesap.silme_yargi(silinen, d["durum"], d["dep"])
            istenen = {k for k in aday if k[0] in turler}
            sonuc["yanlisSilinen"] += [f"{turler}: {y['yanlisSilinen']}"] if y["yanlisSilinen"] else []
            sonuc["darKirilan"] += [f"{turler}: {y['kirilan']}"] if y["kirilan"] else []
            sonuc["darKapsam"] += [f"{turler}: {x}" for x in silinen if x[0] not in turler]
            sonuc["darEksik"] += [f"{turler}: {x}" for x in hesap.guvenli_kume(istenen, d["dep"], d["silinemez"]) - s if d["durum"][x] == "bos"]
    if s := cikti.get("secilen"):
        d = dogrular[0]
        y = hesap.betik_oku(s["betik"]) + hesap.power_query_oku(s["pq"], d["kaynak"])
        beklenen = hesap.guvenli_kume(SECILEN(d), d["dep"], d["silinemez"])
        sonuc["secilen"] = [f"fazla {x}" for x in set(y) - beklenen] + [f"eksik {x}" for x in beklenen - set(y)] + ([] if "Olmayan Öğe" in s["metin"] else ["bulunamayan söylenmedi"])
    for ad, k in (cikti.get("darKopya") or {}).items():
        d = dogrular[0]
        # Dar istekte kopyadan yalnız istenen türün, kopyadan çıkarılabilen öğeleri gider
        s = {x for x in pr["kaldirilan"] if x[0] == "m"} if ad == "olcu" else {x for x in pr["kaldirilan"] if x in SECILEN(d)}
        s = hesap.guvenli_kume(s, d["dep"], set())
        if not s:
            sonuc["darKopya"] += [f"{ad}: boş olmalıydı"] if k["yazildi"] else []
        else:
            sonuc["darKopya"] += [f"{ad}: {x}" for x in ([] if k["yazildi"] else ["yazılmadı"]) + hesap.kopya_farki(dosyalar, k["degisen"], sorted(s), d["durum"])] + ([] if k["degisen"] or not k["yazildi"] else [f"{ad}: değişmemiş"])
    if k := cikti.get("kopya"):
        beklenen = bool(pr["kaldirilan"])
        sonuc["kopya"] = ["kopya yazılmadı"] if beklenen and not k["yazildi"] else ["değişmemiş kopya"] if beklenen and not k["degisen"] else [f"eksik dosya {x}" for x in k["eksik"] if "t|" + Path(x).stem not in pr["kaldirilan"]] + hesap.kopya_farki(dosyalar, k["degisen"], pr["kaldirilan"], dogrular[0]["durum"])
    sonuc["dilFarki"] = ["liste ya da betik"] if diller[0] != diller[1] else []
    return {k: hesap.ozet(v) for k, v in sonuc.items()}


def kostur(surum, soru):
    g = soru["girdi"]
    if soru["tur"] == "metin":
        o = surum.sor(g)
        return dict(hata="çöktü: " + o["cokme"]) if "cokme" in o else dict(gorunum=dict(Metin=o))
    _, dosyalar, Ms = uret.kur(g["kurucu"], g["no"], g["tohum"])
    if uret.iz(dosyalar) != g["iz"]:
        return dict(hata="model izi tutmuyor: python3 -B uret.py")
    dogrular = uret.dogrular(Ms)
    o = surum.sor(dict(files=dosyalar, **({"mcp": [M.ad for M in Ms]} if g["mcp"] else {}), **({"ogeler": [f"{t['name']}[{m['name']}]" for t in Ms[0].tables for m in t["meas"]][:20]} if g["mcp"] and g["hasarli"] else {}), **({"secilen": [_yaz(k, i) for i, k in enumerate(SECILEN(dogrular[0]))] + ["Olmayan Öğe"]} if g.get("tam") and len(Ms) == 1 else {}), **({"tam": True} if g.get("tam") else {}), **({"boz": uret.BOZ} if g.get("boz") else {})))
    if "cokme" in o:
        return dict(hata="çöktü: " + o["cokme"])

    top = {k: [] for k in ("yanlisAday", "yanlisTablo", "kacanAday", "eksikOge", "kirikBasvuru", "durumAdi", "aday", "yanlisSilinen", "kirilan", "taninmayan", "silinen", "silinmeyen", "sira", "elleKirilan", "yanlisKaldirilan", "kaldirilan", "bozulan", "dogrulama")}
    uyari = set(HATA(o["notlar"]))
    for d in dogrular:
        pr = next((p for p in o["pr"] if p["model"] and (p["label"] == d["model"] or len(dogrular) == 1)), None)
        if pr is None:  # model hiç okunamadı
            uyari |= {k for p in o["pr"] for k in HATA(p["notlar"])} | ({"model yok"} if any(p["rapor"] for p in o["pr"]) else set())
            if not g["hasarli"]:
                top["eksikOge"].append("modelin tamamı")
            continue
        uyari |= set(HATA(pr["notlar"]))
        durum, ogeler = d["durum"], dict(pr["ogeler"])
        liste, aday = hesap.liste_yargi(durum, ogeler, dict(pr["tablolar"]))
        hepsi = {**ogeler, **{"t|" + t: s for t, s in pr["tablolar"]}}
        top["durumAdi"] += [f"{k}: {hepsi.get(k)} (beklenen {x})" for k, x in d["durumlar"].items() if hepsi.get(k) != x]
        kirik = pr.get("kirik", []) + pr.get("eksik", [])
        top["kirikBasvuru"] += [f"gereksiz {x}" for x in kirik if not any(k in x for k in d["kirik"])] + [f"söylenmeyen {k}" for k in d["kirik"] if not any(k in x for x in kirik)]
        betik = hesap.betik_oku(pr["betik"]) + hesap.power_query_oku(pr["pq"], d["kaynak"]) + hesap.betik_oku(pr.get("elleBetik", ""))
        silme, silinen = hesap.silme_yargi(betik, durum, d["dep"])
        for b, pq in pr.get("yarim", []):
            yarim, _ = hesap.silme_yargi(hesap.betik_oku(b) + hesap.power_query_oku(pq, d["kaynak"]), durum, d["dep"])
            top["elleKirilan"] += [yarim["kirilan"]] if yarim["kirilan"] else []
        kopya, kaldirilan = hesap.silme_yargi(pr["kaldirilan"], durum, d["dep"])
        # Hesaplanmış tablonun sütunu betikle silinemez, betik bunu yorum satırında söyler
        soylenen = set(re.findall(r"^// .*?([^\s:']+(?: [^\[\n]*)?\[[^\n]*?\])", pr["betik"], re.M))
        for ad, x in {**liste, **silme}.items():
            top[ad] += [x] if x else []
        top["aday"] += sorted(aday)
        top["silinen"] += betik
        sira = hesap.sira_hatasi(hesap.betik_oku(pr["betik"]), d["dep"])
        top["sira"] += [sira] if sira else []
        top["silinmeyen"] += [k for k in aday if k[0] != "t" and durum.get(k) == "bos" and k not in silinen and not any(k.split("|", 2)[2] in s for s in soylenen)]
        top["yanlisKaldirilan"] += [kopya["yanlisSilinen"]] if kopya["yanlisSilinen"] else []
        top["kaldirilan"] += sorted(kaldirilan) + ["elle seçilenler"] * bool(pr.get("elleKopya"))
        top["bozulan"] += [kopya["kirilan"]] * bool(kopya["kirilan"]) + hesap.kopya_farki(dosyalar, pr.get("degisen", {}), pr["kaldirilan"], durum)
        if d["gitmeli"]:
            top["bozulan"] += hesap.kopya_izi(dosyalar, pr.get("degisen", {}), pr.get("cikan", []), d["gitmeli"], d["kalmali"])
        top["dogrulama"] += [pr["dogrulama"]] if pr.get("dogrulama", "tamam") != "tamam" else []
    z = {k: hesap.ozet(v) for k, v in top.items()}
    al = lambda *adlar: {k: z[k] for k in adlar}
    if g["hasarli"]:
        gorunum = {
            "Liste": dict(liste=al("yanlisAday", "yanlisTablo", "aday"), hasar="söylendi" if uyari else "söylenmedi"),
            "Silme betiği": dict(betik=al("yanlisSilinen", "silinen")),
            "Temiz kopya": dict(kopya=al("yanlisKaldirilan", "kaldirilan")),
        }
    else:
        gorunum = {
            "Liste": dict(liste={**al("yanlisAday", "yanlisTablo", "kacanAday", "eksikOge", "kirikBasvuru", "durumAdi"), "gereksizUyari": hesap.ozet(uyari)}),
            "Silme betiği": dict(betik=al("yanlisSilinen", "kirilan", "taninmayan", "silinmeyen", "sira", "elleKirilan")),
            "Temiz kopya": dict(kopya={**al("yanlisKaldirilan", "bozulan"), "dogrulama": z["dogrulama"] or "tamam"}),
        }
    if g.get("boz"):
        gorunum["Temiz kopya"]["bozukKopya"] = o["pr"][0].get("sahteOnay", "doğrulama koşmadı")
    if g["mcp"]:
        gorunum["MCP"] = dict(mcp=_mcp_hasarli(o["mcp"]) if g["hasarli"] else _mcp(o["mcp"], dogrular, dosyalar, pr))
    gorunum["Set"] = dict(dogru=uret.iz([(d["model"], d["durum"]) for d in dogrular]))
    return dict(gorunum=gorunum, uyari=bool(uyari))
