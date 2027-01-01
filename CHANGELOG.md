# Changelog

This changelog follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

Entries live in [changes/](changes/) until release.

## [0.1.0-rc.11] - 2027-01-01

### Added

- Settings sets how long a password sign-in lasts, from one hour to 90 days, on a backend that offers it. (#806)
- When a configuration file holds a connection password, its routing rules, DNS rules and DNS servers can still be edited. This needs a honk that replaces one section of a file at a time. (#791)
- A Republic of China palette in blue and white, with its own words for page names, dashboard cards, log levels and statuses. On 1 January the home page names the founding day. (#810)
- The Policies page remembers the region filter of its node lists in this browser, after a reload too, and starts the other groups with it. A group with no node in that region lists all its nodes. (#800)

### Changed

- A URL pasted into the domain field of the trace simulation or the DNS query leaves only its host. The trace simulation also takes the port from it, and its port starts at 443. (#812)
- The sign-in page says once that it connects your own honk, and its field asks for "My honk backend URL". (#794)
- The Qiangguo palette uses its own words for page names, dashboard cards, log levels, failures and other status texts. (#799)
- The number of warnings at the top of the Configuration page counts repeats of the same warning once, like the list below it. The list still shows how often each one occurs. (#804)

### Fixed

- Between a phone and a wide screen, Activity's four value cards stay on one row. Upload no longer drops to a second row and stretches to the height of the outbound card. (#808)
- In English, the page names of the Qiangguo and Republic of China palettes are shorter, so the labels of the bottom bar on phones no longer run into each other. (#811)
- Test all on the Nodes page sends the nodes to honk together, so a list of more than 30 nodes gets its latencies at once instead of waiting on honk's limit of probe requests per minute. (#796)
- Opening a page while a new language is still loading no longer leaves message names such as `log.chart.title` on it when part of that language fails to load: doona keeps the current language and says the new one is unavailable. (#801)

### Removed

- The Liquid Glass palette is gone. A saved Liquid Glass choice changes to Glass. (#810)
- The Halloween palette is gone. (#810)

### Internal

- Browser tests that only measure positions run in the light scheme alone, duplicate tests are gone, and the CI shards use fresh timings. (#805)

## [0.1.0-rc.10] - 2026-12-24

### Added

- Device proxy scope on the Rules page sets which LAN devices may use the proxy: all, only the chosen ones, or all except the chosen ones. The others go direct. (#787)
- Groups can be renamed from their More menu. (#786)
- When a configuration file holds a listener secret, a group in it can still have its policy and interrupt switch edited. (#786)
- When the main file holds a listener secret, a new group can be created from individual nodes and groups. (#786)

### Changed

- The device proxy scope and service rules dialogs say when a listener secret in the configuration file keeps them from writing rules, and that moving it into its own included file lifts the limit. (#788)

## [0.1.0-rc.9] - 2026-12-23

### Added

- The top bar lists configuration backups and switches between them, on backends that keep earlier configurations. (#729)
- The Backups tab, formerly Backups and revisions, has a Switch button for each earlier backup. (#729)
- On a backend that names backups, the top bar lists named backups first. A backup's details show what switching to it changes in each file. (#729)
- Each Activity card can switch between the chart views that fit its data, such as area, line, bars, table, ring or list, and between sizes. (#734)
- The widget gallery on the Activity page and in the floating panel shows each card's views and sizes before it is added, and says how many of each card are placed. (#734)
- Connection and node rows have a "⋯" menu with the same actions as right-click and long-press. (#734)
- Addresses in the connections list and DNS log open a menu to copy them or look them up; private addresses are copied only. (#734)
- The rule in a connection row explains why the connection matched it. (#734)
- Hovering a dashboard chart updates the card's figure, and number tables mark the live row. (#734)
- The outbound mode card shows a read error with a retry button. (#734)
- The demo's sign-in page connects to your own backend, or shows the demo. (#728)
- When a doona served over HTTPS cannot reach an HTTP backend, the failure lists the `allow_origins` setting to add and the browser permission to grant. (#728)
- With a backend that reports each connection's source MAC address, the device ranking and the connections grouped by device count one device's IPv4 and IPv6 connections together, and a device filters its connections by its MAC address. (#717)
- A connection's details show its source MAC address, which can be given a name kept in this browser; the name replaces the device's address in the device ranking, groups and device filter. (#717)
- The exit IP card shows IPv4 and IPv6, and says why a family could not be read. (#742)
- Adding nodes from a link shows honk's preview of the pasted share links before they are added. (#742)
- A node's detail card shows its stability and recent latency. (#742)
- The DNS page shows honk's query counters, and query upstreams come from honk's effective upstream list. (#742)
- A group's More menu on the Policies page offers Delete when the backend advertises group deletion. While routing rules, the routing fallback, DNS upstreams, other groups, download routes or subscriptions still name the group, the confirmation lists each of them and nothing is removed. A group declared more than once or in a read-only file is refused with the backend's reason. (#725)
- Policies show each group's traffic, how often a Score group switched and what a speed test switched, with group facts folded under a disclosure. (#735)
- Nodes show each node's traffic, when each probe kind last tested it, and are grouped by region. (#735)
- Flows show where a flow dialled, its DNS transport and how long it lasted; duration and trace status are optional columns. (#735)
- Connections total the listed connections and show upload rate and owner UID. (#735)
- The overview shows the build time and the eBPF check time. (#735)
- Events count the buffered events in each kind option. (#735)
- Logs note the buffer sizes under the activity chart. (#735)
- Settings follow a geodata update that was started elsewhere. (#735)
- On phones, narrow dialogs and long searchable menus open as bottom sheets. (#743)
- The backend popover lists this session's notifications, newest first, and a failure's entry can copy its error. (#743)
- A press, a tap or Enter on a full chart pins a sample, and the tip then compares the hovered sample with it. (#743)
- Dashboard cards show why a value reads "—": the backend does not provide it, there is no permission, it could not be read, or it has not been queried yet. (#740)
- Hovering or tapping a card title shows when its data was last read and how often it is read. (#740)
- The advanced rule list shows how much each rule has uploaded and downloaded, on backends that report it. (#732)
- The configuration page's diagnostics list the settings honk skipped or only partly applied, each with its line, on backends that report them. (#747)
- The top bar's configuration menu saves the running configuration under a name and lists every saved one. Later changes stay with the save that runs, so they are still there after switching away and back. (#764)
- Back up now on the Backups tab saves under a new name and leaves the earlier save as it was. A name another backup already uses is refused. (#764)
- Naming an older backup while the running configuration has no name saves the running one too, as Current configuration. (#764)
- A notice that stands on a page, such as a turned-off log or a read-only configuration, can be closed, and stays closed for that backend until its cause changes. (#767)
- The DNS page and the DNS rules tab link to each other from the page heading. (#749)
- DNS routing rules written directly in honk's `dns.routing` section can be added, edited and removed on the DNS rules tab. (#757)
- The DNS rules tab also lists honk's DNS routing rules, node address rules and each resolver's response rules; the last two are read only. (#750)
- The DNS page has an Upstream servers tab that lists the servers of the configuration and adds, edits and removes them. A server that DNS rules, fallbacks or resolvers still name is not renamed or removed; the dialog lists those lines. (#774)
- A flow's detail says why each group chose its member, with the previous member, the tolerance and the compared candidates where the backend reports them. (#751)
- The Nodes table has a sortable Stability column showing how many of a node's last ten probes succeeded, on backends that report it. A phone shows the figure in the node's details only. (#766)
- When a node test fails and honk reports why the first hop could not be reached, the message says the reason and the address dialled. (#753)
- The list of configuration backups and the switch menu say which backup a switch restored. (#761)
- Backups have a Rename button in the list, on a backend that names backups and when you may switch between them. (#761)
- Each routing rule on the Rules page has a Pause button, and Resume once it is paused. A paused rule keeps its place in the list and stays in the config file as a `# doona:paused` comment, which has no effect and which doona's Android app reads as well. (#773)
- A Score group's selection basis lists each member's probe delay, failures in a row, avoided targets and sustained rates, and says when a member is excluded or still being evaluated. It replaces the ranking by sorting latency, which honk does not report, so the basis never showed. (#752)
- With a backend that can write a node as a share link, a node's row menu copies that link. (#748)
- The Nodes entry in the navigation shows a red dot when a subscription has expired, expires within three days or has used 90% of its traffic, until you open the Nodes page. The subscription's card there tones its expiry date. (#768)
- The traffic chart names the highest download and upload rate of the shown period, the one honk records before thinning its history. (#771)
- The memory chart draws eBPF kernel memory as its own line when honk reports it. (#771)
- Add a WireGuard node by pasting its configuration file or filling in its fields, on a backend that reads WireGuard links. (#782)
- Lite also edits an existing WireGuard node in the same form. (#782)

### Changed

- The node name column no longer takes twice the spare width, so the groups column shows more group names before folding the rest into +N. (#720)
- The sign-in page names the backend's address beside the profile name. (#775)
- A pairing link for another backend is saved as a profile of its own, named by its host; the active profile stays as it was. (#775)
- In Settings, a token stays with the backend it was entered for: an address on another origin starts without one. (#775)
- Signing out in one tab signs out the other tabs of the same profile, and a Settings page left open there no longer saves the token again. (#775)
- Copied errors leave out share links, and the paths of addresses other than the backend's API. (#775)
- A 404 from the backend no longer ends a saved password session, and the sign-in button works again when the reload is declined. (#775)
- A backend's Retry-After is followed for an hour at most. (#775)
- A dashboard layout saved by 0.1.0-rc.8 or earlier is not carried over: Activity starts from the default preset. (#776)
- `make install` installs the licence texts and third-party notices instead of stopping with an error. (#776)
- Alpine and OpenWrt recipes accept `-alpha.N` versions. (#776)
- A file that downloads but cannot be cached still loads. (#776)
- The page loads images from its own files only, and Lite has a content security policy. (#776)
- The demo backend reports a missing node as `resource_not_found`, and its route trace agrees with its recorded flows for `geosite:cn`. (#776)
- `tools/conformance.mjs` reads the token from `DOONA_TOKEN` instead of `--token`. (#776)
- Apply on the configuration page first lists the lines it changes in the file, and writes only after confirming. (#754)
- With no DNS log, the statistics give the failure rate from honk's counters, of all queries since it started. (#758)
- With a backend that reports each flow's source MAC address, the flow map by device counts one device's IPv4 and IPv6 flows together and labels it with the name given to it on the Connections page. (#759)
- A page or widget without data because a feature is off names what is missing, why, and how to turn it on. (#749)
- With TUN or XDP, the Datapath card shows the routing state, TUN output drops or the XDP state, queue count and failed attachments, and its help no longer describes eBPF checks. (#772)
- Choosing a configuration in the top bar switches to it at once, and the notification offers to switch back. A confirmation opens only when the config file has unsaved changes, the running configuration is not backed up, or the switch fails. (#762)

### Fixed

- On dae, node and group probes send cold probes, which dae accepts, instead of failing with 422, and offer the probe kinds dae declares. (#722)
- On dae, the outbound mode, rule templates and new groups write to the module that owns the section, in dae's syntax and with dae's policies. (#722)
- On dae, node delete is offered only where dae deletes, filters continued on a `&&` line stay one filter, and `random` groups are no longer shown as manual selectors. (#722)
- Reload, suspend and other messages name the running backend instead of always saying honk. (#722)
- The widget gallery waits for its samples and then draws every preview with its tile, so no Add button moves while the gallery opens and a press on it is not lost. (#737)
- A node's latency shows its latest TCP data result, so an older failed background check no longer hides a later successful probe. (#721)
- Global and Direct mode no longer send LAN and multicast traffic to the selected outbound, so a router running honk stays reachable. (#724)
- Choosing a value in a selection list with the keyboard, inside an edit dialog, keeps focus on the list button instead of moving it to the dialog. (#738)
- A pinned policy group shows its pinned status with the health lights, so a long current node name no longer overlaps it. (#712)
- In Safari, the controls inside a folded section on the Policies page no longer lie over the card below, so that card's buttons can be pressed. (#739)
- Configuration files over 64 KiB are checked before they are written when honk accepts larger validation requests, instead of being written unchecked. Lite no longer refuses them for the size of the check. (#770)
- The Rules page Trace button stays on the form row in Safari instead of dropping to its own line. (#741)
- Lite can sign out from the backend menu: a password session also ends on the backend, and a pasted token is removed from the browser. (#776)
- Lite's group editor opens when a node or subscription name contains an apostrophe or ends with a backslash; such entries are not offered as members. (#776)
- Lite no longer alters names that contain `$` or braces, or names such as `constructor`. (#776)
- Lite's Subscriptions page shows an error with a retry when the configuration cannot be read, instead of calling it read-only. (#776)
- Lite reports a change that was applied but could not be read back as applied, and closes the dialog after deleting selected nodes. (#776)
- Reloading, pausing or resuming from Lite no longer reports a failure when only the status could not be read afterwards. (#776)
- Moving a rule in Lite keeps each rule on its own line when the last one shares its line with the closing brace. (#776)
- A Lite page that the backend does not support shows the page's description and the same margins as the other pages. (#776)
- Typing an apostrophe, or a backslash at the end, in the keywords that bind a subscription to a group in Lite marks the field instead of breaking the page. (#776)
- Lite's group list keeps group names readable in narrow windows: a long policy label now wraps instead of squeezing the name away. (#776)
- A regex filter on the DNS cache keeps its rows while the list refreshes; their buttons wait until the new list is matched. (#777)
- The service rules dialog no longer says the lists are out of sync while they are still loading. (#777)
- Query again after adding a DNS rule asks with the upstream set to Automatic, so the answer shows the new rule. (#777)
- When the backend refuses to add, edit or remove a rule, the message names the line and the reason. (#777)
- A failed refresh of the backend's capabilities no longer replaces the Rules or Flows page, so an open rule dialog keeps what was typed. (#777)
- Adding service rules no longer returns to the Rules page after you have left it; the result shows as a notification. (#777)
- The menu of a rule managed by the outbound mode offers Edit outbound mode. (#777)
- A configuration whose files together exceed the request size limit can be validated and saved again: only the main file and the edited one are then sent for the check. (#756)
- The DNS statistics stay available for honk's counters and cache when the backend keeps no DNS log. (#749)
- The panel editor stays open and says so when the browser cannot store the layout, instead of closing as if it were saved. (#776)
- On Activity, "Replace it" no longer writes an older draft after further edits to the layout. (#776)
- Editing a node whose name contains `&` keeps the whole name. (#776)
- Clearing a subscription option removes only that option when its line also holds a brace or another option. (#776)
- An answer cut off while waiting for a reload or another operation is asked for again instead of reported as a failure. (#776)
- Usage cards show each day once and count both passes of a repeated hour when the clock changes. (#776)
- Memory history on Overview links to the Resources card. (#776)
- Discard changes closes its question when Back was pressed while it was open. (#776)
- The widget gallery loads its previews again after a failed load, and offers a reload when doona was updated. (#776)
- In the Qiangguo palette, the keyboard focus ring shows clearly on the red top bar. (#777)
- In the Glass palettes, the buttons on a toast stay readable, and tags, linked tiles and the filter switches over the wallpaper respond to the pointer as in the other palettes. (#777)
- A table row shows that it is pressed while the pointer is over it. (#777)
- On touch screens the version button in the side navigation is as tall as the other controls, and a toast's close button is square. (#777)
- An error in a confirmation, such as the one that removes nodes, offers the backend's own words under Details, as other errors do. (#777)
- The outbound share chart gives an outbound whose share is above zero but under half a percent a slice too, instead of leaving it out. (#777)
- Errors of adding and removing nodes show as an alert, like errors elsewhere, and so does a failed connection test or save of a backend. (#777)
- The link to the DNS configuration in the rule dialog and the geodata link of a refused template carry the arrow other links to a new tab have. (#777)
- In an exported table, a name that starts with `=`, `+`, `-` or `@` begins with an apostrophe, so spreadsheets show such names as text. Numbers stay numbers. (#777)
- Signing in to another backend with a password, or deleting the backend a password session belongs to, also signs the old session out. (#779)
- A recorded name that holds a comma or a space no longer starts a rule for several names. (#779)
- The group editor stays responsive with very long node names and with many nodes of one name; a name over 256 characters counts as not matched by a pattern in its preview. (#779)
- A reason code that only a newer honk sends, for a node switch or a skipped link, no longer breaks the page. (#776)
- Remove selected counts only the nodes the batch removes, so proxy chains are left out. (#776)
- A list filtered to a proxy chain follows its rename. (#776)
- The XHTTP download port takes a whole number from 1 to 65535. (#776)
- Undo after a refused group save no longer makes the next save fail again. (#776)
- A new group's page no longer opens when its dialog was closed before the group was created. (#776)
- The connections Traffic tab shows its own loading, error and truncated state. (#776)
- Back leaves a connection's details instead of stepping through every selected row. (#776)
- An empty log list shows the chart card's note instead of a blank block. (#776)
- Copying an address, target or node name says when it fails. (#776)
- Global settings offer Keep changes when the file changes on disk under a draft. (#776)
- A group's running configuration names its members, exit node and UDP-follows-TCP setting instead of showing raw field names. (#744)
- Long choices in a picker cut with an ellipsis instead of running into the next button. (#782)
- Lite lists the built-in nodes direct and block in their own "Built-in" group instead of among subscription nodes. (#782)
- A dashboard card whose data this backend does not provide says so in its body instead of showing only a dash. (#782)
- Lite's node table shows the latency column at a window width of 1280 pixels. (#782)
- The group dialog's node, default member and final outbound pickers name each node's subscription and can be searched by it. A repeated node name is listed disabled instead of hidden. (#778)
- Adding a DNS rule from the DNS log, a query result or the cache no longer writes a `request` block into honk's flat `dns.routing` section, which honk refuses; the rule goes into the flat list, and held rules for it show on the DNS rules tab. (#760)
- The Telegram DNS rule added with service rules goes into the flat list too. (#760)
- On a phone, the buttons at the bottom of a dialog have equal widths and centred labels. (#763)
- The dashboard's resources card with sparklines lists each memory figure once, in the chart's legend. (#781)
- A dashboard changed in another tab shows on return to Activity instead of the earlier layout. (#781)
- Switching to a backend profile that was deleted in another tab while Settings asked about unsaved changes keeps the current profile and says so. (#781)
- Closing all connections no longer runs on while a device keeps opening new ones: it goes on with the other devices and UDP, and reports what is left as skipped. (#780)
- After the dashboard could not be saved, Cancel asks before the edited layout is discarded instead of closing the editor. Restoring the default panel does the same. (#780)
- Pressing Back while Settings asks about switching the backend profile no longer brings up a second question about the same unsaved changes. (#780)
- Lite: a group with many nodes shows them in pages. (#780)
- Lite: editing pasted share links or closing the panel stops the check of the old text instead of letting it keep sending requests. (#780)
- Lite: the subscription add, edit and delete dialogs return focus to the control that opened them. (#780)

### Internal

- The vendored API contract, its generated types and the demo data follow the honk netstack contract. No screen changes. (#731)
- Module files whose names differed only in letter case from a sibling are renamed, so the app builds on macOS and Windows, and `pnpm check` now rejects such pairs. (#733)
- Two browser tests read the newest toast instead of the one before it, which made them fail on a slow machine. (#765)
- Keyboard focus rings, the shell's maximum width, the table header's height and the navigation group colours now each come from one declaration; nothing looks different. (#780)
- The dashboard cell in the widget gallery's previews is the component library's own. (#780)

## [0.1.0-rc.8] - 2026-11-27

### Added

- The group editor has an experimental Exit node field on honk. It offers the nodes a proxy chain can tunnel through, and writes the group's `exit` to the configuration. A group's details show its exit. (#703)
- A subscription whose refresh honk rejected because a proxy chain hop or group exit would name a removed or duplicated node says so beside its status, and that the previous nodes stay in use. (#703)
- honk's group exit diagnostics read in the page language where a configuration write is refused. (#703)
- The Add node dialog has a Proxy chain mode that picks 2 to 4 existing nodes from entry to exit, checks each hop's position against its protocol, and writes the chain to the main configuration file. A chain's Edit action opens the same fields, and a rename updates the groups that name it. (#702)
- Node details list a proxy chain's hops with their protocol and latency, flag a hop that names no node or several, and say whether UDP is ruled out by protocol or depends on node settings. (#702)
- Proxy chains show as "Proxy chain" in the node list and can be tested by HTTP and DNS. A group TCP connect test no longer counts a chain member as a failure. (#702)
- honk's proxy chain diagnostics read in the page language where a configuration write is refused. (#702)

### Changed

- License doona under AGPL-3.0-only and require modified versions offered to users to provide corresponding source code, including when offered over a network. (#699)

### Fixed

- Renaming a node also renames the proxy chain hops and group `exit` fields that name it. (#701)
- Removing a proxy chain deletes its line from the main configuration, which honk's node API cannot do. (#701)
- Removing a node or proxy chain that a group, proxy chain or DNS upstream still names is refused, and the dialog lists those names. (#701)
- A node cannot be renamed to the name of a proxy chain. (#701)

## [0.1.0-rc.7] - 2026-11-24

### Added

- A connection's detail panel shows the subscription its node came from on a row under the chain, and the connection filter matches it. (#692)
- The connection detail panel groups its fields into route, connection, traffic and source sections, the route first, each field on one line beside its label; fields a connection lacks or does not know are left out, and traffic shows each total with its rate. (#692)
- Geodata automatic updates can run daily at a set hour, the default on honk versions with cron schedules; another cron expression shows read-only with a switch to daily. (#683)

### Fixed

- The routing templates no longer send `geosite:google-cn` directly. That list holds `www.gstatic.com`, which serves the YouTube TV interface icons and fonts and is unreachable from mainland China, so those icons stayed blank. Routing written by an earlier template is still recognised as that template. (#695)
- The overview now explains on-demand flow recording and the Off mode instead of only naming them, and says how to record without a client. (#681)
- A write refused over a restart-only setting the configuration does not state now says so, instead of reporting a change nobody made. (#681)
- Traffic and memory charts start their grid and fill at the card's text edge and end them together, with the value labels right-aligned at the plot's end. The traffic chart draws download and upload as two stacked plots over one time axis, each with its own scale, so upload no longer lies flat under download. Each plot is about 80px tall with at most two value labels. Each series marks its average with a faint dashed line and its peak with a dot, and the tooltip is a compact table of the time over each series' current value, peak and average; the legend shows only each series' name and current value. Value axes tick at round numbers, the traffic plots from zero and memory over the range its data spans, and time labels sit at round times without crowding each other or the plot's ends. The plots take the rest of the card's height, so neither the chart card nor the card beside it leaves an empty band, and a legend that wraps takes its room from the plot instead of growing the row. The tooltip opens over the page, so the card neither cuts it off nor has its header covered. The value labels take only the width of the widest one. (#690)
- A card below the screen keeps its loading height until it loads, so the cards under it no longer move, and the outbounds donut sits in the middle of a card its row makes taller. (#690)
- Value tiles on the Activity page draw their sparklines from one column, so tiles of one width have sparklines of one start and width. (#690)
- The side navigation keeps one row pitch from a section header to its first page. (#690)
- Card titles share one title line, so titles in a row sit on one baseline whether or not a control is beside them. (#690)
- The Activity page's first row takes the column lines of the rows below, and each card keeps its label and controls on one line at every width: a narrow card drops its label's icon, then shows the icon alone with the label as its tooltip, and a segmented control too wide even then turns into its picker. The status card's text sits on the same title line as the other labels. (#690)
- The Apply button sits the same distance from the global outbound picker as from the mode switch. (#690)
- The Overview page's datapath and backend cards take the column lines of the cards above them, as do the two-to-one rows on the DNS page. (#690)
- Links and quiet buttons that end a line of a card end their text at the card's edge. (#690)
- A table in a card starts its first column's text at the card's text inset, its frame hanging into the card's padding. (#690)
- In a dialog whose body scrolls, fields end where the footer's buttons end when the system shows classic scrollbars. (#690)
- A chart's plot shows a focus ring only for keyboard focus, not after a click or under a pointer. Its top value label sits inside the plot, level with the figures beside it, and its axis labels are larger; axis labels, legends and figure labels use the palette's secondary text that holds 4.5:1. (#690)
- Activity and dashboard cards use four text styles: bold card titles, bold values, regular labels in the body size, and smaller secondary text for axis labels, times and percentages. Each ranking row shows its share apart from its traffic, and the outbound list's traffic is bold and aligned. (#690)
- Subscriptions can be added and renamed under any name the configuration can quote, such as a Chinese name, up to 64 characters; the add dialog shows why a name is refused on its name field. (#689)

### Internal

- The demo backend reports honk v0.1.0-beta.6. (#691)

## [0.1.0-rc.6] - 2026-11-09

### Added

- Nodes named only by a flag emoji, such as "🇭🇰-家宽" or "🇰🇿 01", now count toward that region in the region picker and region groups, for the flag of any country. (#677)
- The group dialog lists only the regions that have nodes, plus the ones already selected. (#677)
- Kazakhstan, Austria, Belgium, Luxembourg, Czechia, Romania, Iceland, Chile, Colombia, Saudi Arabia, Pakistan, Nigeria, Egypt and Cambodia are also detected by name. (#677)
- Routing rules can match the source device by MAC address, in the standard app next to the geosite and IP conditions. (#678)

### Changed

- The group picker recommends Score, the policy honk's own shipped configuration uses, and new groups and the configuration templates start with it instead of the lowest-latency policy. (#679)
- The load-balance policy says that it rotates nodes per connection, so sign-ins and Cloudflare checks may break. (#679)
- The first load downloads less: the group filter regex converter loads with the Policies page. (#674)
- The first load downloads less: each palette other than Rosé Pine loads its stylesheet only when it is in use. (#674)

### Fixed

- After a group latency test, the toast says why members are unknown: timed out, unresolved, cancelled or other. (#676)
- The "Available only" switch on a policy group's nodes stays on after a reload. (#669)
- A subscription that failed to download says at which step, and through which node and group the download went. The status on its card gets a help button that explains the failure. Older engines keep the short message. (#672)
- The Lite edition words the failure in the interface language instead of showing the engine's English message. (#672)
- The ad, QUIC and NetworkManager options on the routing mode card are disabled, with a note saying why, until a mode is chosen; before, they took changes that Apply could not write. (#671)

## [0.1.0-rc.5] - 2026-11-02

### Added

- The Add node dialog can join the new nodes to groups in the same step. If joining fails, the nodes stay added and Add to group on the row remains. (#650)
- The add node dialog has a Manual tab: choose a protocol (including AnyTLS and Juicity) and fill in the server, credentials, security and transport fields, and doona builds the share link, shows it for copying, and adds the node through the same path as a pasted link. (#652)
- The add node dialog is now called Add node, since it takes a pasted link or manual fields. (#652)
- VMess links with the aes-128-gcm cipher are built in the form honk reads; they were refused as an invalid configuration. (#652)
- Pasted links are checked against the schemes honk reads: SOCKS4, SOCKS4a and Hysteria are accepted, and HTTP, HTTPS, SSR and Trojan-Go links, which honk refuses, are rejected up front. (#652)
- Settings → Appearance has a switch that hides the count of off features on the Activity status card, which then shows View details; the choice is kept in this browser. (#658)
- The Manual tab of the add node dialog offers the XHTTP transport for VMess, VLESS and Trojan, with its path, HTTP host and mode. (#654)
- The Manual tab has an Advanced section with the options honk reads from a share link: ALPN for TUIC and XHTTP, pinSHA256, ECH config, the Shadowsocks plugin and its options, VLESS packet encoding and mux, the Hysteria2 bandwidth, port hopping, MTU and window settings, and the AnyTLS idle session settings. (#654)
- The manual node fields no longer make a link that honk rejects: VLESS flow is offered only over TCP with TLS or REALITY, a REALITY public key is required, and ALPN shows only for TUIC and XHTTP. (#654)
- Policy group member tiles name the subscription each node comes from, and the member filter matches that name. (#644)

### Changed

- Help links in both editions open the manual on daeuniverse.org/doona, in the interface language. (#662)
- Lite shows About as the last section of Settings instead of in the backend menu. (#641)
- Manual policy groups fold under the current member like automatic ones, and each group keeps the fold its reader left it in. (#647)
- A folded group's summary names only the current member; the card's header already counts the available ones. (#647)
- Tags take the height, inset and corner of S2's TagGroup at its default M, with no border, so they line up with the buttons and fields beside them. (#647)

### Fixed

- Dark Reader leaves doona alone: the page draws its own light and dark themes, and the extension had judged it light before the theme loaded and recoloured it. (#651)
- Two fields in one dialog row, such as a server's address and port, a subscription interval and its unit, or a rule's outbound and position, now fill the row to the dialog's edge. A field with a fixed width keeps it; on a phone the row wraps with each field on its own line. (#653)
- The XHTTP node options sit side by side where they pair up, and their fields are spaced as the rest of the add dialog is. (#653)
- A refused group, node or mode edit now says which line of which file failed and why, as the rules panel does, instead of only that validation failed. (#657)
- A link into a setting, a card or a policy group now scrolls to what it names, keeps it in view while the page above it loads, focuses it and outlines it for three seconds, also after a mouse click. The Activity status card sends you to the list of features that are off, the Overview's history and outbound counters to their Activity cards, the Probes card's health checks link to the check fields in Configuration, and Configuration validation to the diagnostics panel. (#659)
- A press on a hub page link that moved a few pixels no longer starts dragging the link; the page opens and no label is selected. Links styled as buttons are not draggable, and button labels cannot be selected. (#649)
- The current hub page keeps the quiet button's rounded corners when hovered. (#649)
- A page's first-load skeleton now starts where the loaded page does: a direct load draws the page's heading and its own skeleton shape instead of a generic pair of cards, so nothing jumps when the page arrives. (#655)
- Page tab rows load as the real segmented tab row with their labels instead of one bar. (#655)
- Framed tables, fact strips, caption lines and right-aligned toolbars in a page skeleton follow the loaded page, and the connections, logs, DNS, flows and configuration first-read skeletons match their content's boxes. The configuration page no longer switches tabs when its first read arrives. (#655)
- The Activity, status, nodes, policies, routing rules, DNS and settings skeletons now match their content on wide screens, tablets and phones: the dashboard draws the default layout's cards from startup, the status row wraps as the loaded one does, and a fact strip no longer takes an extra row while it loads. (#655)
- A page's skeleton, once it shows, stays visible while startup, the page's code and its first reads follow one another, instead of disappearing and waiting another 150ms at each step; a page opened later, or a part that waits again, counts its own 150ms. (#655)
- The startup screen draws the page the shell is about to open, the saved start page or Settings on a first run, and the page opens at the offset the startup skeleton was scrolled to only when it is the same page. (#655)
- Service rules go above regional rules such as `geosite:gfw` and `geosite:cn`, and game services above an all-games rule, so those rules no longer catch the traffic first. (#642)
- The service rules dialog shows the outbound of a service's existing rule instead of a checked box, and marks games that an all-games rule already sends to the chosen outbound. (#642)

### Internal

- doona releases no longer attach honk builds: honk's own releases embed doona, and the doona notes link the matching honk release. `tools/fetch-honk.mjs` and its tests are removed, and the install guide points to honk's releases. (#640)
- The configuration export, import and revision routes, the restart command and the restart-only global settings come from the engine adapter, so the app and Lite no longer name honk outside `src/api/engines`. An engine doona does not know offers no configuration history, shows no restart command, and Lite offers it no global settings forms. (#646)
- The suggested backend port is named as the native API's default port, and the retired API names that block sign-in are kept in one list. (#646)

## [0.1.0-rc.4] - 2026-10-30

### Added

- A bug-icon report button opens doona's issue tracker in a new tab: first among the standard app's top-bar actions and at the bottom left of the lite sidebar, next to the theme and language buttons. It has no text; the accessible name and tooltip say "Report a problem". (#630)
- Lite About shows the name, version, guide, GitHub and release links, and the connection address and backend. (#630)
- Empty rule, DNS, group-member and copy-member states now offer guidance; the routing `must` control has supporting text. Group and subscription deletion text explains staged changes, and bulk node deletion lists the selected names. (#630)
- Select nodes to test their latency together, including subscription and include-file nodes, or remove selected manual nodes with one confirmation. Closing the dialog stops further removals, and failed nodes remain selected for retry. Ctrl or Cmd+A selects every listed node, and the shortcut help lists it. (#635)
- A Halloween palette under Other: pumpkin orange on warm parchment by day and on a deep purple night after dark, with a small jack-o'-lantern, bats, a black cat or a spider web in the corner of each card. The duck wears a witch's hat in the top bar, on the sign-in page and in About; running reads Haunting, unavailable and degraded read Cursed, and light and dark read Daylight and Midnight. Its styles, art and logo load only when the palette is chosen. (#636)
- Add common service rules without replacing existing rules. Existing and unavailable services appear as disabled choices. Hold rules for review or apply them immediately; either action closes the dialog ([#619](https://github.com/Zakkaus/doona/issues/619)). (#623)

### Changed

- Lite groups manual node fields into connection, transport and TLS, and collapsed advanced sections, with explanations of field behavior and defaults. (#633)
- Lite backend Settings explains honk configuration effects and defaults, including compatibility-only settings, and labels boolean values as enabled or disabled. (#633)
- Lite guides empty node-group destinations and Global routing targets to Groups through the existing draft guard. Nodes already present in every editable group show a Close-only footer. (#633)

### Fixed

- Lite's logo shows the yellow beak and feet again, matching the standard logo. (#634)
- Lite's skip link focuses the main content without changing the current route. (#633)
- Lite's rule tester and Settings dialog return keyboard focus to their opening controls when closed. (#633)
- Lite node rows show a continuous, theme-coloured keyboard focus ring above pinned columns while mouse-operated dialogs return focus without a row ring. (#621)
- Lite keyboard focus rings use the neutral theme colour instead of yellow. (#621)
- Lite segmented controls no longer show a double border. (#621)
- Lite page descriptions and content no longer flash or jump after loading. (#621)
- A routing block that holds only a `default:` fallback counts as holding no rules, like `fallback:`. (#628)
- The service picker recognises a fully quoted rule such as `domain('geosite:telegram')` and no longer inserts the service again. (#628)
- The service picker no longer queues `domain(geosite:steam@cn)` when a held rule already has it. (#628)
- The service picker puts a game service such as Steam above an existing all-games rule, so that rule no longer takes its traffic first. (#629)
- A connection test that cannot reach the backend shows the network or cross-origin advice again, with a link to the matching docs section, instead of HTTP 0. (#631)
- Missing offline files, refused routing templates, locked group edits, failed geodata saves and updates, and lost persistence on System status link the docs section that explains the fix. (#631)
- A refused template whose write needs no geodata still links the docs on files the configuration needs. (#631)
- System status keeps the backend's reason for an unavailable state database or state cache. (#631)
- Lite links the docs from read-only notes, unavailable pages, refused and rejected changes, failed latency tests and route tests, failed subscription updates, and a disconnected, degraded or failed backend. (#631)
- Lite toasts and banners keep the validator's or backend's reason for a rejected change or a failed operation, a failed subscription update shows its last error, and the backend menu shows why it is disconnected, degraded or failed. (#631)
- Lite pages for a feature the backend does not offer say what the page needs and link its requirements. (#631)
- Applying a rule template keeps the Block ads, Block QUIC and NetworkManager rules that custom routing already holds. (#627)

## [0.1.0-rc.3] - 2026-10-28

### Added

- Lite detects honk on the page origin, connects when anonymous access is allowed, and otherwise opens the matching sign-in step with an option to use another backend. (#611)
- Lite connection help identifies the honk native API root and explains anonymous access; sign-in text covers password sessions and tokens. (#611)
- Lite served by honk or self-hosted no longer offers the demo; the demo site opens straight into it. (#611)
- System status lists more features that are off, such as editing rules or groups, import and revision history, and geodata sources, each with the setting or start-up option that turns it on and a link to its requirements. (#604)
- The read-only help on Configuration and on the outbound mode gives the same explanation as System status, with the setting that turns writes on and a link to the requirements. (#604)

### Changed

- Help links in doona and doona lite open the documentation at https://doona.daeuniverse.org/. (#600)
- The README defaults to Traditional Chinese, with the English text in `README.en.md`, and the archives and packages ship both. (#603)
- Use 600-weight page and section headings with compact header spacing in doona lite. (#610)
- Pair Figtree with system Chinese fonts and retain stronger Chinese button labels in doona lite. (#610)
- Use subtle neutral selection fills and 1 px emphasized borders for routing cards, group rows and segmented controls; reserve duck yellow for keyboard focus. (#610)
- Give primary actions dark neutral fills in light mode and light neutral fills in dark mode, with contrasting text and the same 8 px corners as other controls. Destructive actions retain red with matching corners. (#610)
- Give the sidebar and content a shared background with a 1 px divider, while keeping md segmented controls, control heights and aligned page-header actions. (#610)

### Fixed

- Retry failed catalogue stages without losing the loaded language, and wait only for the requested stage and its prerequisites. (#613)
- Copying from an open dialog puts the text on the clipboard instead of reporting success with nothing copied. (#613)
- Lite copies share links and restart values over a plain-HTTP router address, and reports when copying fails. (#613)
- Keep folded editor tools beside the source actions instead of in a separate row. (#612)
- Render translated pages with fallback fonts after a three-second wait when optional fonts stall. (#613)
- Keep all node columns reachable in narrow lite tables. (#609)
- Wrap lite subscription node descriptions within the visible table width. (#609)
- Open lite node row menus above their triggers to keep pagination clear. (#609)
- Label compact lite node latency values and truncate protocol/source details to one line. (#609)
- Show the node import validation message once in the lite dialog footer, without an empty preview gap. (#609)
- Keep lite dialog fields reachable by scrolling above the footer on short screens. (#609)
- Align the lite subscription expand/collapse control with the search field and list on phones. (#609)
- Hide lite pinned-column edge shadows on both sides while retaining pinning and opaque cell backgrounds. (#609)
- doona lite: at mid window widths the groups list keeps each group name beside the details panel, and the latency is no longer cut off. (#607)
- Prevent clicks on cached page actions from being lost when a refresh starts after navigation. (#613)
- On the phone and tablet layouts, popovers stay between the top bar and the bottom navigation bar instead of running under it. (#606)
- Rule templates refuse a file only when its experimental native_api or clash_api section holds a secret or a nested section, as honk does, rather than whenever such a section exists. (#601)
- System status no longer says that flows set to Off are recorded on demand; it tells the Off mode in Settings apart from recording on demand and from a configuration that forbids recording. (#601)
- Geodata hints name the assets.geodata.geosite and assets.geodata.geoip keys in an assets section, and say that honk refuses them together with the older experimental.native_api download URL keys. (#601)
- A source whose text does not match its hash is described as incomplete, and as redacted only when the backend masked listener secrets. (#601)
- Simplified Chinese names a policy group 组 and Traditional Chinese 群組 everywhere, instead of mixing 群组 and 策略組 into a few labels. (#598)
- Load each translation stage's Noto glyphs before rendering so Traditional and Simplified Chinese card titles do not mix web-font and system-font weights on a cold load. (#613)
- Preserve backend response fields named `__proto__` when updating cached data. (#613)
- Clear derived connection rates when byte counters reset or become unavailable during a rapid refresh. (#613)
- Wait for pending catalogue sections before switching back to a previously loaded language. (#613)
- Preserve a group's all-node membership when changing its policy in lite. (#613)
- Keep inline node, subscription and routing declarations separate when adding or duplicating entries in lite. (#613)
- Keep subscribed-node group bindings scoped to their source when provider metadata is unavailable. (#613)
- Make demo API reads and mutations respect unavailable capability flags. (#613)
- Reject invalid DNS-log source filters instead of returning unfiltered records. (#613)
- Preserve bare source IPs and IPv6 destinations in demo flow evidence, and count UTF-8 bytes when paging DNS logs. (#613)
- Release dashboard tile references on unmount and prevent drag listeners from accumulating across repeated keyboard drags. (#613)
- Release unread response bodies after authentication probes and successful or already-ended session logout. (#613)
- Release decoded wallpaper bitmaps when canvas creation or drawing fails. (#613)
- Settings tabs in a narrow lite window no longer show a scrollbar; they use the Astryx tab row with overflow arrows. (#616)

### Internal

- The root's `data-scrolled` attribute has one scroll listener, in the shell, instead of a second one the Glass palettes added and never removed. (#597)
- Reduce repeated tag, chart, configuration, gallery and traffic projection work. (#613)
- Share icon wrappers and subscription name quoting. (#613)
- Remove obsolete UI, shell, store and feature exports, helpers, forwarding paths and state. (#613)
- Share region-name matching and the clipboard helper between the standard and lite apps, and compose the existing toolbar and divider components. (#613)
- Remove unused lite code, translation entries and unconsumed exports. (#613)
- Lite styles Astryx components only through its theme slots, documented tokens and table plugin, and renders loading placeholders with its Skeleton. (#616)

## [0.1.0-rc.2] - 2026-10-27

### Added

- Build and deploy doona with the Lite demo at `/lite/`, with separate demo badges and service worker routing. (#568)
- doona lite, a simple config editor in `apps/lite` for groups, subscriptions, nodes, routing and DNS, in light and dark themes, with every change reviewed in plain words before it is written. (#566)
- Paste several node links at once and test all filtered nodes with automatic latency sorting. (#570)
- The route trace takes an optional firewall mark among its advanced fields, in decimal or 0x hexadecimal, so `mark()` rules can be decided. (#592)

### Changed

- A first run opens Settings on a connect card: backend URL, Token, Test connection as the main action and the built-in demo data as a secondary choice. (#572)
- The floating widget panel starts collapsed. On pages other than Activity and Overview, an open panel along the content edge keeps a column of its own, so tables and fields end beside it instead of under it. (#572)
- On phones, a hub's sibling pages are drawn as tabs over a divider, apart from the page's own segmented tabs, and a scrolling tab bar fades its cut end more clearly. (#572)
- The Connections and Nodes list tabs are named List instead of repeating the page name. (#572)
- On touch screens, icon buttons, help triggers and number steppers take a 44px hit area without changing their drawn size. (#572)
- A page left with a row open in its side panel is kept like any other page, so going back shows it as it was left. (#583)
- Up to four pages you left recently stay as they were, so going back to one shows it at once; pages out of sight stop polling. A page left with a dialog open is rebuilt. (#565)
- Switching pages keeps the current page responsive while the next one renders, and loading or switching a page does less layout work. (#565)
- Interface text loads in three parts, for sign-in, Activity and the other pages, so the first screens no longer wait for every page's messages. (#571)

### Fixed

- Include third-party notices for the packages bundled into each edition's release archive, including lite's dependencies and shared modules. (#590)
- Flow records are cards on a phone, with the target, node and rule each on its own line and the state and start time in view; on wider screens the rule wraps instead of being cut and the protocol header fits in every language. (#572)
- The DNS log's device filter has a visible label, and its counts and actions fold as one group under the filters. (#572)
- The routing trace and DNS query tabs explain what they do before the first run. (#572)
- The connections group row's active count and the phone filter hint are no longer cut. (#572)
- A cancelled read or operation start no longer keeps waiting for its deadline after a garbage collection. (#576)
- Test all on the Nodes page tests only the listed nodes with a supported probe, counts only those in its summary, and is disabled when none can be tested. (#588)
- A policy group's test summary reports a failed or inconclusive test as such instead of always as a success. (#588)
- Engine-specific group settings that hold objects or lists show their JSON text instead of `[object Object]`. (#588)
- A group filter such as `name(keyword: harbor)` no longer blocks renaming or removing a subscription tagged `harbor`; only `subtag(...)` arguments count. (#588)
- In the config editor, completion after `->` or `fallback:` inside `dns` offers the defined upstreams with `asis` and `reject` for requests, or `accept` and `reject` for responses, instead of traffic outbounds. (#588)
- In the demo backend, adding a node or subscription to a configuration without a `node` or `subscription` section creates the section instead of silently writing nothing. (#588)
- Flow trace steps show the error the backend reports, and DNS steps show the query type and answer status. (#589)
- Events link to the recording settings and the configuration page only when the backend offers them. (#589)
- The event capture note shows the engine's grace period instead of always saying 60 s. (#589)
- Regex filter previews fall back to the pattern text when it has more than three variable-length repetitions (`*`, `+`, `?`, `{m,n}`), which could stall the page. (#589)
- doona asks for confirmation before suspending the service, clearing the logs or switching to Direct or Global mode. (#569)
- Leaving an unapplied rule template or a group draft requires confirmation. Form errors appear beside their fields, and disabled actions explain why they are unavailable. (#569)
- Invalid or blank backend URLs cannot be saved. A changed connection requires signing in again, and one Escape closes search. (#569)
- The dialog for unsaved changes names what leaving discards: the config file, runtime overrides, backend profile, group, node, rule or outbound mode. (#569)
- Interface terms are translated: generation, the latest database revision and re-evaluated rules, with a short explanation where they appear. (#569)
- Socket mark in global settings has a short explanation. (#569)
- The rule edit dialog saves with a Save button, and success toasts no longer show operation ids. (#569)

### Internal

- The chart tip rows, the node column of connections and flows, the dashboard card drag type and the mock's subscription parsing each have one implementation instead of two. (#587)
- Clearing all toasts also forgets their repeat-message markers. (#587)
- Stale control size comments on tabs, cards and widget layout migration now match the code. (#587)
- Touch hit areas ship in the main stylesheet instead of a separate chunk, and the catalogue stage list has one source. (#585)
- Saving a backend or signing out rewrites only the address before the app reloads, instead of rendering a page the reload discards. (#582)

## [0.1.0-rc.1] - 2026-10-24

### Added

- On a page served over http, the backend address field suggests honk's native API (`http://<this-host>:9527`) when no backend is saved yet. (#554)

### Fixed

- The suggested backend address no longer doubles the brackets around an IPv6 host. (#556)
- Keep every cell and separator aligned across wrapped table rows. (#552)
- Treat a blank process name as traffic without a process in routing traces. (#550)
- Keep the route trace's advanced fields on one row by explaining the blank process in a help button. (#553)
- The contract types a group's `check_url` read back with listener secrets masked as `<redacted>`. (#562)
- A group's check URL that carries a masked listener secret can be replaced again; the dialog no longer sends a test the engine always refuses, and refuses a URL that still contains `<redacted>`. (#562)
- The demo backend rejects unknown, expired, mismatched and over-capacity list cursors with the same status and code as honk. (#561)

## [0.1.0-beta.20] - 2026-10-12

### Added

- Choose an IP lookup site from public destination and DNS answer addresses. DNS answers now lead with the address, followed by the type and TTL. (#540)
- The node dialog shows a vless or trojan XHTTP link's options as fields: mode, path, host, headers, padding and POST pacing from its extra JSON, and a separate download peer. Editing fields changes their corresponding query parameters or JSON members; extra JSON is reserialized with JavaScript number precision. (#542)
- Header names are trimmed, and case-insensitive duplicates show a field error and block saving until corrected, keeping both editable values. Unnamed rows remain protected unsaved drafts without rewriting an empty headers object; replacing the raw link replaces those rows. (#542)
- Saving an edited node link first asks honk to read it within the same shared save transaction, so other group and routing-mode edits wait throughout validation and saving, even if the dialog closes. A link honk would skip is refused with a translated diagnostic and any backend detail, even when the backend message is empty. (#542)
- Adding a node refuses a link longer than the 8192 characters the API accepts; editing an existing declaration does not apply that creation limit, and clearing required edit fields explains why saving is disabled. (#542)
- Changed XHTTP parameters encode single quotes so header values and paths remain writable in configuration text; partial download changes preserve untouched settings. (#542)
- Renamed node declarations always quote their names, including `mux`, which honk otherwise reads as a removed standalone setting. (#542)
- XHTTP help is more concise in all three languages, retaining the existing startup download budgets. (#542)

### Fixed

- Liquid Glass scrolls smoothly: the lens pauses while the page scrolls and returns 150 ms after it stops, keeping the blur and colour. (#541)
- Settings > Appearance can turn the pause off for Liquid Glass's full refraction while scrolling. (#541)

## [0.1.0-beta.19] - 2026-10-09

### Fixed

- Policies node tiles clear focus outlines when another node is clicked. (#536)
- DNS cache messages distinguish an empty cache from no filter matches. (#530)
- Administrator setup errors identify allowed loopback, private and link-local addresses. (#530)
- Node details show groups in a full-width row. (#535)
- Policy node lists retain focus and fade during selection; small lists ignore further presses. (#537)
- Events and Logs preserve the current row during sideways swipes or scrolling within panels. (#533)

### Internal

- Honk downloads support alternate repositories and identify releases in file-count errors. (#529)
- Demo Trojan and VLESS links initially report TCP. (#532)
- Demo transport reporting matches honk, including TCP defaults and VMess transport settings. (#531)

## [0.1.0-beta.18] - 2026-10-08

### Added

- Nodes show the configured stream transport when the backend reports it, including XHTTP. (#524)

### Fixed

- Bundle honk only after the standalone doona release is public, and require its embedded UI version, revision and program hash to match that release. (#523)
- Keep node action menus usable immediately after adding a node. (#525)
- Display configured stream transports for dynamically created demo nodes. (#525)

### Internal

- Update Alpine, OpenWrt, Nix and Gentoo source checksums from the beta.17 release archives. (#522)

## [0.1.0-beta.17] - 2026-10-07

### Changed

- Group editors start with the region checklist collapsed and keep selected region tags visible. (#516)

### Fixed

- Glass notifications overlap in a collapsed stack and expand into readable cards. (#519)
- Manual node grids show a keyboard focus outline only on the focused node, even when another node retains a stale focus-visible attribute. (#520)
- Policy node selection borders update immediately during rapid switches. (#518)
- Rule template info buttons sit directly after the title, with descriptions beneath it. (#517)

### Internal

- Update source package checksums for the beta.16 release archives. (#515)

## [0.1.0-beta.16] - 2026-10-07

### Changed

- Liquid Glass Events and Logs tables omit the lens refraction and rim to reduce scroll rendering work. Their blur, saturation and brightness remain. (#512)

### Fixed

- Streamed Events and Logs tables no longer push the page back down while you scroll up with the wheel or by touch; reading-position anchoring resumes once scrolling settles. (#510)
- The demo Events and Logs tables open with 200 records each at their default filters, providing enough history to try scrolling. (#510)
- The widget gallery's scrollbar in the three-column Edit widgets dialog no longer touches the widget cards, and the cards stay visible after scrolling. (#511)
- The preview in the three-column Edit widgets dialog no longer shrinks and grows repeatedly when its column is only a few pixels taller than the dialog. (#511)

- DNS cache matching controls filter the displayed entries and keep bulk deletion aligned with the results. (#514)
- Empty Glass tables use the table's material without an extra background behind the empty message. (#514)
- Glass palettes show the selected state of the panel pin and widgets buttons, including while hovered. (#514)
- Login and administrator setup show permission refusals without incorrectly attributing them to the client's network address, and retain the backend request ID. (#514)

### Internal

- Refresh Gentoo and Alpine checksums for the published 0.1.0-beta.15 archives. (#508)

## [0.1.0-beta.15] - 2026-10-06

### Added

- The Glass section of the palettes offers four materials over a wallpaper with colour and shapes behind it. Liquid Glass follows Apple's Liquid Glass: in Chrome and Edge the cards, the phone's bottom bar, the floating panel, dialogs, menus and toasts are clear glass that bends the page at their edges and catch light on their rim. The sidebar floats as one more card, and the top bar draws no strip: its search field and buttons are glass capsules, with a soft blur under them once the page scrolls. Glass is the same material with blur and fill only, as Firefox and Safari draw Liquid Glass; the palette menus note that Liquid Glass refracts only in Chromium browsers. Frosted draws one even blur on every surface, so the shapes behind stay softly recognisable. Tinted follows Microsoft's Mica, with nearly opaque surfaces and no blur. (#471, #488)
- Every Glass material has a soft shadow in place of the dark outline, with no line drawn round its edges, and Reduce Transparency, Increase Contrast and forced colours turn each one solid with clear edges. A Glass material chosen with the earlier Settings switch carries over to its palette. (#471)
- Settings > Appearance can replace the Glass palettes' wallpaper with an image of your own, and Use default brings the built-in one back. The image is scaled to at most 2560 pixels on its long edge and kept only in this browser's IndexedDB; the app shell and the login page both show it. (#477)
- A readability veil, on by default, lays white in light mode or black in dark mode over the image, with a Dim slider up to 60%. At its default of 60%, label and secondary text keep 4.5:1 over any image. Turned off, the image shows as it is. (#477)
- A Blur slider in Settings > Appearance scales every Glass and Frosted surface's blur from none to 150%, with or without a custom image; below 100% the surfaces' fill thickens so text keeps 4.5:1. It is kept in this browser with the palette and applies before the first paint. (#477)
- The Logs and Events tables have a Copy record button on each row, which copies the row as the page exports it. (#470)

### Changed

- The installation page lists every release file with what it is and who needs it, and the pages and themes docs describe the sign-in page's Language, Palette and Theme controls. (#464)
- The program archive is smaller: NOTICE links the Creative Commons licences instead of shipping their texts, and THIRD-PARTY-NOTICES.txt prints each licence text once with every package and copyright line it covers. (#466)
- CHANGELOG.md is no longer in the program archive; the deb, rpm, pacman and ipk packages install it in their documentation directory. (#466)
- Global settings edits the transparent proxy and profiling ports in a number field with decrease and increase buttons, and a port reads 8080, not 8,080; clearing the field still writes it as unset. (#472)
- Runtime recording limits, a policy group's check interval, tolerance and idle timeout, the routing trace's ports and DSCP, and a custom subscription interval are number fields too; Enter in the sign-in form, the runtime settings card and the new-source, node, subscription and check dialogs does what their main button does. (#472)
- The sign-in page is one centred card over the theme background on every screen size, and the mini game beside it is gone. (#473)
- Palettes are picked from swatches: Settings > Appearance shows each palette as a box with a small window drawn in its light and dark colours, and the palette menus in the top bar and on the sign-in page list one plain line per palette. The palettes alone in their family are listed together under Other. (#491, #495)
- Tables show placeholder rows at the real row height under their header while the first data loads, instead of a spinner. (#474)
- Every first load whose shape is known now shows a placeholder in that shape and size: each page's own tabs, toolbars, cards and tables while it opens, the Activity dashboard's saved cards, charts, rankings, settings forms, lists, fact strips, widget readings and flow details. The spinner stays for sign-in, search and pending buttons. (#474)
- Buttons follow Spectrum 2's split: everyday actions use the action-button shape (8px corner, medium weight), while dialog footer actions, form action rows and accent and negative buttons are bold pills; secondary buttons have a 2px outline, negative buttons are filled, leading icons are larger, and keyboard focus shows the hover colour. (#469)
- A button waiting on the backend shows a spinner in place of its label after one second and keeps its size. (#469)
- The source editor keeps Validate, Cancel and Apply on their own row, above the find, go-to-line and command tools. (#469)
- Page tabs and the Policies kind switch are drawn at M again, 32px with 14px labels like every other segmented control, and the New group button beside the switch is M. (#467)
- Only the Glass palettes download Glass's styles and wallpaper code, so every other palette starts about 4.5 KB lighter. (#494)
- A configuration refused because a file it needs is missing, such as geoip.dat or geosite.dat, now says which file in plain words. The routing mode dialog repairs a geodata file the backend has loaded with Download geodata, and otherwise links to the docs on installing geodata, since a geodata update replaces only loaded files. (#496)
- Policies and Nodes open faster, and Logs keeps the space of its activity chart while the stream opens, so the list no longer moves down when the first records arrive. (#475)
- Config loads its code editor with the source tab instead of with the page, and draws the editor's Skeleton until it arrives. (#479)
- The sign-in page no longer downloads the signed-in frame: the top bar, sidebar, hub bar, shortcuts and widget host load with the Activity page, at startup when the tab holds a credential or runs the demo. (#482)
- Policies and Nodes no longer redraw every card and row when a poll brings only new probe times; a card or row redraws when its own nodes change. (#478)
- A Latency tab kept open behind another stops recomputing until it is shown again. (#478)
- Settings puts Appearance on a tab of its own, beside General, with the palette boxes always shown; links and search hits for an appearance setting open that tab. (#495)
- The top bar and phone palette menus end with an Appearance settings row that opens that tab. (#495)
- The rules page loads the trace simulation when its tab is pointed at, focused or opened, so the page itself downloads about 13 KB less. (#492)

### Fixed

- Reloading or leaving the page no longer cuts off reads in flight, which Safari reported as access-control errors. Declining a draft's leave prompt sends those reads again, and saves in flight are never cancelled. (#483)
- Typing a number below a field's minimum on the way to a valid one, such as 128 in a field from 64, keeps the typing instead of snapping it to the minimum; whole-number fields no longer take a decimal point. (#480)
- A page that replaces its Skeleton twice in quick succession keeps its scroll height until the latest swap settles. (#480)
- Enter in the profile name, custom geodata URL, rule condition and expression, quick rule and routing template dialogs does what the dialog's main button does. (#480)
- A global setting no longer swaps between a number field and a text field, and loses focus, while it is edited. (#480)
- Copying on a plain-HTTP address returns keyboard focus to the control that copied. (#480)
- The global settings tab, the Logs chart, the policy cards and the node table's provider line draw their first-load Skeletons through the shared parts: the delay, one hidden status and the loaded height. (#481)
- A chunk that fails to load no longer flashes the update message on the page that is already reloading itself; the message comes up only if the reload is cancelled or not allowed. (#481)
- In the Glass theme the page content is visible again when doona runs in an iframe with rounded corners, such as the luci-app-honk dashboard; Chrome and Edge drew the frosted chrome over the whole content area. (#468)
- A page change made while doona is still starting up is no longer lost, so the address and the page shown stay in step. (#493)
- A password sign-in now lasts until you sign out or honk ends the session, instead of ending when the tab closes. (#499)
- While a dialog is open, toasts show at the top centre of the window for every position setting, and the dialog starts below them, so a toast no longer covers the dialog's heading, Apply or Cancel buttons. (#485)
- When the backend refuses a routing mode, its dialog stays open and lists each validation error with its line instead of a toast without detail. (#486)
- A subscription URL typed without a scheme gets `https://` added when the field loses focus and when it is saved. (#487)
- An unusable subscription URL or node link is explained under its field, not only in the disabled button's tooltip. (#487)
- A dashboard row of one-line cards is measured again when a web font finishes loading, so each card keeps the width its line needs in that font rather than the fallback font. (#490)
- The Run trace button sits level with the input boxes while it is disabled. (#484)
- Switching between the Connections and Events pages no longer makes the browser tab run out of memory. Each switch reopens the event stream, and the event that opens it shares its id with the event before; the Events table and the notices now tell such events apart. (#502)
- Live tables release old rows as new data arrives, keeping memory use bounded. (#503)
- The line above the Appearance settings row in the palette menus no longer touches the row, so its focus ring stays clear. (#498)
- Activity measures control-card widths after font-driven label updates are committed, so the first row keeps its final proportions when fonts finish loading. (#506)

## [0.1.0-beta.14] - 2026-10-04

### Added

- The DNS cache can list expired entries, and the geodata details show when the files were last checked and when the next automatic check is due. (#430)
- A date format setting next to the language. Automatic, the default, writes dates in the order of the browser's region, so an English interface in an Australian browser shows 27/10/26; Day/Month/Year, Month/Day/Year and Year-Month-Day override it. (#450)
- The optional `doona-precompressed` package and archive install `.br` and `.gz` copies of the text assets next to doona's files, so servers can send compressed responses; the main package stays the same size. (#449)
- Releases include Alpine and OpenWrt 25.12 apk packages for doona, doona-fonts and doona-precompressed, with the public signing key of each release. (#449)
- A time format setting next to the date format. 24-hour is the default; 12-hour writes AM or PM in the interface language's own words (4:27 PM, 下午4:27); Automatic follows the clock of the browser's region. It applies to every time on a page, including the chart axes and the log heatmap, and composes with each date format. Source cards, the log and event time columns and the log heatmap give a 12-hour time the room it needs instead of cutting it short. (#453)
- Activity's traffic chart and the Connections traffic view explain, beside their titles, that direct connections the kernel forwards on its own are not counted, when the backend reports only userspace traffic on an eBPF datapath. (#442)
- A meter in the widget kit, following S2's Meter: it reads as its value text to assistive technology. (#444)
- Source health shows a meter under each source whose provider reports a traffic allowance. (#444)
- A Subscription quota widget lists each subscription with its quota meter, or its usage when no allowance is reported, and its expiry. It is offered in the dashboard and panel galleries and is not in the default layout. (#444)
- The memory widget's key-value form meters cgroup usage against the limit when one is set, and names OOM kills once there were some. (#444)
- Outbound failures, node availability and DNS latency widgets for the dashboard and the panel, offered in the widget gallery. (#440)

### Changed

- The READMEs are shorter: installation, package choices, pages and themes moved to pages under `docs/`, in English, Simplified and Traditional Chinese. (#461)
- System status meters the cgroup memory usage, and the DNS cache card its usage against the entry capacity, as S2 meters with a name and a value text that assistive technology reads. A zero limit or capacity shows no meter. (#455)
- System status cards hold their place with S2 skeletons while their data loads, and loading notices turn an S2 progress circle instead of the spinner. (#455)
- The node sources are cards instead of a table: each card lists its kind, state, node count, update times and expiry, and closes with its usage, metered under the value when the source has an allowance. The arrow keys move between the cards and select the source whose nodes are listed below. (#447)
- Dates and times default to a 24-hour clock in every language, with the date in the language's own order. A source card shows its expiry to the minute, with the seconds in its tooltip. (#447)
- Page tabs are drawn as the segmented control at the large size: 40px tabs with 16px labels in the same filled track and sliding selection, so they stand apart from the medium controls in the page below them. (#457)
- A wide list widget with four rows or more lays its rows out in two columns, and the notices card grows with its notices instead of taking a row count. (#432)
- List widgets wrap a long name onto its own line instead of cutting it off. (#432)
- Donut widgets from two thirds of the dashboard draw a larger ring with a narrower legend, node latency puts its lowest and highest values on the legend line from half width, and the narrowest panel keeps every name whole. (#436)
- The speed widget sets its own choice of one chart or two in its widget settings, per instance, instead of the panel menu; speed widgets and dashboard cards saved split still open split. (#441)
- A chart card two thirds of a row or wider, value tiles included, lists each series' peak and average beside its chart. (#437)
- A sparkline waiting for its second sample draws its baseline, and the speed widget's legend keeps one height while its rates change. (#437)
- A chart card two thirds of its row or wider, including the default traffic card at Auto width, lists each series' peak and average beside the chart, one compact line each, so the figures never stand taller than the chart. (#454)
- Key-value metric cards two thirds of a row or wider list the same statistics beside their readings. (#454)
- Memory can also be a value tile like the download and upload cards, in its sparkline form, from a fifth of a row to full width, with its peak and average on wide cards; its chart stays the default. (#454)
- The panel's medium memory widget shows resident memory and the cgroup's use against its limit; its chart starts at the large size. (#454)
- Memory widgets draw no meter when the cgroup limit is zero or absent, and say the limit is not reported, or that there is none when the backend reports it unset. (#454)
- An open group editor stays open when the group is removed elsewhere, and says the changes were not saved. (#414)
- Light themes write notice badges and warning and info toasts in white. (#451)
- Panel widgets shown as a list of values no longer offer a large size that looked the same as medium. (#417)
- The sign-in page no longer downloads the other pages before you sign in. (#420)
- Node flags are worked out faster when Activity opens. (#410)
- Installing an update no longer downloads files the page already has. (#412)
- Interface strings that name the same thing now share one catalogue entry. (#462)

### Fixed

- One Activity tab no longer reads the capabilities on every runtime heartbeat; they are read once and again only after a generation change, a reconnect or a sign-in. (#426)
- A segmented control, tab bar or side navigation marker slides again to the item a pointer picks, instead of jumping there when the press is released. (#419)
- Reads that come back with an empty body or no response are sent once more before an error is shown. (#421)
- Error details name the failed request and the key response headers. (#421)
- Without the optional font archive, the UI no longer requests the Noto Sans TC and SC files and logs no 404s for them; it checks for the archive once per page load and declares the faces only when it is installed. (#424)
- The Logs and Events pages no longer stutter while records stream in or while scrolling: each update renders the visible rows once instead of twice, and scrolling no longer forces a layout on every scroll event. (#408)
- The sidebar section chevrons and the docked widgets header's menu and collapse icons are drawn at S2's small icon size, the chevrons at the weight of S2's side navigation chevron, so they no longer read faint. (#460)
- An unconfirmed New file result and the normal read-only hint in Global settings are shown as information, not as errors. (#431)
- The Activity notices card folds identical notices into one row with the total count, wherever they fall in the feed; the badge counts distinct notices. (#406)
- A flow gap that names no record reads "Flow records lost: recording changed" instead of repeating the reason label. (#406)
- Stream ready events stay on the Events page and no longer appear on the notices card. (#406)
- Paragraphs in a dialog are spaced by the dialog alone, so the routing template dialog no longer leaves wide gaps between its sentences. (#456)
- The Nodes page puts its lead line beside the source actions instead of leaving an empty toolbar row above the cards. (#456)
- The floating widget panel can be resized down to 200 pixels wide; an unsized panel stays 280 pixels wide. (#405)
- Narrowing the floating widget panel from a side or by keyboard lets it grow as tall as its content needs, up to the window, so the mode switch and Apply are no longer cut off. (#405)
- In the Glass theme the floating widget panel is frosted with the regular glass fill and blur, so the page behind it no longer shows through readably. (#405)
- Dragging a floating widget panel's top or bottom edge no longer makes the panel jump to its tallest height when the pointer drifts sideways. (#429)
- A pinned widgets panel stays in place: it can no longer be dragged, moved by arrow keys, dragged onto the sidebar or resized until it is unpinned. (#459)
- The widgets panel now starts unpinned. (#459)
- The docked panel drops its title and has an Undock button where the floating panel has its pin; the menu no longer offers Undock. (#459)
- A byte fraction writes a unit both sides share once, as in 70／268 MB, so the docked memory meter, now labelled cgroup used, fits on one row. (#459)
- A narrow collapsed panel shows both rates whole beside its buttons. (#459)
- The handle of a panel hidden at an edge keeps the header's spacing and the control's padding around its rates. (#459)
- Member tiles on the Policies page share one column width across groups: a group with fewer members leaves the rest of the row empty instead of stretching its tiles, and long member names wrap instead of being cut off. (#439)
- A member that is itself a group shows a latency on the Policies page: the parent group's own sample for it, or else the latency of the node its current selection resolves to. (#439)
- Controls are back to their S2 sizes: segmented controls, page toolbars, tab rows and the mode card are M (32px) again instead of a forced 40px, icon buttons in table rows lose the stray side padding, and any control that asks for L gets L text and corners. (#427)
- A waffle chart stacked above its legend is centred in its card instead of leaving the space beside it empty. (#458)
- The widget editor's preview scrolls on its own beside the library and the settings, so a long preview no longer runs past the dialog. (#399)
- Donut legends on narrow cards and in the floating panel keep each name on the line of its value and share, and the large panel size shows every entry without scrolling. (#416)
- The small notices widget in the floating panel takes the whole row, and the small node latency widget lists names and values instead of a plot too narrow to read. (#416)
- Node latency names in the floating panel are no longer cut off. (#416)
- Area charts on the narrowest cards drop time labels that would overlap. (#416)
- Dashboard cards offer only the widths and heights their content fills: cumulative traffic and the DNS answer and network splits go up to half width, the group switch up to two thirds, and the two splits list every category instead of offering a row count; a stored width or row count no longer offered reads as the nearest one. The group switch no longer repeats its title. (#428)
- At exactly 600px wide, pages use the same layout as at 601px instead of mixing the phone padding and wrapping with the wider layout. (#418)
- A segmented control that collapses into a picker and expands again gives focus back to its selected option in WebKit. (#452)

### Internal

- Contributors add per-PR changelog fragments; release tooling resolves PR numbers and collects entries without conflicts in the shared changelog. (#364)
- CI exempts test- and documentation-only changes from fragment requirements without changing check lanes, validates committed fragments with the release parser, and release tooling preserves literal replacement tokens in entries. (#364)
- Drop comments that restate the code or narrate history, and correct a few that no longer match it. (#448)
- Caption line heights and the switch gap read the existing spacing tokens, and overridden or repeated stylesheet declarations are merged. (#445)
- `pnpm check:size` budgets the login and Activity startup paths, startup CSS, one language catalogue, one font stylesheet, each page, the config editor and the mock, instead of capping the total, which is now only printed. (#409)
- Drop unused exports, restating comments and duplicate test setup. (#433)
- The screenshot generator captures the beta.13 sign-in, search, dashboard, widget, config, geodata, rules and node views for the docs, and waits for the CPU and latency trends before the activity stills. (#401)
- The API client shares one Retry-After parser and one snapshot refusal check instead of repeating them per call site. (#396)
- Media queries in stylesheets and components use one named breakpoint list in `ui/hooks.ts`, written in a single form and held to the list by a unit test. (#418)
- Each stylesheet is imported by the module that renders its rules: the page header rules join the global page layout, and the widget content and impact list rules get their own files, so a page opened first is styled without another page's chunk; the UI is unchanged. (#403)
- Modules used by a single feature move into that feature's folder; behaviour is unchanged. (#397)
- The design tokens live in foundations.css and the Segmented control styles in their own segmented.css, moved verbatim from motion.css. (#411)
- The group dialog's retry merge is a pure function with its own tests; behaviour is unchanged. (#404)
- The Nodes page dialogs track their late request results with the shared dialog session hook; behaviour is unchanged. (#402)
- The quick add-rule button in the connection, flow and DNS tables is one shared component. (#438)
- The sortable editors share their base and resize grip from sortable.css, and the wide-to-large cell size is mapped in one place. (#413)
- Value tiles and chart placeholders use the `ValueTile` and `ChartWait` kit components, dashboard packing reads `data-pack` marks instead of feature class names, and kit files are named after what they hold. (#425)
- The widget card renderer moves out of the Activity page entry into its own module, and lint keeps the shell from importing that page entry; the UI is unchanged. (#400)
- Widget traits live in one registry entry per widget, and widgets read their surface from a context instead of a flag passed down. (#422)

## [0.1.0-beta.13] - 2026-10-03

### Added

- The widget panel hides its widgets' titles by default; Show widget titles in its menu brings them back. A hidden title still names its widget for assistive technology. (#393)
- The rates widget draws download and upload in one chart on a shared scale, styled like the Activity page's Traffic chart, at the height one of its two sparklines had, so the default widget panel fits without scrolling. Combine upload and download charts in the panel's menu, on by default, switches back to two sparklines. The demo's upload rate swells on its own period, so its curve no longer copies download's. (#393)
- Routing and DNS rules offer visual condition rows with negation, including domain keywords; unsupported expressions retain a text editor. Edits preserve comments, and routing include files support editing and removal. (#257, #273)
- Routing templates can be reviewed as a diff before applying, with existing groups reused. Templates include Back to mainland China and separate switches for ad blocking, QUIC blocking and keeping NetworkManager direct. (#248, #263)
- Policy groups share one create and edit dialog with region, subscription, node and subgroup selectors, draft undo, a default member for manual selection and a final outbound. Compound filters use condition rows where possible. (#233, #262, #278)
- Policies filters groups by manual or automatic selection and folds automatic groups to one line; links and pinning expand the relevant group. (#260)
- Nodes edits writable inline node names and share links in place, updating same-source references and refusing renames referenced by another source. Subscription editing includes interval, User-Agent, cache and download route; an unfetched subscription offers Fetch now. (#238, #249, #281, #353)
- Configuration combines source editing and diagnostics, with persistent global settings in a separate form; module summaries link to each section's editor. Saving validates only changed fields. (#282, #298)
- Configuration offers export, server-file import and revision metadata with confirmed restore when the backend advertises these capabilities. Import reads server startup files, not a local upload. Exports omit listener secrets but may retain other credentials. (#337)
- Latency probe settings saved in this browser choose HTTP, TCP connect or DNS over TCP or UDP, IP family, warm or cold measurement and which group members to probe, including nested groups. Node and group actions use these choices, report supported-method fallbacks and keep HTTP probes for QUIC nodes. Settings links separately to persistent background health checks. (#334)
- Node details show the latest TCP, HTTP, UDP and DNS probe results the backend reports, as latency or a failure reason. (#329)
- DNS queries can choose a configured upstream instead of following `dns.routing`, and can bypass the query cache. (#257, #330)
- DNS cache deletion supports exact names or matching by suffix, keyword, regex and record type, with a matching-count preview when listing is available. Exact-name deletion also works without cache listing. (#306, #314, #355)
- Routing traces accept an optional DSCP value from 0 to 63 to evaluate `dscp(...)` rules. (#332)
- A configurable widget panel floats, snaps to screen edges or pins to the sidebar, and opens as a drawer on phones. Its editor adds, orders, resizes and removes widgets with a preview before saving. Sidebar navigation groups remember their collapsed state. (#265)
- Hide at edge collapses an unpinned, undocked widget panel behind a speed and backend summary; hover, focus or tap reveals it. (#322)
- Search finds Settings fields and actions, persistent global settings, configuration sections and entry points such as Add subscription, New group, export and import, and the widget editor. Labels match in every interface language. A result opens its page, tab or dialog without running anything and focuses the field, or selects the node or DNS rule, it names; exact matches rank first. (#377)
- Dashboard cards take a width (Auto, 1/5 to 2/3, or full width) and a height in chart height or list rows, set in each card's settings or by dragging its edge handles in edit mode. The handles also step with the arrow keys. Resizing one card leaves the others as they were, and value tiles widen their sparkline or put it under the value. In edit mode a dashed box names the space left in a row and takes a card that fits, each card has a remove button with Undo, and the widget gallery adds a widget at a chosen preset size. (#378)
- Activity adds CPU and latency sparklines, with a switch for metric sparklines under Settings > Appearance. Failed latency probes leave gaps, and changing the selected group starts a new history. (#321)
- Activity's latency card follows a policy group's active node, choosing the busiest group automatically or remembering a browser-local group choice; this does not change routing. The picker retains its quiet inline presentation. (#261, #267)
- Activity guides first-run setup through adding nodes, choosing routing and testing latency, then hides the completed or dismissed guide. (#266)
- Settings > Appearance chooses the startup page; explicit routes take precedence. Country flags work on Windows, can be inferred from node names, and can be overridden or hidden in this browser without changing configuration or copied names. (#258, #271)
- Error notices offer Copy error with request, status, code, backend message, request ID and operation. Settings > About copies the last 20 errors, kept only in memory; secrets and request bodies are omitted. (#304)
- Settings > Geodata can reset all configured sources and overrides to built-in defaults after confirmation. (#331)

### Changed

- The deb packages are now `doona-web` and `doona-web-fonts` and install into `/usr/share/doona-web`, because Debian and Ubuntu ship an unrelated `doona` 1.0 network fuzzer that `apt upgrade` installed over the 0.1 deb, deleting the web files. The new debs replace and conflict with `doona` and `doona-fonts` below 1.0. Deb users set honk's `ui` to `/usr/share/doona-web`, and run `sudo apt remove doona` if apt kept the fuzzer. The rpm, ipk and Arch packages and the release archives keep their names and paths. (#390)
- Release archives bundle the honk debug build `debug.2026.10.3.native-api.2` (commit `464c9b3`), fetched from that tag's own release because honk no longer updates a rolling `debug` release. (#369, #392)
- Page toolbars and tab rows use large (40px) controls through the shared component library; cards, dialogs, tables, widgets and the sidebar keep the medium size. Every segmented control is large on every screen, its selected segment fills the control, and controls on the same row match its height. Large controls set their text at the 14px body size. A segmented control too wide for the widget panel turns into its picker. Controls answer a press with their own rounded fill and the S2 press sink instead of the browser's square tap highlight. (#376, #381)
- A dashboard row of Auto control cards gives each card its one-line width first and shares the rest by proportion. Activity's outbound mode, global outbound and status cards stay on one line where all three fit and stack together where they do not. (#381)
- Docked widgets use the sidebar's group header, spacing and text alignment, with captions, legends, values, charts and segmented controls in the section headers' content box. The group boundary resizes the section by pointer or keyboard, and the backend footer aligns with the navigation icons. (#374)
- The default widget panel holds the rates, memory and outbound mode widgets, without the divider. Saved panels keep their widgets. (#393)
- In every widget panel the outbound mode's Apply stays beside the choice while both fit, the choice filling the rest of the line, and otherwise takes the full-width row below it, as in the docked panel. (#393)
- The floating widget panel starts pinned, so it no longer collapses when moving to another page. A panel saved by an earlier version is pinned once, since its stored unpinned state was the old default; unpinning it is kept. Hide at edge applies to an unpinned panel, as before. (#393)
- Settings removes the Backend actions navigation card and moves its geodata files table into Geodata; backend operations remain on their owning pages. The runtime overrides card links to Configuration's persistent settings. (#274, #294, #365)
- Node actions put group choices in an Add to group submenu. Policy labels follow honk's aliases and fallback behaviour in all three languages. Group tags across pages open and highlight the corresponding policy card. (#235, #278, #336)
- Long pickers are searchable, and Connections filters list every device and rule rather than only the twelve busiest. Rule outbound choices list built-ins before groups. (#236)
- Count labels name subscriptions, rules, notifications, connections, nodes and DNS lookups instead of appending counts in parentheses. Numbers, lists and unknown resolve modes follow the selected language. Chinese text distinguishes backend profiles, subscriptions, node sources and configuration files. (#256, #264, #302, #339)
- Menu sections distinguish headings, labels and descriptions, and palette variants use their official names. (#288)
- Events and Logs scroll with the page under sticky column headers rather than inside fixed-height boxes; incoming records preserve the reader's position. (#269)
- The demo uses the regions routing template, with separate node and subgroup counts, and follows honk's configuration writes, recorder demand, retention limits and group identities. (#240, #272, #277, #305)

### Fixed

- A notice or event repeated by the backend keeps its place in the list instead of jumping to the top. (#394)
- The sign-in page has the language, palette and light and dark controls in its top corner again. It takes a token again for a backend that uses one, with a show and hide toggle, and saves it in the profile being signed in to. On wide screens the page stays one window tall instead of scrolling the form down after a resize or zoom. (#380, #382, #389)
- Every routing and DNS rule row with a known config file line has Open config file again, not only rows the visual editor cannot take. The diagnostics list under the source editor has its All, Errors, Warnings and Info filter again, falling back to All when a level empties. (#389)
- In Chrome at 125% or 150% display scaling, the side navigation and top bar no longer shift by a pixel while the page scrolls; on wide screens both are fixed to the window. Page headings keep their height while page code loads. (#376, #388)
- Activity keeps its latency line with the same storage and retention as the CPU history, per selected group and node, so it shows at once after returning to the page or leaving the dashboard editor. A card with fewer than two readings reads the node list again after five seconds, and the demo draws its CPU and latency lines within two seconds of a first visit. (#387)
- Activity's status card uses its feature summary as the View details link when features need attention. Control cards stack labels above their controls rather than cut them, so Global outbound shows its full title, and its picker is as wide as its longest outbound, so choosing or applying one never moves the card. (#384)
- Open action menus keep their items in place when a late configuration read adds an action, so a Remove click cannot open Edit. (#379)
- Keyboard focus rings clear chart legends and list labels and stay inside clipped navigation, menus and tables. Text fields no longer draw doubled rings, and checkbox lists scroll focused controls into view. Source picker labels wrap to keep long file names inside phone screens. (#375, #376)
- The widget editor previews the panel at its real width, scaling it down in narrow dialogs without reflowing or stretching it. A visible grip on the preview's edge, or its arrow keys, sets the width in floating and docked mode. The editor opens with nothing selected, drag handles sit on their row's caption, selection frames keep clear of captions, legends and charts, and newly charted widgets wait for live history instead of showing a sample curve. (#374, #383)
- A collapsed widget panel, floating or docked, shows the live upload rate above the download rate in its header, marked by up and down arrows in their chart colours. The floating panel's list ends one inset from its bottom border, and segmented labels use regular weight so small Chinese glyphs stay legible at 1× resolution. (#374, #383, #386)
- Widget gallery items put their Add button and placed count on their bottom edge, in line across a row. A short dashboard card no longer stretches to the height of two cards stacked beside it, and one card's height no longer changes the others in its row. (#378, #383)
- Connections and Flows rows add routing rules for their own target without a selection, and Flows drops its duplicate detail-panel entry. Disabled actions explain their reason in a tooltip without shifting the buttons, and short status, kind, level, count and time columns fit their labels. (#371)
- Searchable pickers and menus, including the group editor's Groups and Nodes pickers, keep the search field fixed and scroll only the option list within the available popover height, without nested scrollbars or native scroll arrows. Group editor region checkboxes scroll with the dialog body. (#367, #372)
- DNS cache and resolution-log rows open the rule dialog for their own domain through labelled icon actions, falling back to routing rules when DNS rules are unavailable. Cache labels use concise stale deadlines and an unambiguous memory-only notice; Chinese selection prompts use formal wording. (#368)
- Import and restore retain accepted operations with unknown outcomes after closing the dialog or leaving Configuration. Reopening offers recovery without another write; failures retain their backend details in copied errors. (#337)
- Release notices credit Adobe for Noto fonts and name the locale runtime helper. RPMs include all staged licence files, installer metadata declares Twemoji's CC-BY-4.0, `make install` includes dependency notices and cited licences, and `make install-fonts` uses the built Noto licence. (#240, #359, #370)
- Nested policy groups recover probe options when refreshed node IDs arrive after descendant group reads. Trojan, AnyTLS and VLESS retain DNS UDP choices when support depends on configuration, and backend refusals remain visible. (#334, #358)
- Probe failures explain timeouts, cancellations, unavailable addresses and local refusals in all three languages. Empty outbound donuts retain their labels without an empty keyboard tooltip target. (#363)
- DNS regex matching runs in a worker with an execution limit, preventing backtracking from blocking the interface. The limit starts after the worker is ready, not while its script downloads. (#355, #361)
- Renaming a node updates DNS upstream detours in its declaring source and is blocked while another source refers to it. (#353)
- Global settings preserve bare address and URL values when loading and replacing fields. (#355)
- Standalone Global mode outbound controls in widgets and on Activity keep Apply beside the picker, disabled until a change is staged; applying writes and reloads the selection. (#354)
- Routing templates remain available with readable dae configuration when the backend lacks the rules API. Subscription editor links resolve a unique provider by its declared tag, not provider position. (#362)
- After a group-save conflict, retry writes only the fields changed in the dialog, preserving other clients' edits. Conflicting edits to the same field, or a renamed, removed or duplicated group, require reopening instead of writing stale data. Boolean spelling differences do not create false conflicts. Health-check edits also recover from stale revisions. (#237, #241, #362, #366)
- Add to group works from writable includes and retains the shared Policies editor without the runtime groups API. Empty file providers remain visible with status and removal actions. Include-file nodes and subscriptions explain why removal is unavailable. (#315, #333, #353)
- Subscription edits follow honk's syntax and preserve untouched fields, spacing and quotes. Renames update supported same-source group filters; references that cannot be updated safely block rename or removal. Quick setup preserves comments and removes an emptied subscription block. (#238, #245, #249, #315)
- Group filters containing apostrophes open correctly. Member previews accept translatable honk Rust regex syntax; unsupported patterns remain editable as text. (#315)
- Switching the add-rule dialog from Expression to Select reconstructs condition rows when possible; unsupported expressions stay in Expression with a hint. Before the matched rule is offered only for the current rule generation, and rule-hit counts exclude older generations. (#240, #315)
- Configuration write refusals explain the backend's reason. Restart-only changes keep a focused notice on the global settings form or source editor, naming affected settings, confirming nothing was written and giving the host restart command and guide link. (#259, #277, #295)
- Accepted operations whose progress cannot be read report an unknown outcome, not a failure, and reconcile state without repeating writes. Held-rule application continues after leaving its page, and accepted files leave the held list. Refused temporary settings wait for read-back and Retry-After. (#303, #331)
- Saving a source or global settings retains its draft until read-back succeeds and offers Retry on a read error. Reverting runtime settings or subscription edits clears the unsaved state. Switching profile or signing out asks before discarding another form's draft. (#303, #331)
- Password sessions no longer expire according to a skewed browser clock. Signing out also removes saved tokens while retaining the backend address; pairing cleanup no longer restores a token to the URL. An older backend without the native API shows that explanation rather than blaming its token. (#239, #246)
- Same-address navigation in Firefox no longer opens a blank page. Page navigation starts at the top, while in-page tab changes preserve position; hash navigation maintains the history position used by unsaved-draft guards. (#239, #255)
- Failed reads remain visible with Retry above retained data, including Connections' Traffic tab, Activity summaries, DNS statistics and the geodata route picker. Logs avoids duplicate outage banners, and Activity mutes stale runtime figures. Stream recovery respects backend Retry-After. (#241, #244, #252, #331)
- System status asks for confirmation before Reload. Expanded toast stacks collapse on navigation and remain collapsed when returning. (#244, #252)
- Disabled actions explain their reasons without requiring hover, including on touch devices. Long names, domains and rule tokens remain readable; phone toolbars and configuration path pickers retain their labels. (#264, #275, #340)
- Selects and tabs draw one focus ring on the focused control; Glass fields retain their ring. Escape restores row-trigger focus, Home and End navigate tree-table rows, and empty tables expose no unusable resize handles. (#241, #244, #253, #255)
- Phone About dialogs stack their links and scroll between a fixed title and Close button; all dialogs keep their bottom margin above mobile browser toolbars. (#297)
- Table cells and headers use start alignment, including tabular numeric values. Connection group headings span empty columns so counts remain readable on phones, and rule actions retain fixed source, edit and remove slots. (#273, #320, #348)
- Nodes fits whole group tags in its column and puts excess groups behind a +N tag with a full-name tooltip. Policy node grids fill their available width, shrink to filtered results and update marks when switching TCP and UDP. (#275, #289, #313, #320)
- DNS result charts scale to their cards, and cache capacity uses fact tiles. Activity captions fit phone widths, and the routing-map path filter appears above the map. (#276, #289, #293)
- Small action buttons size icons to their text line height. Desktop page tabs fill their 32px bar. Full-name tooltips opened by keyboard focus remain open after the pointer leaves. (#299, #317, #349)
- Partial or degraded refreshes use warning toasts. Warning text and code strings use readable palette colours; light success toasts retain white text, and selected chart points use the palette base colour. (#244, #247, #251, #313)
- Widget panels collapse on page navigation. Full-size widget charts show series legends, connection charts match Activity's colour, and picker accessible names separate labels from descriptions. Widgets skip unavailable outbound usage, and routing maps omit orphan nodes from hidden nested groups. Cancelling the widget editor after Restore defaults moved the panel asks before discarding changes. (#313, #331)
- Chart tooltips dismissed with Escape stay closed across live updates until reopened with Enter or an arrow key. Latency tooltips omit unavailable moving-average rows. Rapid repeated Enter on a drag handle no longer starts a second drag. (#300, #321, #324)
- Oversized event-stream frames end with an explicit error rather than retaining unbounded data. Busy log streams batch record updates while retaining every record in the bounded history. (#290)
- A policy pin that names an unknown stage shows an unknown label instead of the raw value. (#250)

### For contributors

- Page-only code loads with its page, and production builds use Terser to reduce shipped JavaScript. Chart geometry, connection projections and policy-card filters avoid repeated work; hidden views pause unnecessary reads and subscriptions. (#301, #318, #347, #352)
- Noto fonts come from Fontsource packages rather than committed subsets. Development dependencies address security advisories, installs select native packages for the host, and JSX accessibility lint supports the repository's ESLint version. (#270, #310, #351, #359)
- Shared icons, picker helpers, widget families, group editor logic, table projections and ring-history ownership replace duplicated or unused code without changing the interface. (#325, #326, #341, #342, #343, #344, #350, #356, #357, #391)
- Browser CI uses the Playwright image and nine hosted shards, cancels superseded runs and adds nightly coverage and a documentation-only lane. Release building has read-only permissions, separate from publishing the draft. Actions are pinned to current releases, and checks run on arm64 runners. (#254, #279, #291, #292, #309, #335)

## [0.1.0-beta.12] - 2026-09-30

### Changed

- Latencies are coloured by speed again: green below 100 ms, yellow below 300 ms, and red from 300 ms or when the node did not answer. This applies to the nodes table and chart, the node menu, the Activity latency tile and the Policies member grid. (#231)
- The release attaches honk-core debug builds rebased on daeuniverse/honk main. They add main's VLESS Vision uplink padding and splice handover ([honk#304](https://github.com/daeuniverse/honk/pull/304)), compare DNS upstream names without their quotes ([honk#305](https://github.com/daeuniverse/honk/pull/305)), and embed doona 0.1.0-beta.12.

### Fixed

- On a phone, the About dialog shows the doona version; only the top bar leaves it out for lack of room. (#228)

## [0.1.0-beta.11] - 2026-09-30

### Changed

- Name lists sort by the interface language: pinyin in Simplified Chinese, stroke order in Traditional Chinese, and Latin names before Chinese ones in English. (#226)
- Events of a kind this version does not know appear on the Events page with their raw kind and the resource they name. (#225)

### Fixed

- The release attaches honk-core debug builds that start with a state database written by the builds attached to 0.1.0-beta.9, which the builds attached to 0.1.0-beta.10 refused ([Glassyiris/honk#85](https://github.com/Glassyiris/honk/pull/85)).
- The new-version notice appears only when the service worker holds a different build from the open page, and a notice left by an earlier build is dropped. (#223)
- The open-at label names the configuration source it opens. (#223)
- The release packages install every licence file that NOTICE cites and a THIRD-PARTY-NOTICES.txt for the production dependencies, and the package metadata declares the image licences. (#224)

## [0.1.0-beta.10] - 2026-09-30

### Added

- A connection, flow record or trace result opens the shared add-rule dialog with its domain, destination or source address. The dialog offers exact domains before subdomains, names a duplicate rule without blocking it, and offers Copy rule after a target is chosen when no writable configuration can take it. After a rule takes effect, View rule opens it in the list. (#172, #210)
- The DNS resolution log, query results and cache can start a DNS request or response rule. The dialog offers the relevant name, answer address, client and record type, and can create a missing request or response rule block. Held DNS rules can be reviewed and applied from their lists. After a DNS rule is written from Query, Query again repeats the query for its original name when the backend offers DNS queries. (#165, #175, #209)
- The Nodes table searches every source while a search is entered and shows a Source column for the matches. Clearing the search returns to the selected source. (#176)
- Search includes the Connections, Nodes and Policies tabs, DNS rules by condition and target, and page tabs in its empty-result guidance. (#195)
- When a subscription has one identifiable declaration, its More actions menu offers an edit action if that source is writable, including an include file under a read-only main source; otherwise it offers Open source. Editing changes its name or URL while keeping the other options and comments. A duplicate subscription name opens the source instead. A name clash, a `subtag(...)` reference in another file, or a filter expression naming the old tag blocks a rename; exact `subtag(...)` filters in the same file can be updated with it. After a conflicting save, the next attempt uses the current source revision. (#179)
- A connection detail can start a routing trace with its source port and process. Trace results link to the rules, groups, nodes and names they show; a rule link opens the list only when the result and list belong to the same routing generation. (#174, #210)
- The editor toolbar offers Find, Go to line and an Editing commands menu for undo, redo and comment toggling. Find and Go to line also work in a read-only source. (#169)
- Policies offers the Score policy when choosing a group's selection policy. (#201)
- Activity shows process CPU usage in place of the memory stat card; its value opens System status. Rate tiles open Connections on the traffic tab, and the active-connections tile opens the list. (#173, #186, #194)
- Activity rankings, outbound usage and node latency link to filtered Connections or the corresponding node. DNS statistics, resolution records and rule lists link to the related DNS view or configuration section. Events, logs and flow records link to the flow, configuration or recording settings they name. (#171, #173)
- Settings > About opens the keyboard shortcut dialog and the guide. Routing rule rows can open their outbound settings, Nodes can refresh all subscriptions, and the DNS resolution log offers Load older records below its list on a phone. The Nodes table names the selected source, and Activity's latency menu explains that choosing a node changes only the displayed latency, not routing. (#170)
- A saved quick setup offers links to Nodes, Policies, Routing rules and the file it wrote. A group change offers View group, and a new subscription offers View nodes with that subscription selected. (#173, #187)

### Changed

- The release attaches honk-core builds of honk e2dc7c0b (`debug.2026.9.30.native-api.3`), which implement the final native API contract and include honk's fix for a `domain()` condition that mixes `geosite:` with ordinary entries ([honk#303](https://github.com/daeuniverse/honk/pull/303)). (#178)
- Monitor contains Activity, System status and the new Routing log page for the routing map and flow records. Rules keeps routing rules, DNS rules and trace simulation; Configuration opens first in its hub. Old links to the map and flow records lead to their new page. Connections opens on Traffic. On phones, the hub strip keeps the current page visible, and Back returns through visited pages. (#166, #176, #180)
- The top bar shows Apply only while rules are held; it writes those rules. Reload honk is a separate confirmed action and leaves held rules in place. Rule writes and configuration edits use Apply, and success messages say when a rule is in effect. Held rules remain when an activation reports that nothing was written. (#178, #187, #189)
- The add-rule dialog shows the current outbound or DNS upstream beneath an initially empty target field instead of choosing that target for the new rule. It warns when a routing rule would keep the current outbound and explains where the rule will be inserted. (#199)
- Connection detail actions, subscription removal and policy group commands move into More actions menus, leaving one primary action on each panel. (#198)
- A tile with a linked value can be opened from anywhere on the card. (#192)
- The China palette's light and dark modes are named Day shift and Night shift. The keyboard shortcut dialog groups commands into sections and shows page shortcuts as G followed by a letter in separate keycaps. (#202, #203, #207)
- The interface calls the configuration revision Config version, the global mode's target Global mode outbound, and the documentation link Guide. `generation` remains a technical field. (#190)
- Overview is named System status, the Policies page's Arrange tab is named Group membership, and configuration module shortcuts say Open source file. (#176)
- A trace run in query mode shows the DNS query answer separately from the simulations for its returned addresses, with query time and simulation time shown apart. (#165)
- The final API contract governs sign-in, paging, group edits, DNS queries, operation results and errors; an older honk build shows an update message at sign-in. An expired page restarts at the contracted limit. Node and subscription writes wait for asynchronous operations to finish, and a node write conflict keeps the backend's own message when it identifies the cause. Activation notices distinguish a failed, degraded or unconfirmed outcome. (#178)
- Policies waits for initially visible group cards to load their details and nodes before showing them; a card scrolled out of view does not hold the page open. An unset tolerance is labelled as the engine default in the check settings dialog. (#205, #210)
- System status marks hooks that honk attaches without reading back as Not verified and explains why. When the final contract reports them, it also shows cgroup and other eBPF attachments. (#165, #178)
- A disabled Apply or Save button no longer has a "No changes" line beside it, and a healthy Activity latency tile no longer shows a Good light. (#193)
- A first visit tries the browser's preferred languages in order. (#213)
- Plain lists use each catalogue's separator. (#213)
- Byte, rate and login-game units and shortcut key names come from the catalogues. (#214)
- The login game's numbers use the selected language's thousands separators. (#214)
- Latency summaries, submenu choices and chart label-value pairs are translated as whole messages. (#215)
- Chinese copy keeps `routing`, DNS `request`/`response`, `ACL4SSR Mini`, `ACL4SSR Online` and `ACL4SSR Full` verbatim; zh-TW uses 檢視 for view. (#218)
- Decimals and durations follow the selected language, and file counts pick their plural form independently of the rule count. (#221)

### Fixed

- Node latency tests probe through the node over HTTP to honk's configured check URL. A bare TCP connection to the node's server is used only when the backend does not offer HTTP probes, so Hysteria2 and TUIC no longer fail solely because their server does not accept TCP. IPv4 and IPv6 results are combined, and known probe failures show a translated reason instead of a raw code. (#208)
- Node and policy latency values use the normal text colour below 600 ms, yellow at 600 ms or above, and red only when unavailable. The Activity latency tile uses the same colour threshold for measured values and a red status light when unavailable. (#208)
- Policies edits a group in the source file that declares it, including an include file. A read-only file is named as the reason editing is unavailable, and a group declared more than once is refused. If no loaded configuration file defines the group, the disabled edit action says so. The page refreshes group selection while visible. (#163, #177)
- An expired DNS resolution-log cursor starts again at the newest page instead of retrying the expired cursor. A DNS cache listing whose snapshot becomes unavailable restarts its walk once after the backend's requested wait. A discovery request refused with a contract error reports that refusal instead of offering an obsolete token sign-in. (#163, #209)
- On an engine whose configuration syntax doona does not know, the global outbound mode is shown as not provided instead of being read or written as a dae rule. (#163)
- Rules remains available when the backend offers DNS rules but no routing rules. (#209)
- A connection forwarded by the kernel cannot be closed from its detail, and the disabled action explains why. Rules in an include file and other blocked edits name the reason instead of leaving an unexplained action. (#184)
- A missing application chunk after an update reloads the page once when its loading boundary catches the failure. A failed language catalogue or search dialog load keeps its own error handling. (#196)
- Narrow menu items keep their titles visible when their descriptions wrap. Hidden tab panels keep their width when reopened; DNS log type and duration columns fit their values. A table at fractional zoom no longer drops a column after its first layout. (#181, #183, #185)
- A refused synchronous write, including closing connections or changing runtime settings, is reported without retrying the write. (#168)
- The China palette's pinned top bar no longer carries a torn strip of its hero image over scrolled content. The Glass palette keeps the sign-in game's mortar and score card readable. (#167, #204)
- When a new version took over an open page before its language had loaded, the update notice showed message keys such as `ui.newBuild` instead of its text. It now waits for the language to load. (#212)
- The startup failure screen reads its text and Retry label from the catalogues, including when the saved language cannot load. (#213)
- Request IDs travel as error metadata, so notices no longer extract them from translated text. (#215)
- The demo's configuration validation diagnostics are translated by code in both rows and editor marks. (#216)

### For contributors

- The bundled API contract moves to api-standardize `honk` at `1fb08ad`. The conformance tool follows the final contract, including its status codes, paging, operation starts and event invalidation. (#178)
- The browser suite runs over four parallel CI runners. (#200)
- Plurals use each language's CLDR categories and a named plural selector; English fallbacks use English rules. (#217)
- Language-neutral tests use French and Arabic fixtures without bundling them as languages. (#217)
- CONTRIBUTING requires configuration keywords and preset names to stay verbatim in translations. (#218)
- Catalogue keys have area prefixes, and duplicate messages are merged. (#219)
- `check:i18n` scans visible literals with an AST and checks CodeMirror phrase arguments. (#220)
- Font faces come from the language registry. (#220)

## [0.1.0-beta.9] - 2026-09-28

### Added

- Rules has a DNS rules tab beside the routing rules. It lists the request and response rules the backend returns from `GET /dns/rules` and adds, edits and removes them in the source that declares them, as the routing rules do. A DNS upstream is written with its quotes exactly as declared. The tab appears when the backend lists DNS rules. (#148, #151)
- The connection detail can edit the matched rule's outbound: the rule's dialog opens on Rules and changes only the target, keeping the condition and any comment. The action appears only when the rule is found in a writable source. (#150, #158)
- A DNS resolution record opens a new DNS request rule for its domain, prefilled with a suffix condition that also matches subdomains. The link appears when the backend lists DNS rules and the configuration is writable. (#150, #158)
- The China palette. Clock-in (light) is rice paper with a flag-red banner and All-nighter (dark) a red and gold poster. A red sky with the five stars and Tiananmen Square runs across the top of the page, and cards take turns with faint drawings of the Great Wall, Mount Tai's South Gate of Heaven, Kuimen and Sun Moon Lake. In this palette a healthy or running state reads Improving and an unavailable or degraded one Severe test. NOTICE and `REUSE.toml` credit the Openclipart and Wikimedia Commons sources. (#143, #155, #156, #158)
- The sign-in page offers the palette menu between the language menu and the theme toggle. (#139)
- The geodata card has a Verify checksum switch when the backend reports one, for mirrors that answer a missing `.sha256sum` file with an error page. The two checksum failures point to it; a mismatch says the file may be damaged or altered and that verification should be turned off only when a trusted mirror's `.sha256sum` file is known to be wrong. (#144, #158)
- The check settings dialog on Policies edits a group's tolerance and idle timeout when the group lists them as changeable. (#147)
- The connection detail shows where the chain came from: recorded during routing or reconstructed from retained records. (#147)
- Overview shows runtime degradations, the features honk keeps running reduced after a recovered failure, as warnings on the Datapath card. They show even when the datapath cannot be read. (#152, #158)

### Changed

- The release attaches honk-core builds of honk 3ff52762 (`debug.2026.9.28.native-api.4`), which serves the DNS rules, runtime degradations and the checksum switch. (#161)
- The first navigation hub is named Activity and lists Activity before Overview, so it opens on its first tab. (#140)
- Rules lists its tabs as Routing rules, DNS rules, Routing map, Flow records and Trace simulation, and opens on Routing rules; a link to the map still opens the map. DNS lists Statistics, Resolution log, Cache and Query, and Settings shows Appearance before Backend actions. (#148, #149)
- Automatic flow recording is labelled On flow demand, and a note says that any client's flow requests start it and that it continues for 60 seconds after they end. (#136, #158)
- Without the state database, the backend actions card says that honk takes the geodata URLs from `geosite_download_url` and `geoip_download_url` in `experimental.native_api` and does not update on a schedule, and links the documentation and Configuration. Known geodata download failure stages have their own message; an unknown stage shows its code. (#142)
- Overview shows No limit when the cgroup sets no memory limit, leaves out the cgroup scope when it is unknown and eBPF kernel memory when it is not reported, and hides partial eBPF hook visibility. A map whose occupancy is not read shows only its capacity. (#153)

### Fixed

- On a stock honk, Connections and Rules showed no flows unless flow recording was set to On. They now request flows while open. (#136)
- Pages no longer miss a change made while they open, such as another client's configuration or rule edit: they read their data once the event stream is ready. Behind a proxy that holds the stream back, pages still load after five seconds, and the configuration and rules refresh every 30 seconds while the stream stays silent. (#160)
- Connections and Rules request flows on the shared event stream instead of opening a second one, so they no longer count twice against the backend's client limit and also work on backends that send flow updates without flow gaps. (#160)
- Pages with tabs no longer move by a tab's height after the first frame, and the Connections table no longer resizes itself after opening. (#141)
- When another client changed a group's check settings, every save from the open dialog was refused as a conflict. The dialog now reads the group again, keeps the fields the user edited, shows the values the group took, and the next save checks for conflicts against them. (#145, #158)
- Policies no longer offers group switching or check settings when the backend turns them off for all groups, where every save failed. (#157)
- After a rate-limited sign-in, the button stays disabled and counts down the wait instead of meeting another refusal, and the note above the form clears when the wait ends. (#157, #162)
- The rule lists link each rule to its line on a read-only backend too. The DNS rules tab no longer breaks Rules on an older backend, and a DNS list without a written fallback takes new rules inside its block. `upstream()` in DNS rules is highlighted as a call. (#148, #158)
- In the Glass palette, quiet negative buttons such as Close all are filled with Apple's increased-contrast red, and red text uses that red, so both meet contrast on the translucent surfaces. A quiet button pressed by keyboard or touch shows its pressed fill. (#154)
- The demo answers as the API contract describes: required fields are present, elapsed times are whole milliseconds, lists page 100 rows by default and at most 1000, discovery serves its public view before sign-in, and features a profile turns off are refused. (#159)

### For contributors

- Each language's strings are in one JSON catalogue, `src/i18n/locales/<id>.json`, and `src/i18n/languages.ts` lists the languages once. A language can be partial and fall back to English. `check:i18n` checks every catalogue against `en.json`, including each plural form's placeholders and repeated keys, and `--missing <id>` lists what a language lacks. CONTRIBUTING describes how to add a language. (#137, #158)
- Each palette family has its own stylesheet, a palette can reword a few statuses, and CONTRIBUTING describes how to add a palette. (#138, #143)
- `pnpm check` validates the demo backend in each profile against the bundled OpenAPI contract, and `check:gen` fails when the vendored contract no longer matches the SHA-256 pinned in `SOURCE.md`. (#159)
- The API contract is pinned at api-standardize aa7103a. (#144, #152)

## [0.1.0-beta.8] - 2026-09-28

### Added

- Each release attaches the eight honk-core builds of honk's `debug` pre-release, so honk does not have to be compiled: x86_64 and aarch64, glibc and musl, each with mimalloc or the system allocator. `honk-source-<commit>.tar.gz` holds the source of the honk commit they were built from and `HONK-SOURCE.txt` names that commit; `SHA256SUMS` lists every release asset except itself. The builds are attached until honk publishes a release with the native API. (#109, #117)
- Sign-in is a full page instead of a dialog over an empty window, with its own language menu and theme toggle. From 1024 pixels wide, a panel beside the form shows a construction scene that becomes a small Flappy Duck game when pressed. The form keeps working if the scene fails to load, and the scene is a still picture when reduced motion is requested. (#107, #114, #115)
- The public demo opens on the sign-in page with its account filled in: user name `demo`, password `demo`. (#107)
- The setup guide is a separate documentation site in English, Simplified Chinese and Traditional Chinese, maintained in [Zakkaus/doona-docs](https://github.com/Zakkaus/doona-docs). Sign-in and Settings > About link to it; the sign-in hint for a backend without the native API and the read-only outbound mode help open its troubleshooting sections. (#100)
- The documentation site has step-by-step installation pages for Debian or Ubuntu, Fedora or RHEL, Arch Linux, Gentoo, OpenWrt and other systems, and follows the layout of the React Spectrum docs. Its search ranks titles first and works from the keyboard, the 404 page is in the reader's language, and Chinese pages use the Spectrum CJK type scale. Colours are correct in Safari 17.0 to 17.4, and links into doona's source work when the pages are read on GitHub. The pages are shared under CC BY 4.0, and the header links to the demo. (Zakkaus/doona-docs#1, #2, #3, #6, #11, #13, #14)
- Help buttons explain unclear states and terms on Overview, Connections, Configuration, Rules, Policies, DNS, Events, Logs and Settings. (#98)
- Overview lists the features that are off in a full-width card, one row per cause. Where one applies, a row explains the cause, gives the configuration lines that turn the feature on, or links to the documentation or Settings. The rule list, validation and closing connections are listed when the backend lacks them. The count on Activity links to the card. (#102)
- A disabled action says why in a line beside its buttons, visible at every width, where before the reason was only in a tooltip that touch does not open, or missing. This covers Configuration, Activity, Policies, Rules, DNS, Nodes and Settings, and the dialogs for new rules, subscriptions and nodes. Screen readers read the line as the button's description. (#97, #127, #130, #133)
- Connections can collapse and expand each group, or all groups at once, while the list is grouped. (#93)
- On Events and Logs, pressing a row, or Enter or Space on it, shows its full text below the table, so text cut on a phone can be read; pressing the row again hides it. (#105)
- The demo shows its error states when opened with `?scenario=faults`; `?scenario=` returns to the healthy demo. (#103)

### Changed

- The demo behaves as a healthy honk: it seeds no failures, and switching the outbound mode works. (#103)
- The Overview header and the Activity status add a degraded or failed datapath to the engine state, in the matching tone. The Overview header links to the Datapath card. (#102)
- Backend features on Overview lists only the features that are on. (#102)
- Configuration shows each source's path once. A read-only source has one badge naming the reason (generated, subscription, read-only, contains secrets, redacted or text not returned) and no Validate button; when configuration writes are off, help beside the badge says how to turn them on. Every source with text has one line saying what it is and what can be done with it, and all source editors start at the same height. (#101)
- A writable source is edited in place, without an Edit button. Typing, pasting or tapping in a read-only source shows one notice with the reason. (#101)
- When a save finds that the file changed on disk, the source card, the modules and the quick setup show an alert and wait until the draft is kept over the change or discarded; previously, the draft was applied to the changed file without warning. A module draft carries over on its own when the change is outside its section. (#118)
- Read-only code editors show no caret or current-line highlight; the line a source was opened at keeps a marker. (#97)
- The must switch in the new-rule dialog reads Lock this outbound, with a line explaining what a locked outbound skips. (#91)
- The outbound mode card and the Arrange review label their button Apply and reload, as Configuration does, since all three write the configuration and reload it. (#126)
- Below 600 pixels wide, tables keep every column at its minimum width and scroll sideways, instead of dropping columns until the rest fit. Wider screens drop columns as before. (#128)
- On Policies, a large node group lays out its tiles like a small group: the same columns, tile width and edges, with room left for the scrollbar. (#125)
- The busiest-host tile on Connections takes two shares of its row. A host that still does not fit keeps its end visible and shows the full name on hover, focus or tap. (#99)
- When a subscription refresh leaves the datapath degraded, the notice says that new connections proxied through userspace are refused and points to Overview. (#98)
- The Chinese token sign-in heading and missing-token message use formal wording. (#107)
- README screenshots are rendered by the documentation site on each deploy and are no longer stored in the repository. (Zakkaus/doona-docs#6)
- NOTICE, `REUSE.toml`, the READMEs and the `OFL.txt` shipped with the fonts name Adobe as the copyright holder of Noto Sans TC and SC. The documentation site credits Adobe for the Spectrum icons, fonts and design. (#122, Zakkaus/doona-docs#12)

### Fixed

- Errors with the reused codes `invalid_request`, `unsupported_value` and `state_conflict` keep the backend's own message beside the summary. (#94)
- A backend that never answers no longer leaves a page loading. API reads fail when the headers, or the next part of the body, take more than 15 seconds to arrive, and writes when they take more than 30; the event and log streams keep their own limit. Sign-in and sign-out time out the same way. After a read timeout, Retry fetches the data again. A write timeout says the change may have been applied and asks for a reload before trying again. (#104, #118)
- Apply and reload is disabled when a refetch makes the open source read-only. Undo after Cancel no longer restores the discarded edits. (#101, #106)
- The must switch in the new-rule dialog aligns with the outbound picker. (#90)
- A connection opened by its link unfolds its collapsed group, and so does a selected connection that moves into another folded group. Outbound groups no longer unfold when the language changes, and an outbound named like a built-in label keeps its own group. (#93, #118)
- When an ordinary rule precedes the must rules in the routing block, doona's refusal to switch the outbound mode says to move the must rules to the top and names the rule. (#103)
- Trace field errors wait until a field is filled. Chrome no longer reports `apple-mobile-web-app-capable` as deprecated. (#103)
- Help buttons and status lights align with the centre of their text. (#98)
- Logs and the flow distribution say when the configuration forbids their recorder. Test all no longer blames TCP probe support when it is unavailable for another reason. (#98)
- The minimum password length applies only to the administrator password created at setup, not to signing in. (#107)
- A failed suspend or resume shows its translated message again (`lifecycle_failed`). (#115)
- Overview no longer gives honk's causes and fixes for resources an older backend leaves out of its capabilities; they are listed as not provided by the build. When another engine gives no reason, a read-only main configuration no longer claims one. (#118, #132)
- A read-only source is labelled as containing secrets only when its text defines a `native_api` or `clash_api` block; otherwise it shows as read-only. (#118)
- The health-check URL dialog sends only the fields that were edited and offers the check settings that the group's `mutable_config` lists. A save no longer replaces a change another client made to the same field: it fails as a conflict and the dialog stays open. (#106, #118, #132)
- The new-source dialog warns that a path is not included only when no loaded file includes it, and resolves include patterns from the main configuration's directory, as honk does. (#118, #131)
- A geodata update whose result cannot be confirmed is shown as unknown, not as failed. (#106)
- A new source whose read-back fails stays created, and a late result no longer reaches a reopened new-file dialog. A selected diagnostic stays selected across polls. In the demo, a new source whose name has a space, a non-ASCII character or `?` opens once created. (#106)
- The demo refuses source writes over honk's size limits, a second create of the same path and a create past the source limit, as honk does. Demo sign-in works over plain HTTP on a LAN address, where browsers do not provide `crypto.randomUUID`. (#118, #124, #131)
- The DNS device filter error appears under its field and is read with it by screen readers. The DNS log's time column fits relative times. (#105, #106)
- The note on the Arrange tab of Policies no longer mentions an Add menu on each row; it points to Add to group below the list and to Review and apply. (#111)

### For contributors

- CONTRIBUTING describes the architecture and the import allow-lists, and lint enforces the engine boundary. (#123)
- `tools/honk-commit.txt` pins the honk commit a release bundles; the release workflow fails unless honk's `debug` release, its target and its source tag name that commit. (#117)
- The API contract is pinned at api-standardize 3640713. (#116)
- The store, the configuration page, the engine explanations, the sign-in outcomes and the connection test were split into smaller modules, and unused code and duplicate strings were removed, without changing behaviour. (#108, #119, #120, #121, #126, #129)

## [0.1.0-beta.7] - 2026-09-27

### Added

- Overview shows the backend process's CPU usage.
- Connections shows each connection's upload and download rates, calculated from successive samples.
- Policies lets you edit a group's health-check URL.
- Configuration can create a new source file when the backend supports it.
- A failed first fetch of a new subscription offers Retry in its toast; a new build offers Reload. Toasts with actions remain until dismissed or used.
- Settings lets you place notifications at the top or bottom, centred or aligned to the end.

### Changed

- Toasts keep their status colours and separate the summary from backend details. Show all and action buttons share a footer on desktop and phones; request IDs stay in the console instead of the toast.
- Desktop tabs are 34 pixels tall, name lists use consistent sorting, and equally sized connection filter groups keep a stable order.
- Configuration shows module sections from read-only includes and groups repeated diagnostics.
- README screenshots reflect the current desktop and phone layouts in all three languages.

### Fixed

- Configuration completion reads groups from every source and preserves each group header's original quotes. Quick setup preserves the same names in generated routing rules.
- After a conflicting source save, the editor keeps the draft and uses the refreshed source as its next save's base. Reloading clears validation results from the previous generation.
- Activity finds the outbound mode line by its marker rather than its position in the file.
- DNS rejects an invalid device address without dropping the last valid filter. Closing one connection no longer clears another connection opened while the request was pending.
- The routing map waits for its nodes before settling. Connection rates discard baselines from lists no longer held by the store.
- Retrying a refused event stream reconnects it, recovered capability errors clear, and a refused first-page request is not repeated without a cursor.
- Settings can sign in again after signing out, distinguishes a rejected token from a connection failure, and reports unavailable session storage as a storage error.
- Geodata preset changes ask for confirmation when they lack categories used by the configuration. Operation errors identify the failed stage when the backend provides it.
- Paused logs show the held record count. Gap summaries omit a zero dropped count, and Activity notice summaries align in one column.
- Long backend versions end with an ellipsis; available backend capabilities use a status dot.
- A pending keyboard navigation prefix clears when the filter shortcut has no field to focus, and near-viewport content keeps its observer across callback changes.

## [0.1.0-beta.6] - 2026-09-26

### Added

- The side navigation shows the connected backend's name and version with a connection light. It opens a card with the connection state, API, build and backend URL, and buttons for About doona and for editing the backend in Settings. On phones the same card opens from the overflow menu.
- About states that doona talks only to the backend it is connected to and sends nothing elsewhere.
- Settings offers a mirrored layout for left-handed use.
- A right-to-left language lays the page out right to left; adding one needs only its catalogue.
- Node latencies carry a green, yellow or red dot, which keeps the tone visible in palettes that show latency text in the body colour.
- Hovering or tapping an Activity sparkline shows the sample's value and time.
- On touch screens, a tap reveals the full text of a truncated table cell.

### Changed

- On phones, the Connections filter field takes the toolbar row and the other filters fold into one menu.
- On phones, the busiest connection takes a row of its own, and a host too long for it keeps its end visible.
- On small phones, key-value facts use two columns, truncated drawer values wrap, table row actions stay reachable, and the column resizer is wider.
- On phones, the Activity node picker stays inside its tile, custom geodata URL fields use the full width, and the subscription remove button stays on its row.
- On short landscape phones, the top bar scrolls away instead of covering the page.
- A tab bar that overflows scrolls the selected tab into view and fades its cut edge.
- The Arrange hint no longer says the tray is on the right when it is below the groups.
- Heatmap time marks are larger.
- Translations use one term per concept, the English copy is tidier, several mistranslations are corrected, and Simplified Chinese distinguishes blocking from DNS interception.
- CONTRIBUTING describes how to correct a translation and how to propose a new language.

### Fixed

- A routing trace simulates the first IPv4 and first IPv6 answer and shows the full resolution, instead of refusing a name with several addresses.
- Buffer overflow gaps no longer appear on the Activity home card; Events still lists them.
- A configuration write the backend accepted is reported as unknown, not failed, when the following status poll fails.
- The add-rule dialog preselects no outbound until the groups are read, instead of showing a wrong one.
- Donut charts with more than sixty slices no longer draw a slice with a negative angle.
- Chart tooltips are announced politely, so moving through a chart does not interrupt the screen reader.
- A gap summary that names no record starts at its reason instead of a dash.
- Chart tooltips stay inside their card on narrow phones.

## [0.1.0-beta.5] - 2026-09-26

### Added

- Settings shows geodata presets, custom source URLs, automatic updates, a download route and update status when the backend supports them.
- The Connections Traffic tab shows node latency, including P50 and P90 across nodes and which nodes carry current connections, when health data is available.
- When rules are writable, connection details can create a routing rule from the destination and apply it immediately or hold it for later. A matched-rule link opens the rule list.
- The add-subscription dialog offers the refresh interval, User-Agent and cache option when the backend advertises them.
- Navigation groups pages into Overview, Traffic, Routing and Settings hubs, with a bottom bar on phones.
- The top bar has a separate reload action and shows the number of held rules to apply.
- Settings shows manual installation steps for Safari on iPhone and iPad, and Safari 26 or later on macOS, when no install prompt is available.

### Changed

- Until a language is chosen, doona follows the browser's first language preference; a saved choice still takes precedence.
- The Connections and flow records tables show the final node or outbound instead of the full chain. Details and CSV export retain the chain, a tooltip shows the path when a group precedes the node, and a saved hidden column stays hidden.
- Geodata settings save as they change. Custom URLs remain editable when their initial values came from the configuration file; restarting honk can restore URLs named in that file.
- Segmented controls that do not fit become a picker instead of scrolling or clipping.
- On narrow Activity tiles, sparklines sit below the value and use the tile width.
- On phones, top-bar options use submenus, and longer page action groups move extra actions into a menu.
- Initial page loads download less shell code, and visitors using a real backend no longer download demo code for offline use.
- Activity charts download less JavaScript. In measured large-list scenarios, node searches and probes, connection sorting and selection, and log bursts use less scripting time.
- The README includes a page tour and phone guidance, and demo links point to https://demo.daeuniverse.org/.
- Internal restructuring of charts, shared components, routes and styles leaves the UI and behavior unchanged.

### Fixed

- Restart-only configuration refusals name the affected settings, and a file written without a successful reload is reported as unapplied.
- Repeated configuration conflicts explain when the file on disk differs from the running configuration.
- Runtime settings refresh after activation, and retries no longer replay writes without an idempotency key. Configuration validation and routing traces, which write nothing, still retry after a temporary refusal.
- DNS statistics stay usable when a log page is refused for size. Failed reads show one retryable error, and early-ended pages show how many records loaded without assuming why they ended.
- Close all handles connection sets above the backend's bulk limit in batches and reports connections left open when a batch stops.
- Configuration validation and writes report the advertised size limit before sending an oversized request.
- Relative times and traffic and memory chart windows use the backend host's observed time when it is available.
- Event and log streams reconnect after missed heartbeats. Gaps from expired cursors are marked, including in exported logs.
- Unknown operation and probe results are shown as unknown instead of failed or unreachable; new backend enum values are shown instead of blank labels.
- Policies, fallback groups, recorded log levels, delayed retries and degraded subscription refreshes are described according to the backend's actual behavior. Known backend error codes have translations.
- Module diagnostics stay in place while typing and when switching sections, and code scrolled sideways no longer shows through the line-number gutter.
- Password sign-in works with the backend's public discovery response.
- The demo's traffic history advances with time, so Activity charts retain a full recent window after a tab has been in the background.
- The demo keeps refused settings patches atomic, updates required geodata categories after configuration changes and redacts secret-bearing parts of geodata URLs.
- Connection rules can be placed before the earliest writable rule. Rule creation waits for groups to load, and the matched-rule link remains available on read-only configurations.
- A rule value containing parentheses or `&&` is refused, because honk would read it as rule syntax.
- Held rules cannot be discarded or applied concurrently while an apply is running. Written rules leave the pending list even if reload fails or its result is unknown, and partial results count every written rule.
- Geodata controls follow backend capabilities, including older backends without download-route settings. Custom URLs cannot be edited while saving, so later input is not lost.
- DNS cache usage is read again after a flush or deletion; an older cache walk cannot restore stale usage afterward.
- Chart arrow keys keep working after the data shrinks. The Outbound downloads chart has one named keyboard stop, and its tooltip no longer sits under the centre total.
- Keyboard focus stays on a segmented control when resizing switches it between buttons and a picker.
- On phones, the bottom bar and the hub page switcher replace the history entry, so Back no longer retraces every tap.
- An arrow key pressed right after a phone submenu opens is no longer undone.
- A popover opened near the right edge keeps its width instead of shifting while it is placed.
- Screen readers announce a retry wait once instead of every second.
- A failed node read shows an error in the Connections latency card instead of silently removing it.
- Table columns and page width stay steady while rows load, tables change layout or pages change height.
- Table lines, row hover and other quiet fills stay visible on cards in the Rosé Pine dark, Nord and Kary palettes, and touching a chart point no longer leaves a hover state stuck.

## [0.1.0-beta.4] - 2026-09-24

### Added

- dae text outside the editor is highlighted with the editor's colours, in policy arrangement, rules, the configuration wizard, configuration issues and flow details.

### Changed

- Release assets carry the upstream version without `v`, and each package keeps its own format's version inside: `0.1.0~beta.4-1` for deb, rpm and ipk, `0.1.0beta4` for Arch.
- The API contract is pinned to the upstream api-standardize `honk` branch, which now includes rule sources named by id, recorder modes, password sign-in and DNS cache usage.
- Package recipes list every architecture and declare the licences of the bundled npm packages; the Gentoo ebuild maps alpha, beta and rc versions to their tags.

### Fixed

- The outbound mode card shows the current mode, read-only with the reason, when the main configuration cannot be written.
- The dae highlighter no longer colours digits inside names as numbers and keeps an address or CIDR as one number.

## [0.1.0-beta.3] - 2026-09-24

### Added

- A public demo on GitHub Pages with sample data from the built-in mock backend.
- A clear message when an engine has no native API, instead of a token prompt.

### Changed

- Releases no longer include a node_modules archive; package recipes install the prebuilt tarballs.
- The READMEs and guides state which honk builds serve the native API and lead with password sign-in.
- Card values keep secondary facts on a caption line, cards in a row stay equal in height, and the capabilities list uses columns.

### Fixed

- An updated build could miss the page language for offline start.
- The Events page left out events received before it opened.
- Layout on tablets and phones for Overview, DNS, the routing map and other pages.
- Sticky table headers and overlays showed content through them in the glass palette.
- Untranslated datapath errors and the rule editor's must switch.

## [0.1.0-beta.2] - 2026-09-24

### Added

- Password setup, sign-in and sign-out for supported backends.
- Group membership editing and group ordering by drag or menu.
- DNS query analysis and cache status, node latency charts, connection traffic plots and log level heatmaps.
- Configuration module editing, recorder settings and links from module cards to their sources.

### Changed

- Show routing as a device-aware tree and open a rule editor from a flow.
- Keep data tabs mounted and use shared fact cards, labels and confirmation dialogs.
- Provide Alpine, OpenWrt, Gentoo, Nix and nfpm package recipes for this beta release.

### Fixed

- Keep source edits within their rules or fields and validate typed values before writing them.
- Preserve each tab's backend session, show failed reads in place and keep loading layouts stable.
- Report DNS cache usage by entry count and cache only the active language for offline use.

### Performance

- Load search, page code and language fonts when needed; reuse warm pages.
- Reduce idle polling and event refetches, retain unchanged results and virtualize longer lists.

## [0.1.0-beta.1] - 2026-09-21

### Added

- A virtualized connections table, flow graph, rule distribution and richer runtime views.
- A configuration editor with validation, diagnostics, quick setup and rule editing.
- Subscription and node management, live logs, backend settings and search across pages.
- Installable offline shell, multilingual messages and release archives with optional fonts.

### Changed

- Consolidate the interface around the native API and shared controls.
- Show retained flows, rule distribution, traffic history and backend capabilities in the product pages.
- Package the beta for distribution and verify archive checksums in the release workflow.

### Fixed

- Guard unsaved configuration changes and hidden routes, and keep streams reconnecting after interruptions.
- Match live backend resource limits and operation responses.

### Performance

- Load feature pages on demand and virtualize the connections table and long node menus.

## [0.1.0-alpha.2] - 2026-09-15

### Added

- A typed native API client, contract-backed mock and resource hooks.
- Connection and flow details, per-network policy selection, routing traces and live events.
- DNS cache actions, runtime controls, traffic history and outbound usage.
- More light and dark palettes, a glass theme and a validation page.

### Changed

- Replace fixture-backed page data with native API operations and capability-aware navigation.
- Keep the glass theme on a gradient wallpaper after trying photo wallpapers.

### Fixed

- Apply the saved palette before first paint and keep long menus from scrolling sideways.
- Show diagnostic reasons and error counts clearly in validation.

### Performance

- Filter and virtualize large node lists and load picker sections in pages.

## [0.1.0-alpha.1] - 2026-09-15

### Added

- An activity dashboard and a themed shell with Rosé Pine, Catppuccin and Nord palettes.
- Themed tables, forms, dialogs, tabs, detail cards and status displays across the initial pages.

### Changed

- Adapt the top bar, cards and controls to narrow screens.
- Align control sizes, links, separators and alert dialogs with the shared UI kit.

### Fixed

- Keep table columns and action cells visible and prevent cards and controls from overflowing.

[Unreleased]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.11...HEAD
[0.1.0-rc.11]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.10...v0.1.0-rc.11
[0.1.0-rc.10]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.9...v0.1.0-rc.10
[0.1.0-rc.9]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.8...v0.1.0-rc.9
[0.1.0-rc.8]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.7...v0.1.0-rc.8
[0.1.0-rc.7]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.6...v0.1.0-rc.7
[0.1.0-rc.6]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.5...v0.1.0-rc.6
[0.1.0-rc.5]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.4...v0.1.0-rc.5
[0.1.0-rc.4]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.3...v0.1.0-rc.4
[0.1.0-rc.3]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.2...v0.1.0-rc.3
[0.1.0-rc.2]: https://github.com/Zakkaus/doona/compare/v0.1.0-rc.1...v0.1.0-rc.2
[0.1.0-rc.1]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.20...v0.1.0-rc.1
[0.1.0-beta.20]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.19...v0.1.0-beta.20
[0.1.0-beta.19]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.18...v0.1.0-beta.19
[0.1.0-beta.18]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.17...v0.1.0-beta.18
[0.1.0-beta.17]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.16...v0.1.0-beta.17
[0.1.0-beta.16]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.15...v0.1.0-beta.16
[0.1.0-beta.15]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.14...v0.1.0-beta.15
[0.1.0-beta.14]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.13...v0.1.0-beta.14
[0.1.0-beta.13]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.12...v0.1.0-beta.13
[0.1.0-beta.12]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.11...v0.1.0-beta.12
[0.1.0-beta.11]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.10...v0.1.0-beta.11
[0.1.0-beta.10]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.9...v0.1.0-beta.10
[0.1.0-beta.9]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.8...v0.1.0-beta.9
[0.1.0-beta.8]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.7...v0.1.0-beta.8
[0.1.0-beta.7]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.6...v0.1.0-beta.7
[0.1.0-beta.6]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.5...v0.1.0-beta.6
[0.1.0-beta.5]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.4...v0.1.0-beta.5
[0.1.0-beta.4]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.3...v0.1.0-beta.4
[0.1.0-beta.3]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.2...v0.1.0-beta.3
[0.1.0-beta.2]: https://github.com/Zakkaus/doona/compare/v0.1.0-beta.1...v0.1.0-beta.2
[0.1.0-beta.1]: https://github.com/Zakkaus/doona/compare/v0.1.0-alpha.2...v0.1.0-beta.1
[0.1.0-alpha.2]: https://github.com/Zakkaus/doona/compare/v0.1.0-alpha.1...v0.1.0-alpha.2
[0.1.0-alpha.1]: https://github.com/Zakkaus/doona/releases/tag/v0.1.0-alpha.1
