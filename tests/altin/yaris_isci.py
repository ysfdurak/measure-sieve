"""Sürekli kontrol yarışının Python işçisi: uyarlayici.py'yi yükler, soruları koşturur, sonucu dosyaya yazar.
Kaynak: ysfdurak.com/sablonlar/surekli-kontrol/yaris_isci.py
Kopya `esitle.sh` ile gelir, elle değişmez (tara.py → kopya-sapma). Elle çağrılmaz; yaris.mjs --uyarlayici x.py verilince çağırır.

  python3 -B yaris_isci.py <uyarlayici.py> <kök> <girdi.json> <cikti.json>
"""
import importlib.util
import json
import math
import sys
from pathlib import Path


def sade(v):
    """JSON'a yazılabilir değer. NaN ve sonsuz null olur (beklenen sayıysa yanlış sayılır); numpy ve Decimal sayıları float'a çevrilir."""
    if v is None or isinstance(v, (bool, int, str)):
        return v
    if isinstance(v, dict):
        return {str(k): sade(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [sade(x) for x in v]
    if hasattr(v, "item"):  # numpy skaleri
        return sade(v.item())
    f = float(v)
    return f if math.isfinite(f) else None


def main(uyarlayici, kok, girdi, cikti):
    sys.path.insert(0, str(Path(uyarlayici).resolve().parent))
    tanim = importlib.util.spec_from_file_location("uyarlayici", uyarlayici)
    u = importlib.util.module_from_spec(tanim)
    tanim.loader.exec_module(u)
    is_ = json.loads(Path(girdi).read_text(encoding="utf-8"))
    surum = u.yukle(kok)
    sonuc = {"cevap": {}, "eski": {}}
    for s in is_["sorular"]:
        sonuc["cevap"][s["id"]] = sade(u.kostur(surum, s))
    for k in is_["eski"]:
        sonuc["eski"][k["id"]] = sade(u.eski_kayit(surum, k))
    Path(cikti).write_text(json.dumps(sonuc, ensure_ascii=False, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    main(*sys.argv[1:5])
