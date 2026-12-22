Changed

- The sign-in page names the backend's address beside the profile name.
- A pairing link for another backend is saved as a profile of its own, named by its host; the active profile stays as it was.
- In Settings, a token stays with the backend it was entered for: an address on another origin starts without one.
- Signing out in one tab signs out the other tabs of the same profile, and a Settings page left open there no longer saves the token again.
- Copied errors leave out share links, and the paths of addresses other than the backend's API.
- A 404 from the backend no longer ends a saved password session, and the sign-in button works again when the reload is declined.
- A backend's Retry-After is followed for an hour at most.
