#!/bin/bash
cd "$(dirname "$0")"
PORT=18865

# Ensure node is in PATH (Homebrew Apple Silicon / Intel / system)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display alert "未检测到 Node.js" message "请先安装 Node.js 后再启动局域网联机。"'
  exit 1
fi

# Start server with auto-shutdown if not already running on PORT
if ! curl -sf "http://127.0.0.1:${PORT}/api/info" >/dev/null 2>&1; then
  nohup node server.js "${PORT}" --auto-shutdown >/tmp/kards_lan_18865.log 2>&1 &
  for i in $(seq 1 30); do
    if curl -sf "http://127.0.0.1:${PORT}/api/info" >/dev/null 2>&1; then
      break
    fi
    sleep 0.15
  done
fi

open "http://localhost:${PORT}"
exit 0
