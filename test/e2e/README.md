# Browser run against a throwaway DHIS2

It writes synthetic data and sends mail to a local mailbox. Use an empty DHIS2 on `http://localhost:8080`, never a real server.

1. Build the app: `npm run build`.
2. `node test/e2e/seed.mjs build/bundle/Signal-management-1.4.0.zip <metadata package of 1.3.0> <this machine as the DHIS2 container sees it>`. The package is `metadata/signal-management-metadata.json` at commit `a4f2b89`.
3. As `admin`, open the app and run the **Setup** buttons: install metadata, assign the program, apply access rules, add me. Then add the users to the groups: `node -e "import('./test/e2e/seed-signals.mjs').then(m => m.members())"`.
4. `node test/e2e/run.mjs`. It needs Playwright with Chromium, and port 2525 for the mailbox.
