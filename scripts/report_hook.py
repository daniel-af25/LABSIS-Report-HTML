"""MkDocs hook para compilar as 7 secções Markdown numa única página index.html."""

from __future__ import annotations

import os
import shutil

import markdown
from mkdocs.structure.files import File, Files


def _get_sections_cfg(config) -> list[dict]:
    extra = config.get("extra") or {}
    report = extra.get("report") or {}
    return report.get("sections") or []


def on_files(files: Files, config) -> Files:
    """Remove os ficheiros individuais das secções e garante um index.md virtual."""
    section_files = {sec["file"] for sec in _get_sections_cfg(config) if "file" in sec}

    for f in list(files):
        if f.src_uri in section_files:
            files.remove(f)

    if not any(f.src_uri == "index.md" for f in files):
        files.append(File.generated(config, "index.md", content=""))

    return files


def on_page_context(context, page, config, nav):
    """Lê e converte cada ficheiro de secção para HTML e injeta no contexto do template."""
    if page.file.src_uri != "index.md":
        return context

    docs_dir = config["docs_dir"]
    extensions = config.get("markdown_extensions") or []
    mdx_configs = config.get("mdx_configs") or {}

    rendered_sections = []
    for sec in _get_sections_cfg(config):
        rel_path = sec.get("file", "")
        abs_path = os.path.join(docs_dir, rel_path)

        if os.path.isfile(abs_path):
            with open(abs_path, "r", encoding="utf-8") as fh:
                md_source = fh.read()
        else:
            md_source = f"*Ficheiro `{rel_path}` não encontrado em `docs/`.*"

        md = markdown.Markdown(
            extensions=extensions,
            extension_configs=mdx_configs,
        )
        html_body = md.convert(md_source)

        rendered_sections.append(
            {
                "id": sec.get("id", "Secao"),
                "title": sec.get("title", "Secção"),
                "file": rel_path,
                "html": html_body,
            }
        )

    context["report_sections"] = rendered_sections
    return context


def on_post_build(config):
    """Copia para o site as pastas da raiz do projeto que o relatório abre diretamente."""
    root = os.path.dirname(config["config_file_path"])
    for folder in ("dados", "codigo"):
        if os.path.isdir(os.path.join(root, folder)):
            shutil.copytree(os.path.join(root, folder), os.path.join(config["site_dir"], folder), dirs_exist_ok=True)
