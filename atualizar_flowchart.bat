@echo off
chcp 65001 > nul
echo ========================================================
echo   LABSIS - Atualizar Fluxograma (SVG) e Relatorio HTML
echo ========================================================
echo.
set "PY=python"
if exist "%~dp0.venv\Scripts\python.exe" set "PY=%~dp0.venv\Scripts\python.exe"

"%PY%" "%~dp0scripts\atualizar_flowchart.py"

echo.
pause
