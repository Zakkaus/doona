import {createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref, type RefObject} from 'react';
import {ChartDescription} from './charts/description';
import {cx} from './cx';
import {HelpRow, type Help} from './ContextualHelp';
import {ActionHelp} from './Button';
import {ControlSizeContext, type ControlSize} from './controlSize';
import {TextTooltip} from './Tooltip';

// The card surface's class, for a react-aria element that has to be the card itself (a drop zone) and a form that is
// one. Extra classes lay out what the card holds.
export const cardClass = (...layout: Array<string | false | undefined>) => cx('rp-card', ...layout);

// False inside a preview whose frame already names it (a gallery item): its cards and widget sections keep their names
// for assistive technology but draw no title.
export const TitlesShown = createContext(true);
// The name dashboard.css gives the heights of a card that a dashboard cell holds until it first comes on screen
// (DashboardTile), so the preview there keeps the room its Skeleton held; the cards inside it name none.
export const HeldCard = createContext<string | undefined>(undefined);

type Tint = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type TileHeader = {icon: ReactNode; tint: Tint; layout?: 'responsive'};

// A dashboard tile's caption: an icon in a role colour, the label, then any control the caption holds. `labelTip` is a
// tooltip on the label, worked out as it opens. A hidden label is no tab stop: while a narrow responsive tile hides its
// caption (cards-dashboard.css) the tip moves to the icon, never onto the control that takes the caption's place.
export function TileHead({icon, tint, layout, label, labelTip, children}: TileHeader & {label: string; labelTip?: () => string; children?: ReactNode}) {
  const head = useRef<HTMLSpanElement>(null);
  const watch = layout === 'responsive' && !!labelTip;
  const hidden = useHiddenCaption(head, watch) && watch;
  return (
    <span ref={head} className={`rp-tile-head rp-tint-c${tint}`} data-layout={layout}>
      {labelTip && hidden ? (
        <TextTooltip text={labelTip} className={`rp-tile-icon rp-tint-c${tint}`}>
          {icon}
        </TextTooltip>
      ) : (
        icon
      )}
      {labelTip && !hidden ? (
        <TextTooltip text={labelTip} className="rp-tile-caption">
          {label}
        </TextTooltip>
      ) : (
        <span className="rp-tile-caption">{label}</span>
      )}
      {children && <span className="rp-tile-controls">{children}</span>}
    </span>
  );
}
// Whether a responsive tile's caption is hidden by its container query, measured as the head resizes with the tile.
function useHiddenCaption(head: RefObject<HTMLSpanElement | null>, watch: boolean) {
  const [hidden, setHidden] = useState(false);
  useLayoutEffect(() => {
    const el = head.current;
    if (!watch || !el) return;
    const measure = () => {
      const caption = el.querySelector<HTMLElement>('.rp-tile-caption');
      setHidden(!!caption && getComputedStyle(caption).position === 'absolute');
    };
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    measure();
    return () => resized.disconnect();
  }, [head, watch]);
  return hidden;
}

// A card. A titled card is a section named by its heading: the title with an optional control beside it (a toggle, a
// link), an optional note on what the card is drawn from, then the body; a chart in the body is described by the note
// to assistive technology. With `tile` the title is a caption after an icon in a role colour, not a heading, and names
// nothing; the small caption holds its own control (`aside`). An untitled card holds its own header, and takes
// `aria-label` when it needs a name.
// `titleVariant="caption"` keeps a titled region's name without adding a heading. `titleTip` is a tooltip on the title,
// worked out as it opens and reached by hover, focus or a tap, such as when the card's data was last read.
// A tile's caption needs its words, so a card with `tile` must have a `title`.
type CardHeader = {tile: TileHeader; title: string} | {tile?: undefined; title?: string};

export function Card({
  title,
  titleVariant = 'heading',
  level = 2,
  titleId,
  tile,
  note,
  help,
  titleTip,
  aside,
  reason,
  id,
  className,
  tabIndex,
  'aria-label': label,
  children,
  ref,
  size
}: CardHeader & {
  titleVariant?: 'heading' | 'caption';
  level?: 2 | 3;
  // A heading id other code relies on, such as a `?card=` scroll target.
  titleId?: string;
  note?: string;
  // What the title means, in a help popover beside it.
  help?: Help;
  titleTip?: () => string;
  aside?: ReactNode;
  // Why the card's disabled actions cannot run.
  reason?: string | null;
  id?: string;
  // Layout for what the card holds.
  className?: string;
  tabIndex?: number;
  'aria-label'?: string;
  children?: ReactNode;
  // A card that pauses its reads off screen observes itself.
  ref?: Ref<HTMLElement>;
  // The size of the controls inside the card; unset, they are M.
  size?: ControlSize;
}) {
  const ownTitleId = useId();
  const noteId = useId();
  const headingId = titleId ?? ownTitleId;
  const Heading = level === 2 ? 'h2' : 'h3';
  const Title = titleVariant === 'caption' ? 'span' : Heading;
  const shown = useContext(TitlesShown);
  const held = useContext(HeldCard);
  const titled = title != null && !tile;
  const named = title != null && (shown || tile) && (
    <Title className={titleVariant === 'caption' ? 'rp-qlabel' : 'rp-h3'} id={headingId}>
      {titleTip ? <TextTooltip text={titleTip}>{title}</TextTooltip> : title}
    </Title>
  );
  const heading = tile ? (
    <TileHead {...tile} label={title} labelTip={titleTip}>
      {aside}
    </TileHead>
  ) : named ? (
    <HelpRow help={help}>{named}</HelpRow>
  ) : (
    named
  );
  const card = (
    <section
      ref={ref}
      id={id}
      tabIndex={tabIndex}
      className={cardClass(titled && 'rp-titled', tile?.layout === 'responsive' && 'rp-tile-responsive', className)}
      aria-labelledby={titled && shown && !label ? headingId : undefined}
      aria-label={label ?? (titled && !shown ? title : undefined)}
      data-card={held}
    >
      <ActionHelp reason={reason}>
        {aside && !tile ? (
          <div className="rp-row">
            {heading}
            {aside}
          </div>
        ) : (
          heading
        )}
        {note && (
          <p className="rp-note" id={noteId}>
            {note}
          </p>
        )}
        <ChartDescription.Provider value={note ? noteId : undefined}>
          <HeldCard value={undefined}>{children}</HeldCard>
        </ChartDescription.Provider>
      </ActionHelp>
    </section>
  );
  // A card's controls are M wherever the card sits, unless the card sets L.
  return <ControlSizeContext value={size ?? null}>{card}</ControlSizeContext>;
}
