Fixed

- On dae, node and group probes send cold probes, which dae accepts, instead of failing with 422, and offer the probe kinds dae declares.
- On dae, the outbound mode, rule templates and new groups write to the module that owns the section, in dae's syntax and with dae's policies.
- On dae, node delete is offered only where dae deletes, filters continued on a `&&` line stay one filter, and `random` groups are no longer shown as manual selectors.
- Reload, suspend and other messages name the running backend instead of always saying honk.
