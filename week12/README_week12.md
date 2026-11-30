# Неделя 12: Swap через Raydium CLMM (клиент)

> **Сеть: LOCALNET** (solana-test-validator, RPC http://127.0.0.1:8999). Не devnet.

Код взят из git-коммита `2d96de2` («week 12 done») проекта `~/solana-builders-3/vault`.

## Запуск

```bash
npx tsx app/week12-swap.ts          # после недели 11 (берёт pool из app/state.localnet.json)
```

## Signatures (из logs/week12.log, статус на момент проверки)

```
open_position_wallet             4Ge1QBkEontt4wgxCSbLhkqpSdqhmDKqCJUc76tH6UPd6vs7WkpLRixJa1BfmpTuABmz1UAws9zg6NceWhZr14mR   Finalized
swap_v2_token0_to_token1         5dsEvX7zX8EVDZ4Hj5DozvrkfoSgJnCPype76yDHrKxuE1GjDB9aaHWLRqmTVT8NBcMGRHkDhypAjLHurUeuGVhJ   Finalized
swap_v2_token1_to_token0         2KgWS8yznZSJtUtyU3Ni7riHbwPTf8FMHBRA8egQftACdAXsxAg4m4p4zsbfWQMMLyYWApwGgZNjRRYjw8skh5ei   Finalized
```

**Важно:** Signatures в logs/weekN.log подтверждены `solana confirm` в момент выполнения. Позже тестовый валидатор с настройками по умолчанию удалил старые блоки, и после перезапуска signatures недель 8–14 возвращают «Not found». Результат подтверждают сохранившиеся on-chain аккаунты. Signatures недели 15 (повторный прогон demo) хранятся в ledger.

## Заголовок лога

```
# week 12 — swap through Raydium CLMM (client)
# NETWORK: LOCALNET (solana-test-validator, RPC http://127.0.0.1:8999) — НЕ devnet
# program: EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs
# generated: 2026-11-17T18:00:46Z
```

## Файлы

- `package.json`
- `tsconfig.json`
- `app/common.ts`
- `app/raydium.ts`
- `app/week12-swap.ts`
- `app/tx-deltas.ts`
- `app/state.localnet.json`
- `raydium/clmm_idl.json`
- `logs/week12.log`
- `report_week12.docx`

Подробности, выводы и адреса — в `report_week12.docx`.
