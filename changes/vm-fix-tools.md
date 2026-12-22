Changed

- A dashboard layout saved by 0.1.0-rc.8 or earlier is not carried over: Activity starts from the default preset.
- `make install` installs the licence texts and third-party notices instead of stopping with an error.
- Alpine and OpenWrt recipes accept `-alpha.N` versions.
- A file that downloads but cannot be cached still loads.
- The page loads images from its own files only, and Lite has a content security policy.
- The demo backend reports a missing node as `resource_not_found`, and its route trace agrees with its recorded flows for `geosite:cn`.
- `tools/conformance.mjs` reads the token from `DOONA_TOKEN` instead of `--token`.
