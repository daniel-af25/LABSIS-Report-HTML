"""Renumera as figuras e as tabelas do relatório, pela ordem em que aparecem, e atualiza as referências no texto.

Numa figura nova, escrever uma etiqueta em vez do número, por exemplo "*Figura foto1 – Legenda.*", e correr:

    python scripts/renumerar.py
"""

import re
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
files = sorted(DOCS.glob("0*.md"))
texts = {f: f.read_text(encoding="utf-8") for f in files}

for kind in ("Figura", "Tabela"):
    labels = [m for t in texts.values() for m in re.findall(rf"^\*{kind} (\w+) –", t, re.M)]
    repeated = {x for x in labels if labels.count(x) > 1}
    if repeated:
        raise SystemExit(f"{kind}: etiquetas repetidas: {', '.join(sorted(repeated))}")
    new = {label: str(i) for i, label in enumerate(labels, 1)}
    for f, t in texts.items():
        texts[f] = re.sub(rf"\b{kind} (\w+)", lambda m: f"{kind} {new.get(m[1], m[1])}", t)
    print(f"{kind}: {len(labels)}, alteradas: {sum(k != v for k, v in new.items())}")

for f, t in texts.items():
    f.write_text(t, encoding="utf-8", newline="\n")
