Fixed

- A regex filter on the DNS cache keeps its rows while the list refreshes; their buttons wait until the new list is matched.
- The service rules dialog no longer says the lists are out of sync while they are still loading.
- Query again after adding a DNS rule asks with the upstream set to Automatic, so the answer shows the new rule.
- When the backend refuses to add, edit or remove a rule, the message names the line and the reason.
- A failed refresh of the backend's capabilities no longer replaces the Rules or Flows page, so an open rule dialog keeps what was typed.
- Adding service rules no longer returns to the Rules page after you have left it; the result shows as a notification.
- The menu of a rule managed by the outbound mode offers Edit outbound mode.
