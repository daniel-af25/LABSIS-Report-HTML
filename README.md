# LABSIS — Relatório Técnico em HTML (MkDocs)

Repositório colaborativo para redação em **Markdown (`.md`)** e conversão automática para o relatório oficial em **HTML** da unidade curricular de **LABSIS** (ISEP / DEE), seguindo fielmente a estrutura visual fornecida pelo docente.

- **Relatório Online (GitHub Pages):** [https://daniel-af25.github.io/LABSIS-Report-HTML/](https://daniel-af25.github.io/LABSIS-Report-HTML/)
- **Repositório GitHub:** [https://github.com/daniel-af25/LABSIS-Report-HTML](https://github.com/daniel-af25/LABSIS-Report-HTML)

---

## 📁 Estrutura de Pastas

```text
LABSIS-Report-HTML/
├── .github/workflows/
│   └── deploy-report.yml       # Compila e publica automaticamente no GitHub Pages a cada push
├── diagrams/
│   ├── flowchart_a3.mmd        # Código-fonte Mermaid do fluxograma de arquitetura
│   └── flowchart_a3.svg        # Fluxograma compilado em SVG
├── docs/
│   ├── assets/                 # Imagens, esquemas, vídeos e logótipo DEE (image002.jpg)
│   ├── 01-introducao.md        # Secção 1: Introdução
│   ├── 02-arquitetura.md       # Secção 2: Arquitetura (inclui o fluxograma SVG)
│   ├── 03-hardware.md          # Secção 3: Hardware
│   ├── 04-software.md          # Secção 4: Software
│   ├── 05-resultados.md        # Secção 5: Resultados
│   ├── 06-conclusoes.md        # Secção 6: Conclusões
│   └── 07-referencias.md       # Secção 7: Referências
├── scripts/
│   ├── report_hook.py          # Hook MkDocs que junta os 7 .md numa única página index.html
│   └── atualizar_flowchart.py  # Recompila diagrams/flowchart_a3.mmd -> SVG e reconstrói site/
├── theme/
│   ├── main.html               # Template HTML5 fiel ao layout oficial (#0099ff / #eeeeee)
│   └── css/report.css          # Folha de estilos (tabelas, código, imagens, impressão)
├── dados/                      # Debriefs (PDF), CSV das viagens e esquema, abertos a partir do relatório
├── codigo/                     # Código fonte sem credenciais (ATmega328P, ESP8266 e Node-RED)
├── mkdocs.yml                  # Configuração do título, autores, vídeo e secções
├── requirements.txt            # Dependências Python (mkdocs, pymdown-extensions, Pygments)
├── iniciar_servidor_web.bat    # Pré-visualização local em tempo real (http://127.0.0.1:8000)
├── gerar_relatorio.bat         # Gera site/index.html offline e abre no navegador
└── atualizar_flowchart.bat     # Recompila o fluxograma Mermaid e atualiza o relatório
```

---

## 🤝 Fluxo de Trabalho Colaborativo (Git)

Como cada secção está num ficheiro `.md` independente dentro de `docs/`, tu e o teu colega podem editar capítulos diferentes ao mesmo tempo **sem conflitos de merge**:

1. **Antes de começar a trabalhar**, obter as últimas alterações:
   ```bash
   git pull origin main
   ```
2. **Editar o respetivo ficheiro** em `docs/` (por exemplo, `docs/03-hardware.md` ou `docs/04-software.md`).
3. **Guardar e enviar para o GitHub**:
   ```bash
   git add .
   git commit -m "docs: atualizar secção de hardware"
   git push origin main
   ```
4. **Publicação automática:** Assim que o *push* chega à branch `main`, o **GitHub Actions** converte os `.md` para HTML e atualiza a página no **GitHub Pages** em ~30 segundos.

> **Nota:** A pasta `site/` está no `.gitignore` para nunca gerar conflitos no Git entre colegas.

---

## ⚙️ Personalizar Título, Autores e Vídeo (`mkdocs.yml`)

Abra o ficheiro `mkdocs.yml` e edite o bloco `extra.report`:

```yaml
extra:
  report:
    title: "Sistema de Telemetria Veicular LABSIS"
    course: "LABSIS"
    year: "2026"
    logo: "assets/image002.jpg"
    authors:
      - name: "Nome 1 (Nº)"
        email: "numero1@isep.ipp.pt"
      - name: "Nome 2 (Nº)"
        email: "numero2@isep.ipp.pt"
    media:
      enabled: false          # Mudar para true quando tiverem o vídeo/imagem final
      type: "video"           # "video" (.mp4) ou "image" (.png/.jpg/.gif)
      src: "assets/video01.mp4"
      caption: "Demonstração do sistema em funcionamento"
```

---

## 🖼️ Adicionar Imagens, Tabelas e Código nos `.md`

- **Imagens / Esquemas:** Copie o ficheiro para `docs/assets/` (ex: `docs/assets/esquema.png`) e referencie no `.md` com caminho relativo:
  ```markdown
  ![Esquema elétrico do circuito](assets/esquema.png)
  ```
- **Tabelas e Blocos de Código:** Use Markdown padrão (tabelas GFM e blocos `` ```c `` / `` ```python `` / `` ```json ``).
- **Diagramas e fluxogramas:** Escreva-os em Mermaid, diretamente no `.md`, num bloco `` ```mermaid ``. Funcionam sem Internet.
- **Legendas:** Escreva `*Figura foto1 – Legenda.*` seguido de `{: .legenda }` na linha de baixo e corra `python scripts/renumerar.py`, que acerta todos os números.

---

## 💻 Testar Localmente e Gerar Versão Offline para Entrega

### Pré-requisitos (apenas uma vez por computador)
```bash
pip install -r requirements.txt
```

### Atalhos Windows
- **`iniciar_servidor_web.bat`** — Inicia um servidor local em `http://127.0.0.1:8000` que atualiza o relatório automaticamente sempre que grava um ficheiro `.md`.
- **`gerar_relatorio.bat`** — Compila a versão final para a pasta `site/` e abre `site/index.html` diretamente no navegador (100% funcional offline via `file://` — basta entregar a pasta `site/` ao docente).
