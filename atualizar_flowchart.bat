@echo off
chcp 65001 > nul
echo ========================================================
echo   LABSIS - Atualizar Fluxograma (SVG) e Relatorio HTML
echo ========================================================
echo.

python "%~dp0scripts\atualizar_flowchart.py"

echo.
pause
