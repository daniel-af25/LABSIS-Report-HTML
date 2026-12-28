"""Compila o relatório e cria o zip de entrega, com relatorio/ (página offline) e codigo/ (código fonte).

    .venv/Scripts/python scripts/gerar_zip.py "<ficheiro.zip>"
"""

import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
subprocess.run([sys.executable, "-m", "mkdocs", "build", "--strict"], cwd=ROOT, check=True)

with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for source, target in ((ROOT / "site", "relatorio"), (ROOT / "codigo", "codigo")):
        for f in sorted(p for p in source.rglob("*") if p.is_file()):
            z.write(f, f"{target}/{f.relative_to(source).as_posix()}")
print(sys.argv[1], round(Path(sys.argv[1]).stat().st_size / 1e6, 1), "MB")
