#!/usr/bin/env bash
# Usage: ~/beka/set-tunnel.sh https://xxxx.trycloudflare.com
URL="${1%/}"
case "$URL" in https://*.trycloudflare.com) ;; *) echo "Give the full https://….trycloudflare.com address"; exit 1;; esac
sed -i -E "s#(\"apiUrl\"[[:space:]]*:[[:space:]]*\")[^\"]*(\")#\1$URL\2#" ~/beka/mobile/app.json
grep -n '"apiUrl"' ~/beka/mobile/app.json
curl -sf -m 10 "$URL/health" >/dev/null && echo "Backend reachable through the tunnel." || echo "NOT reachable yet. Wait a few seconds and run it again before building."
