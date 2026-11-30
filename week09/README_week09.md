# Неделя 9: Deposit и share-токены

> **Сеть: LOCALNET** (solana-test-validator, RPC http://127.0.0.1:8999). Не devnet.

Код взят из git-коммита `65b85cd` («week 9 done») проекта `~/solana-builders-3/vault`.

## Запуск

```bash
anchor build && solana program deploy ... && npx ts-mocha -p ./tsconfig.json tests/week9.ts && cargo test -p liquidity_vault --lib
```

## Signatures (из logs/week9.log, статус на момент проверки)

```
program_upgrade_deposit          3FYAwJFcGdaMF32hxrW2LrNf3qEjRWbJoy4xhpzqX5QgZ1YDPL7VUtUNSb6oYXLdjVzKDUSJGhMiT97Sco9pzS3v   Finalized
initialize_vault                 2iUBTkauvgyhCNLroJZ4tWeVAaWNGoqZgLqeWTzMALejAuLdEooaWHsn5BjyJBQR9JaeNRCo2Svh6sBekVfJGjBp   Finalized
deposit_A_1000                   3H4a1kTHzTazBD1conYDAyC644LTJMSjyaZzuCuGF5NRCUfzhntH5bmQQx1sgJm4mrULkgfdzt2aXhgQLX9yeRiN   Confirmed
deposit_B_500                    ZtEULLL5UDNzD8TF6sv9roW9BsSFRnqqPPdDowUj2CY7Rg82bijD1Gw6jGm1nyBJpwy4TN26gWUhfKGSPDqKnsE    Confirmed
```

**Важно:** Signatures в logs/weekN.log подтверждены `solana confirm` в момент выполнения. Позже тестовый валидатор с настройками по умолчанию удалил старые блоки, и после перезапуска signatures недель 8–14 возвращают «Not found». Результат подтверждают сохранившиеся on-chain аккаунты. Signatures недели 15 (повторный прогон demo) хранятся в ledger.

## Заголовок лога

```
# week 9 — deposit
# NETWORK: LOCALNET (solana-test-validator, RPC http://127.0.0.1:8999) — НЕ devnet
# program: EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs
# generated: 2026-11-17T17:56:04Z
```

## Файлы

- `Anchor.toml`
- `Cargo.toml`
- `rust-toolchain.toml`
- `package.json`
- `tsconfig.json`
- `.gitignore`
- `programs/liquidity_vault/Cargo.toml`
- `programs/liquidity_vault/src/lib.rs`
- `tests/helpers.ts`
- `tests/week9.ts`
- `logs/week9.log`
- `report_week9.docx`

Подробности, выводы и адреса — в `report_week9.docx`.
