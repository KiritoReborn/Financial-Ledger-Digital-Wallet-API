---
title: Local wallet sign-in
author: Harshith (Member A)
date: 2026-11-29
category: projects
tags: [frontend, registration]
requirements: [EI-UI-1]
source: frontend/vite.config.js and local Chrome verification
---

# Local wallet sign-in

Sign-in checks a pasted token by requesting the wallet list. With the API running on port 8000 and Prism stopped, Vite returned HTTP 500 for `/api/wallets` even though the API health check succeeded. Vite was forwarding requests to the mock port, 4010.

The default development proxy now targets port 8000. Set `LEDGER_API_TARGET=http://127.0.0.1:4010` when testing Prism fixtures. The [frontend setup](../../frontend/README.md) documents both commands.

In Chrome, an invalid token produced the authentication error. A newly registered user's token opened the dashboard, survived a reload in the same tab, and was cleared on sign-out. See [[projects/wallet-ui-handover]] for the registration flow.
