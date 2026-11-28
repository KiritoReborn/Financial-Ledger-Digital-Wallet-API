# Wallet UI

Start the API using the [root setup instructions](../README.md), then run the frontend from the repository root:

```sh
npm --prefix frontend ci
npm --prefix frontend run dev
```

Open the URL printed by Vite. Choose **Register a user** to get a wallet access token, save it, and paste it on the sign-in page. The development proxy uses the local API on port 8000 by default.

For Prism fixtures, start the mock with Node 24.19 in a separate terminal (`npm --prefix tools/api-mock ci` followed by `npm --prefix tools/api-mock start`) and launch Vite with `LEDGER_API_TARGET=http://127.0.0.1:4010 npm --prefix frontend run dev`.

Feature screens use `src/api.js`. Pass a JSON body, method, headers and optional abort signal. For public or admin calls set `authenticated: false` and pass any required admin headers from memory. The result includes response headers for replay detection. Sign-out clears the user token from the current tab.

Run `npm --prefix frontend test` and `npm --prefix frontend run build`. Serving the production build requires SPA fallback to index.html and a reverse proxy from /api to the backend.
