#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
echo "He-man is available at http://localhost:8000"
echo "Use HTTPS hosting to test camera access from your iPhone or Android device."
python3 -m http.server 8000
