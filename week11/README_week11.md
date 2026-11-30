# Неделя 11: Пул Raydium CLMM (create_pool, клиент)

> **Сеть: LOCALNET** (solana-test-validator, RPC http://127.0.0.1:8999). Не devnet.

Код взят из git-коммита `a810a63` («week 11 done») проекта `~/solana-builders-3/vault`.

## Запуск

```bash
npx tsx app/week11-create-pool.ts   # нужен валидатор с клоном Raydium CLMM и AmmConfig
```

## Signatures (из logs/week11.log, статус на момент проверки)

```
mintTo_10M_xSWDbY                3supJzrpsHsSHGUkEza6FQkUd3zhWfisywThmrKFnfENaQTxNkj2BQuqJqSD7AvXMi2vDDqzAHxSQRerNmbFDjoz   Finalized
mintTo_10M_CjDwnU                2dLWDAGn5LdUzuVLYQcBuLWGVrLDNCnFar3h93RjjQWHNfWzdQ5oNdKu1ZgEaZQuANQdYxkPuynbM4HHYmtTcqu3   Finalized
create_pool                      5RJ9aRzM7vXsPrTn2Fxh5ksVjX7fmfqRLpaw6QRCBjVob2jeiGGRiPNYFs3zFN7cri3QdAv8SVEdMmmZ7g5F6xwo   Finalized
```

**Важно:** Signatures в logs/weekN.log подтверждены `solana confirm` в момент выполнения. Позже тестовый валидатор с настройками по умолчанию удалил старые блоки, и после перезапуска signatures недель 8–14 возвращают «Not found». Результат подтверждают сохранившиеся on-chain аккаунты. Signatures недели 15 (повторный прогон demo) хранятся в ledger.

## Заголовок лога

```
# week 11 — Raydium CLMM create_pool (client)
# NETWORK: LOCALNET (solana-test-validator, RPC http://127.0.0.1:8999) — НЕ devnet
# program: EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs
# generated: 2026-11-17T17:59:29Z
```

## Файлы

- `package.json`
- `tsconfig.json`
- `app/common.ts`
- `app/raydium.ts`
- `app/week11-create-pool.ts`
- `app/state.localnet.json`
- `raydium/clmm_idl.json`
- `logs/week11.log`
- `report_week11.docx`

Подробности, выводы и адреса — в `report_week11.docx`.
