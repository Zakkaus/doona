Pin: honk ea7a33b93 fixture + group delete from honk #597

SHA-256: 21c090b99def7a8a9ffdb355153cc517013718915386af6259662c3cd028131d

openapi.yaml is `crates/honk-core/tests/fixtures/native_api_openapi.yaml` from
daeuniverse/honk `main` at commit ea7a33b93, the merge of honk pull request 483
(byte-identical to the fixture at its earlier head ea137e95d),
with the deviations below. The hash above identifies this local bundle, not a
honk fixture commit or the contract shipped in a doona release.

Deviations from the fixture:

- DELETE /groups/{group_id} (deleteGroup), the group_delete operation kind and
  resources.groups.can_delete come from daeuniverse/honk pull request 597,
  still open; the fixture lacks them.
- Four x-honk endpoints and the node health fields come from the fixture on
  daeuniverse/honk `main` at 9ca740deb (added by honk pull request 641) and
  equal it: the paths /x-honk/exit-ip,
  /x-honk/nodes/preview, /x-honk/dns/stats and /x-honk/dns/upstreams; the
  schemas HonkExitIpVersion, HonkExitIpRow, HonkExitIpResult, HonkSocketError,
  HonkNodeLinkPreview, HonkDnsStats, HonkDnsUpstreams, HonkDeclarationSource,
  SingleProbeTarget and NodeDetail; HealthObservation.stability and the
  `not: {required: [history]}` guards on NodeList and GroupHealthObservation;
  GET /nodes/{node_id} returning NodeDetail (health[].history); and the
  capability keys node_link_preview, dns_stats, dns_upstreams and exit_ip under
  `resources.x-honk` and `links.x-honk`.
- The configuration compatibility report comes from the same fixture at
  9ca740deb: the schema ConfigCompatibility and ConfigValidationResult.x-honk,
  with its absence from an invalid result, equal it. Three `x-honk` objects
  carry only the compatibility members and require none, so a honk without the
  report still conforms: EffectiveConfig.x-honk omits `store` and is itself
  optional, `resources.config.x-honk` omits `store` and `create_include_in`,
  and `resources.config_validate.x-honk` omits `diff`.
- ProbeResultItem.socket_error comes from the fixture on daeuniverse/honk
  `main`, where it is required; here it is optional, so a honk without it still
  conforms.
- `resources.config_validate.x-honk.max_body_bytes` and the two descriptions that
  name it come from the fixture on daeuniverse/honk `main` at c8fe93f9b (honk pull
  request 647), where the field is required; here it is optional, so a honk
  without it still conforms.
- Datapath.x-honk.tcp_admission, tun_write_pressure_drops and xdp come from the
  fixture on daeuniverse/honk `main` at c8fe93f9b; all are optional, so a honk without them
  still conforms.
- POST /groups (createHonkGroup), the schema HonkGroupCreate and
  `resources.groups.can_create` come from the fixture on daeuniverse/honk `main`
  at 7ed19e31d. `can_create` is required there; here it is optional, so a honk
  without it still conforms.
- PUT /x-honk/config/sources/{source_id}/sections/{section}
  (replaceHonkConfigSection), `config_section_edit` under `resources.x-honk` and
  `links.x-honk`, and `resources.config.x-honk.section_edit` come from the
  fixture in daeuniverse/honk pull request 658 at e12256363, still open. The two
  `config_section_edit` members are required there; here they are optional, so a
  honk without them still conforms.
- NodesProbeTarget with its places in ProbeTarget, ProbeTargetResponse and the
  `resources.probes.targets` values, and the ProbeRequest rules that name it,
  come from the fixture on daeuniverse/honk `main` (honk pull request 641) and
  equal it. A backend that does not list `nodes` still conforms.
- PasswordSessionSettings, the `auth` member of RuntimeSettings and
  RuntimeSettingsPatch, and the `auth.session_lifetime_seconds` field come from
  the fixture in daeuniverse/honk pull request 607, still open. A backend that
  does not list the field still conforms.
- The other changes honk made to its fixture after ea7a33b93 are not taken.
- HonkRevisionDetail.files inlines the `path` and `sha256` properties
  instead of a $ref into HonkRevision.sources.items, which openapi-typescript
  turns into a type that does not compile.

Regenerate src/api/types.ts with `pnpm gen:api`.
