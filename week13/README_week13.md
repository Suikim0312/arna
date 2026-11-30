# Неделя 13: CLMM-позиция из средств vault (CPI)

> **Сеть: LOCALNET** (solana-test-validator, RPC http://127.0.0.1:8999). Не devnet.

Код взят из git-коммита `f37d918` («week 13 done») проекта `~/solana-builders-3/vault`.

## Запуск

```bash
anchor build && solana program deploy ... && npx tsx app/week13-position.ts
```

## Signatures (из logs/week13.log, статус на момент проверки)

```
program_upgrade_clmm_position    5duGNPmbc32Tx5xNxF3K9jy2gQoZ8DKmuMKdoR8jYYciufevhxFgKQCuUrFYb4JAtxCUYkqgMN8dtMbXTggscnEB   Finalized
initialize_vault(mint0)          zB1V5EjRkB6JZ7QeCwCKjHSyLtAmJz94uhLs7nYKsKgXPFkfpjBGToXc4nrPB6DHAD5bUXG3CePMjttU3dX41d2    Confirmed
deposit_10000_token0             3jpr3qm4YqPGkAUxWFJfyVUyfejALS4QXknvAtKkfsqw41QRRfZDzsJjihiKAhQKdkpjcMeSA73U1DcaQQhbESYP   Confirmed
open_position_vault_cpi          z97mpigMy6J2y8kJghGzGLHATAuZwVhVJJUGtQJ4vR7CAW2azimU6LuzaAdp7xCLxZUAoUGo6z9neBZdPJ1akD1    Confirmed
```

**Важно:** Signatures в logs/weekN.log подтверждены `solana confirm` в момент выполнения. Позже тестовый валидатор с настройками по умолчанию удалил старые блоки, и после перезапуска signatures недель 8–14 возвращают «Not found». Результат подтверждают сохранившиеся on-chain аккаунты. Signatures недели 15 (повторный прогон demo) хранятся в ledger.

## Заголовок лога

```
# week 13 — CLMM position from vault funds (CPI open_position_with_token22_nft)
# NETWORK: LOCALNET (solana-test-validator, RPC http://127.0.0.1:8999) — НЕ devnet
# program: EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs
# generated: 2026-11-17T18:04:39Z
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
- `app/common.ts`
- `app/raydium.ts`
- `app/vault.ts`
- `app/week13-position.ts`
- `app/state.localnet.json`
- `raydium/clmm_idl.json`
- `logs/week13.log`
- `report_week13.docx`

Подробности, выводы и адреса — в `report_week13.docx`.
