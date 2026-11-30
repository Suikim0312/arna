# Неделя 8: Скелет liquidity_vault (initialize_vault)

> **Сеть: LOCALNET** (solana-test-validator, RPC http://127.0.0.1:8999). Не devnet.

Код взят из git-коммита `2acc742` («week 8 done») проекта `~/solana-builders-3/vault`.

## Запуск

```bash
anchor build && anchor deploy && npx ts-mocha -p ./tsconfig.json tests/week8.ts
```

## Signatures (из logs/week8.log, статус на момент проверки)

```
program_deploy          5pdtKzzX7PEonEDtpzpW5kCBZzW9NtxWM3dMu2FqTyXmCdDtHzfme4dZzdnBLPVsci1ezeNKpFy9tp8GA3ZQEPVb   Finalized
initialize_vault                 5kTqLriYrt6kXHqwx5U3RA1xaN2jUQiHZunZhNBFHKXwJPdspsJd65nzSDCjzM7kCMjfMkR5BAEeSnUgGwphChuE   Finalized
```

**Важно:** Signatures в logs/weekN.log подтверждены `solana confirm` в момент выполнения. Позже тестовый валидатор с настройками по умолчанию удалил старые блоки, и после перезапуска signatures недель 8–14 возвращают «Not found». Результат подтверждают сохранившиеся on-chain аккаунты. Signatures недели 15 (повторный прогон demo) хранятся в ledger.

## Заголовок лога

```
# week 8 — skeleton: initialize_vault
# NETWORK: LOCALNET (solana-test-validator, RPC http://127.0.0.1:8999) — НЕ devnet
# program: EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs
# generated: 2026-11-17T17:54:00Z
```

## Файлы

- `Anchor.toml`
- `Cargo.toml`
- `rust-toolchain.toml`
- `package.json`
- `tsconfig.json`
- `.gitignore`
- `Cargo.lock`
- `programs/liquidity_vault/Cargo.toml`
- `programs/liquidity_vault/src/lib.rs`
- `tests/helpers.ts`
- `tests/week8.ts`
- `scripts/mklog.sh`
- `logs/week8.log`
- `report_week8.docx`

Подробности, выводы и адреса — в `report_week8.docx`.
