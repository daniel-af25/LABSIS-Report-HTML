@echo off
chcp 65001 > nul
echo ========================================================
echo   LABSIS - Servidor Local MkDocs (Live Reload)
echo   Abra o seu navegador em: http://127.0.0.1:8000
echo ========================================================
cd /d "%~dp0"
start "" "http://127.0.0.1:8000"
python -m mkdocs serve --livereload --watch-theme
pause
