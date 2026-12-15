"""Compila diagrams/flowchart_a3.mmd para SVG, copia para docs/assets/ e reconstrói o relatório."""

import os
import shutil
import subprocess
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MMD_FILE = os.path.join(BASE_DIR, "diagrams", "flowchart_a3.mmd")
SVG_FILE = os.path.join(BASE_DIR, "diagrams", "flowchart_a3.svg")
ASSETS_SVG = os.path.join(BASE_DIR, "docs", "assets", "flowchart_a3.svg")


def main() -> None:
    os.makedirs(os.path.dirname(ASSETS_SVG), exist_ok=True)

    print("[1/3] A compilar diagrams/flowchart_a3.mmd -> diagrams/flowchart_a3.svg...")
    subprocess.run(
        [
            "npx",
            "@mermaid-js/mermaid-cli",
            "-i",
            MMD_FILE,
            "-o",
            SVG_FILE,
            "-t",
            "dark",
            "-b",
            "#1a202c",
        ],
        check=True,
        shell=True,
    )

    print("[2/3] A copiar SVG para docs/assets/flowchart_a3.svg...")
    shutil.copyfile(SVG_FILE, ASSETS_SVG)

    print("[3/3] A gerar relatório HTML com MkDocs (--strict)...")
    subprocess.run(
        [sys.executable, "-m", "mkdocs", "build", "--strict"],
        cwd=BASE_DIR,
        check=True,
    )

    print("\n>>> SUCESSO! Fluxograma e relatório HTML atualizados em site/index.html. <<<")


if __name__ == "__main__":
    main()
