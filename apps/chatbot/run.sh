#!/usr/bin/env bash
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
python -m pip install -q -r backend/requirements.txt
[ -f .env ] || cp .env.example .env
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
