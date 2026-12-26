#!/bin/sh
# Warm the production cache (CDN + function) for the example brands. Run on a weekday (not Sunday KST).
# Cost: about 4 GenRank.com calls per brand not yet cached (5 brands → ≤ 20 calls), 0 for cached ones.
BASE="${1:-https://ai-recommend-card.vercel.app}"
if [ "$(TZ=Asia/Seoul date +%u)" = "7" ]; then echo "Sunday KST: limits are 10/min, 100/day. Run on a weekday."; exit 1; fi
curl -s "$BASE/api/featured" -o /tmp/featured.json || exit 1
IDS=$(node -e "const f=require('/tmp/featured.json');console.log(f.items.map(x=>x.id).join(' '))")
for id in $IDS 0dcec988-af33-4d25-aca3-f1f2023c14c5; do
  code=$(curl -s -o /dev/null -w "%{http_code}" -m 60 "$BASE/api/report?id=$id")
  echo "report $id → $code"
  sleep 8   # stay far below the per-minute limit
done
curl -s "$BASE/api/status"; echo
