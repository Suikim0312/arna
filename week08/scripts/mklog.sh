#!/usr/bin/env bash
# usage: scripts/mklog.sh <week> <title> <raw-output-file>...  -> logs/week<N>.log
set -u
N=$1; T=$2; shift 2
OUT=logs/week$N.log
{
  echo "# week $N — $T"
  echo "# NETWORK: LOCALNET (solana-test-validator, RPC $(solana config get | awk '/RPC URL/{print $3}')) — НЕ devnet"
  echo "# program: $(grep -o 'declare_id!("[^"]*")' programs/liquidity_vault/src/lib.rs | cut -d'"' -f2)"
  echo "# generated: $(date -u +%FT%TZ)"
  for f in "$@"; do echo; echo "== raw output: $f"; sed -E '/MODULE_TYPELESS|Reparsing as ES|To eliminate this|trace-warnings/d' "$f"; done
  echo; echo "== solana confirm (every SIG)"
  grep -h -oE 'SIG [A-Za-z0-9_:+-]+ +[1-9A-HJ-NP-Za-km-z]{80,90}' "$@" | while read _ n s; do
    printf "%-32s %-90s %s\n" "$n" "$s" "$(solana confirm "$s" 2>&1 | head -1)"; done
  FIRST=$(grep -h -oE 'SIG [A-Za-z0-9_:+-]+ +[1-9A-HJ-NP-Za-km-z]{80,90}' "$@" | head -1 | awk '{print $3}')
  if [ -n "$FIRST" ]; then echo; echo "== solana confirm -v $FIRST"; solana confirm -v "$FIRST" 2>&1; fi
} > "$OUT"
echo "wrote $OUT ($(wc -l < $OUT) lines)"; grep -A30 '== solana confirm (every' "$OUT" | grep -vE '^$' | head -30
