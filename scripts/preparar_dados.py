"""Prepara a pasta dados/ (debriefs, CSV e esquema) a partir da pasta das viagens.

    .venv/Scripts/python scripts/preparar_dados.py "<pasta trips>"

Por privacidade, retira a posição e o rumo a menos de 1 km de cada partida e chegada e desfoca essas zonas
nos mapas dos PDF indicados em DEBRIEFS. Todos os outros valores ficam iguais. Precisa de Pillow e do pdftoppm.
"""

import csv
import math
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dados"
IMG = ROOT / "docs" / "assets" / "debriefs"
RAIO_KM = 1.0
FIM_PAGINA2 = {"2026-11-07": 0.91}  # Altura útil da página 2, em fração: esta viagem tem oito incidentes

# nome no relatório: (viagem, zonas a desfocar na página 2, em fração da largura e da altura: x0, y0, x1, y1)
DEBRIEFS = {
    "2026-12-28_ida": ("20261228_134644_C", [(0.49, 0.186, 0.585, 0.214), (0.478, 0.376, 0.575, 0.404), (0.672, 0.552, 0.925, 0.592)]),
    "2026-12-28_volta": ("20261228_153945_FULL", [(0.49, 0.186, 0.585, 0.214), (0.478, 0.376, 0.575, 0.404)]),
    "2026-11-07": ("20261107_172947_FULL", [(0.555, 0.160, 0.64, 0.190), (0.40, 0.406, 0.48, 0.434)]),
    "2026-11-17_17h21": ("20261117_172131", []),
    "2026-11-17_17h52": ("20261117_175207", []),
}
CSV = {f"viagem_{n}": v[0] for n, v in DEBRIEFS.items()} | {
    "original_2026-12-28_ida": "20261228_134644",
    "original_2026-12-28_volta_parte1": "20261228_153945",
    "original_2026-12-28_volta_parte2": "20261228_155415",
}


def km(a, b):
    k = math.pi / 180
    return 6371 * math.hypot((b[1] - a[1]) * k * math.cos((a[0] + b[0]) / 2 * k), (b[0] - a[0]) * k)


def ler(trips, viagem):
    with open(trips / "csv" / f"session_TRIP_{viagem}_telemetry.csv", encoding="utf-8-sig", newline="") as fh:
        return list(csv.reader(fh))


def main(trips):
    for pasta in (OUT / "csv", OUT / "debriefs", OUT / "esquema", IMG):
        pasta.mkdir(parents=True, exist_ok=True)

    tabelas = {n: ler(trips, v) for n, v in CSV.items()}
    extremos = []
    for nome, t in tabelas.items():
        if nome.startswith("original"):
            continue  # As partes da volta acabam e começam a meio da autoestrada
        i, j = t[0].index("lat"), t[0].index("lon")
        pos = [(float(r[i]), float(r[j])) for r in t[1:] if r[i] and r[j]]
        extremos += [pos[0], pos[-1]]

    for nome, t in tabelas.items():
        i, j, h = (t[0].index(c) for c in ("lat", "lon", "heading_deg"))
        n = 0
        for r in t[1:]:
            if r[i] and r[j] and any(km((float(r[i]), float(r[j])), e) < RAIO_KM for e in extremos):
                r[i] = r[j] = r[h] = ""
                n += 1
        with open(OUT / "csv" / f"{nome}.csv", "w", encoding="utf-8", newline="") as fh:
            csv.writer(fh, lineterminator="\n").writerows(t)
        print(f"{nome}.csv: {len(t) - 1} linhas, {n} sem posição por privacidade")

    with tempfile.TemporaryDirectory() as tmp:
        for nome, (viagem, zonas) in DEBRIEFS.items():
            base = Path(tmp) / nome
            subprocess.run(["pdftoppm", "-r", "150", str(trips / "reports" / f"session_TRIP_{viagem}_debrief.pdf"), str(base)], check=True)
            p1, p2 = (Image.open(f"{base}-{k}.ppm").convert("RGB") for k in (1, 2))
            w, hgt = p2.size
            for x0, y0, x1, y1 in zonas:
                caixa = tuple(int(v) for v in (x0 * w, y0 * hgt, x1 * w, y1 * hgt))
                p2.paste(p2.crop(caixa).filter(ImageFilter.GaussianBlur(14)), caixa[:2])
            p1.save(OUT / "debriefs" / f"debrief_{nome}.pdf", save_all=True, append_images=[p2], resolution=150, quality=88)
            for k, p in ((1, p1), (2, p2)):
                p = p.crop((int(0.06 * w), int(0.04 * hgt), int(0.94 * w), int((0.90 if k == 1 else FIM_PAGINA2.get(nome, 0.61)) * hgt)))
                p.save(IMG / f"{nome}_{k}.jpg", quality=82, optimize=True)

    shutil.copyfile(trips / "Telemetria V3" / "Esquema_Telemetria_Automovel.pdf", OUT / "esquema" / "esquema_eletrico_v3.pdf")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
