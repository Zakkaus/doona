Fixed

- Lite can sign out from the backend menu: a password session also ends on the backend, and a pasted token is removed from the browser.
- Lite's group editor opens when a node or subscription name contains an apostrophe or ends with a backslash; such entries are not offered as members.
- Lite shows names such as `constructor` and names that contain `$` or braces as they are written.
- Lite's Subscriptions page shows an error with a retry when the configuration cannot be read, instead of calling it read-only.
- Lite reports a change that was applied but could not be read back as applied, and closes the dialog after deleting selected nodes.
- Reloading, pausing or resuming from Lite no longer reports a failure when only the status could not be read afterwards.
- Moving a rule in Lite keeps each rule on its own line when the last one shares its line with the closing brace.
