# Maestro flows (customer app)

Device end-to-end flows for step 8 of `docs/phases/09-mobile-plan.md`. **Written, not run
yet** (Maestro isn't installed on the dev machine). They need a development build on a phone
or emulator, `bun run dev:all` with `DEV_LOGIN=true`, and `bun run dev:mobile`.

```bash
maestro test apps/mobile/.maestro            # all flows
maestro test apps/mobile/.maestro/send-offline.yaml
```

Google sign-in can't be automated, so the flows use the developer sign-in (development
builds only). `EMAIL` defaults to a throwaway customer; `delete-account.yaml` removes it.
