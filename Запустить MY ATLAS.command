#!/bin/bash
cd "$(dirname "$0")" || exit 1
PORT=8765
if ! command -v python3 >/dev/null 2>&1; then
  echo "Для запуска нужен Python 3. Установите его с python.org."
  read -r -p "Нажмите Enter для выхода."
  exit 1
fi
echo "MY ATLAS: http://localhost:$PORT"
echo "Не закрывайте это окно, пока работает приложение."
(sleep 2; open "http://localhost:$PORT") &
python3 -m http.server "$PORT" --bind 127.0.0.1
