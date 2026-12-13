Pin: honk ea137e95d fixture + group delete from honk #597

SHA-256: c156bfabf1b70903ea2cb39b1ac1bd0b5fb77504dae95f53366a71e6651c086b

openapi.yaml is `crates/honk-core/tests/fixtures/native_api_openapi.yaml` from
Glassyiris/honk `feat/netstack` at commit ea137e95d (honk pull request 483),
with the deviations below. The hash above identifies this local bundle, not a
honk fixture commit or the contract shipped in a doona release.

Deviations from the fixture:

- DELETE /groups/{group_id} (deleteGroup), the group_delete operation kind and
  resources.groups.can_delete come from daeuniverse/honk pull request 597,
  still open; the fixture lacks them.
- HonkRevisionDetail.files inlines the `path` and `sha256` properties
  instead of a $ref into HonkRevision.sources.items, which openapi-typescript
  turns into a type that does not compile.

Regenerate src/api/types.ts with `pnpm gen:api`.
