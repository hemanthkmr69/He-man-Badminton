@echo off
cd /d "%~dp0"
echo He-man is available at http://localhost:8000
python -m http.server 8000
pause
