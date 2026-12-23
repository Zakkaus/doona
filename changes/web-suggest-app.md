Fixed

- Closing all connections no longer runs on while a device keeps opening new ones: it goes on with the other devices and UDP, and reports what is left as skipped.
- After the dashboard could not be saved, Cancel asks before the edited layout is discarded instead of closing the editor. Restoring the default panel does the same.
- Pressing Back while Settings asks about switching the backend profile no longer brings up a second question about the same unsaved changes.
