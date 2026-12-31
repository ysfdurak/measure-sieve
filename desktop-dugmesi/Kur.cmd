@echo off
rem Cift tiklayinca kurar. Kaldirmak icin: Kur.cmd -Kaldir
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0kur.ps1" %*
pause
