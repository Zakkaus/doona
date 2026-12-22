Fixed

- Adding a DNS rule from the DNS log, a query result or the cache no longer writes a `request` block into honk's flat `dns.routing` section, which honk refuses; the rule goes into the flat list, and held rules for it show on the DNS rules tab.
- The Telegram DNS rule added with service rules goes into the flat list too.
