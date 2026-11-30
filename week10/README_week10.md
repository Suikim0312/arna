# Неделя 10: Withdraw через CPI (burn + invoke_signed)

> **Сеть: LOCALNET** (solana-test-validator, RPC http://127.0.0.1:8999). Не devnet.

Код взят из git-коммита `9faff43` («week 10 done») проекта `~/solana-builders-3/vault`.

## Запуск

```bash
anchor build && solana program deploy ... && npx ts-mocha -p ./tsconfig.json tests/week10.ts
```

## Signatures (из logs/week10.log, статус на момент проверки)

```
program_upgrade_withdraw         2C6R4rKtfuiqaUp8wMv2krbDN57TSFwFfoJMB1iqTKCrtQbSWx3tQxqPjKw83AjLB5PxVvNy8yUQQ9CJgKxNZnR    Finalized
initialize_vault                 aGQqSUPrbZgvMP79HhyPzfataN7XwbvdWSyQaF4tNFtQQ1x62njMEHWDzWcDrztiRH8SyeovT1K6WksfoDZBGe1    Finalized
deposit_A_1000                   5ViHoVW9NWNqQX1UQ4DTNG4khUXMUnw93fcDCtdvBMNpoKbodqBeivuWQDukNw4ebbGNhESo4qppATuTNtWgsWBA   Finalized
deposit_B_500                    4H2Q79CL6ci4kVodqZJWK7kCNaKsq3cHbhvakAq7CLx7kfD3sY6EbvhkHWoFH1QPeZbxLKrHPbFWoDXg4WjKvaJd   Finalized
initialize_vault                 3qKDYxMU8SmvQTcpN8WXsh1BDq3vBFBkwgBxNYMTTD95qPrhqudsjBFGB5A2AfGhGFv9qurxVi65Lrdwyp6Lifvr   Finalized
deposit_A_1000                   2XjvANrer9qy8RKSj1JDn6GEC8bFEdALJHLaV24f4qht5f9oGvekVYG8YHie5Dh5JpzexbqJwRZ5RCQHix6Yi6WJ   Finalized
deposit_B_400                    5Ref6jaajd6w1T3er9KoTjDpj3zofjFp1c7fZEN7shvrMEutnUk5vLaxCrhAzbokjuq6VN5T7dEvyStueotTaRJk   Finalized
withdraw_A_partial_300           2NYwUaHvF434jntua6Bz4bAorDZy7JDHr13RQb2ReEgrRDhYZ1pnvWiMFnLB8CEnmKsABUjqfAdm81FX95rB36fb   Finalized
withdraw_B_full_400              Pxona7PS5Kj4JGoXEfAH9Wy8HaWjU9QNbKEaFcD74MwexCZnZ9YhNRVTN677QFrFwJcyNNk56BSX3xek3yXSNKz    Finalized
withdraw_A_rest_700              5hVUqSayeMgkauCjvnHEs9tn7q8Y391erYNfQNbVWG26exwiDEpQEeU4nGiXAxBF8Yd8wmgSRoi4HLM8RMCctxKh   Finalized
```

**Важно:** Signatures в logs/weekN.log подтверждены `solana confirm` в момент выполнения. Позже тестовый валидатор с настройками по умолчанию удалил старые блоки, и после перезапуска signatures недель 8–14 возвращают «Not found». Результат подтверждают сохранившиеся on-chain аккаунты. Signatures недели 15 (повторный прогон demo) хранятся в ledger.

## Заголовок лога

```
# week 10 — withdraw via CPI (burn + invoke_signed)
# NETWORK: LOCALNET (solana-test-validator, RPC http://127.0.0.1:8999) — НЕ devnet
# program: EsjwBzqe7YMKGosqsccw1Fo6c3a8Cn9qo7SWV2XQ9Ygs
# generated: 2026-11-17T17:59:29Z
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
- `tests/week10.ts`
- `logs/week10.log`
- `report_week10.docx`

Подробности, выводы и адреса — в `report_week10.docx`.
