import {useId, useState, type ReactNode} from 'react';
import {useNearViewport} from './hooks';
import {Button} from './Button';
import {VisuallyHidden} from './ui';
import {TitlesShown} from './Card';
import './styles/widget-gallery.css';

// A gallery item, after S2's card anatomy: the name as a heading, one preview of the item as the choices under the name
// make it, and the add action with its count as help text. The preview fills the item's width and takes its own
// height; where the item is wide, it sits beside the name and choices instead of above them.
export function WidgetGalleryTile({
  id,
  label,
  added,
  addLabel,
  count,
  addedNote,
  onAdd,
  options,
  children
}: {
  id: string;
  label: string;
  added: boolean;
  addLabel: string;
  count: string;
  // Said once when the item is added, in place of the count: the item's name and the new count.
  addedNote: string;
  onAdd: () => void;
  options?: ReactNode;
  children?: ReactNode;
}) {
  const [tileRef, visible] = useNearViewport(undefined, 200);
  const [loaded, setLoaded] = useState(false);
  const [pressed, setPressed] = useState(false);
  const countId = useId();
  if (visible && !loaded) setLoaded(true);
  return (
    <section ref={tileRef} className="rp-widget-gallery-tile" data-added={added || undefined} data-module={id} aria-label={label}>
      <div className="rp-widget-gallery-item">
        <h3 className="rp-h3">{label}</h3>
        <div className="rp-widget-gallery-frame" inert>
          <TitlesShown value={false}>{loaded && children}</TitlesShown>
        </div>
        <div className="rp-widget-gallery-options">
          {options}
          <div className="rp-cluster">
            <Button
              isDisabled={added}
              label={`${addLabel} ${label}`}
              describedBy={countId}
              onPress={() => {
                setPressed(true);
                onAdd();
              }}
            >
              {addLabel}
            </Button>
            <span id={countId} className="rp-label">
              {count}
            </span>
            <VisuallyHidden>
              <span role="status">{pressed ? addedNote : ''}</span>
            </VisuallyHidden>
          </div>
        </div>
      </div>
    </section>
  );
}
