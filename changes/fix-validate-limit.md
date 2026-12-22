Fixed

- Configuration files over 64 KiB are checked before they are written when honk accepts larger validation requests, instead of being written unchecked. Lite no longer refuses them for the size of the check.
