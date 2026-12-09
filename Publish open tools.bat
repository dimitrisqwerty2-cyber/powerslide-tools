@echo off
rem Powerslide Tools: uploads the tools that have no password (Rally Doc Builder). The locked tools stay as they are.
cd /d "%~dp0"
python lock_tools.py --open-only
pause
