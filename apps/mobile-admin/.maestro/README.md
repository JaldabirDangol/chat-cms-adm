# Maestro flows (team app)

Device end-to-end flows for step 10 of `docs/phases/09-mobile-plan.md`. **Written, not run
yet** (Maestro isn't installed on the dev machine). They need a development build on a phone
or emulator, `bun run dev:all` with `DEV_LOGIN=true`, and `bun run dev:team`.

```bash
maestro test apps/mobile-admin/.maestro                  # all flows
maestro test apps/mobile-admin/.maestro/reply.yaml
```

`EMAIL` must be listed in the API's `AGENT_EMAILS` (default `agent@example.com`). Use a test
database: the flows reply, assign and upload for real. They need at least one conversation
(`reply`), one that isn't assigned to this agent (`assign`), one with unread messages
(`mark-read`) and one gallery category (`upload-photo`). `lock.yaml` needs a phone or emulator
with PIN `PIN` (default 1234).
