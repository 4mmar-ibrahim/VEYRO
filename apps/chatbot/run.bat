@echo off
cd /d %~dp0
if not exist .venv python -m venv .venv
call .venv\Scripts\activate
python -m pip install -q -r backend\requirements.txt
if not exist .env copy .env.example .env
start "" http://localhost:8000
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
