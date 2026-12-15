Pin: honk ea7a33b93 fixture + group delete from honk #597

SHA-256: 49b0f2138ee563f1e486059d1d645b3ead00d14cd7bf43e5540a44f63beb4fab

openapi.yaml is `crates/honk-core/tests/fixtures/native_api_openapi.yaml` from
daeuniverse/honk `main` at commit ea7a33b93, the merge of honk pull request 483
(byte-identical to the fixture at its earlier head ea137e95d),
with the deviations below. The hash above identifies this local bundle, not a
honk fixture commit or the contract shipped in a doona release.

Deviations from the fixture:

- DELETE /groups/{group_id} (deleteGroup), the group_delete operation kind and
  resources.groups.can_delete come from daeuniverse/honk pull request 597,
  still open; the fixture lacks them.
- Four x-honk endpoints and the node health fields come from daeuniverse/honk
  branch `feat/embed-v2` at 358957ca (not merged into main yet), copied
  byte-for-byte from its fixture: the paths /x-honk/exit-ip,
  /x-honk/nodes/preview, /x-honk/dns/stats and /x-honk/dns/upstreams; the
  schemas HonkExitIpVersion, HonkExitIpRow, HonkExitIpResult, HonkSocketError,
  HonkNodeLinkPreview, HonkDnsStats, HonkDnsUpstreams, HonkDeclarationSource,
  SingleProbeTarget and NodeDetail; HealthObservation.stability and the
  `not: {required: [history]}` guards on NodeList and GroupHealthObservation;
  GET /nodes/{node_id} returning NodeDetail (health[].history); and the
  capability keys node_link_preview, dns_stats, dns_upstreams and exit_ip under
  `resources.x-honk` and `paths.x-honk`. The rest of that branch is not taken.
- NodeDetail.health.items is fixed locally. Honk's schema redefines each
  item as an object with only `history`, which drops the Node health fields
  from the inferred response type. Here each item is `allOf` of
  HealthObservation and the `history` object, which is what the schema meant.
- HonkRevisionDetail.files inlines the `path` and `sha256` properties
  instead of a $ref into HonkRevision.sources.items, which openapi-typescript
  turns into a type that does not compile.

Regenerate src/api/types.ts with `pnpm gen:api`.
