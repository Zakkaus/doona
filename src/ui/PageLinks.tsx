import {Link} from './Link';
import {NotificationBadge} from './Badge';

// A hub's sibling pages: quiet buttons over a divider with the current page underlined, so the row reads as
// navigation between pages rather than as the page's own tabs, which are a segmented control.
export function PageLinks({label, items}: {label: string; items: {id: string; href: string; label: string; current?: boolean; dot?: string}[]}) {
  return (
    <nav className="rp-page-links" aria-label={label}>
      {items.map(item => (
        <Link
          key={item.id}
          appearance="button"
          quiet
          href={item.href}
          aria-current={item.current ? 'page' : undefined}
          label={item.dot && item.label}
          aria-describedby={item.dot && `page-${item.id}-dot`}
        >
          {item.label}
          {item.dot && <NotificationBadge id={`page-${item.id}-dot`} label={item.dot} />}
        </Link>
      ))}
    </nav>
  );
}
