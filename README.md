# Rotaseer UI

The Rotaseer dashboard. It shows every secret from cloud stores and the cluster in one place. For each credential it says whether you can rotate it now and which steps to run, then proves that each app picked up the new version.

## What it does

- **Overview, Sources, Secrets, Credentials:** what Rotaseer syncs, from where, into which Kubernetes Secret, and which workloads read it.
- **Rotation plan per credential:** a verdict (ready, needs steps, blocked), the ordered steps with their commands, and a grade A to D per consumer once a rotation runs.
- **Actions, when the server runs with `--actions`:** sign in with SSO, then sync, restart, create or edit SyncedSecrets and SecretSources, and run the plan steps from their buttons. Each change runs as you, with your Kubernetes access. It is checked first with a dry run that shows the diff, and it is applied only after you confirm. Writing a new secret value stays in the CLI, so values never pass through the dashboard.
- **Demo mode:** the same app with fictional data and no API calls, published at https://riseagain-digital.github.io/rotaseer-demo/.

## How it fits

The API is `rotaseer server` from [Rotaseer/Controller](https://github.com/Rotaseer/Controller). There is no separate deploy for this repo: the Controller image bundles this build, so a UI change ships with the next Controller release.

```
Browser -> rotaseer server (Controller image) -> Kubernetes API
             serves this build from /, the API from /api/v1
```

## Run locally

Start `rotaseer server` from a Controller clone, then:

```sh
npm ci
npm run dev
```

Vite serves on 127.0.0.1 and proxies `/api` to `127.0.0.1:8080`. To try the actions, the server needs `--actions` and an OIDC issuer; see the Controller CONTRIBUTING.md.

## Test

```sh
npm test         # Vitest unit tests
npm run build    # type check and production build
```

CI (`.github/workflows/ci.yml`) runs both on every push to `main` and every pull request, with and without demo mode.

## Demo

`VITE_DEMO_MODE=true` builds the dashboard with the fictional Northwind Pay data in `src/demo/fixture.json` and no API calls. The fixture is made by the real plan, verifier, encryption and converter code in the Controller repo. Rebuild it from a Controller clone next to this one with `make fixture`, then commit it here.

The Pages workflow (`.github/workflows/pages.yml`) builds the demo on every push to `main` and pushes it to the public [rotaseer-demo](https://github.com/RiseAgain-Digital/rotaseer-demo) repo. It authenticates with the `DEMO_DEPLOY_KEY` secret, the private half of a write deploy key on `rotaseer-demo`.

## Presentation

`presentation/index.html` is a slide deck about Rotaseer. The Pages workflow publishes it with the demo, at https://riseagain-digital.github.io/rotaseer-demo/presentation/. Open the file in a browser to see it locally.

## Notes

- The server sends `font-src 'self'`, so fonts are bundled with `@fontsource`, never loaded from a CDN.
- In demo mode the action buttons are hidden.
