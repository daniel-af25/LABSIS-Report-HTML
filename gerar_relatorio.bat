@echo off
chcp 65001 > nul
echo ========================================================
echo   LABSIS - Gerar Relatorio HTML Offline (site\index.html)
echo ========================================================
echo.
cd /d "%~dp0"
set "PY=python"
if exist "%~dp0.venv\Scripts\python.exe" set "PY=%~dp0.venv\Scripts\python.exe"
"%PY%" -m mkdocs build --strict
if errorlevel 1 (
    echo.
    echo [ERRO] Falha ao compilar o relatorio. Verifique os ficheiros .md e mkdocs.yml.
    pause
    exit /b 1
)
echo.
echo Relatorio compilado com sucesso em: %~dp0site\index.html
start "" "%~dp0site\index.html"
pause
