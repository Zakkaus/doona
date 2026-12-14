import {useState, type ReactNode} from 'react';
import {useNearViewport} from './hooks';
import {Button} from './Button';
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
  onAdd,
  options,
  children
}: {
  id: string;
  label: string;
  added: boolean;
  addLabel: string;
  count: string;
  onAdd: () => void;
  options?: ReactNode;
  children?: ReactNode;
}) {
  const [tileRef, visible] = useNearViewport(undefined, 200);
  const [loaded, setLoaded] = useState(false);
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
            <Button isDisabled={added} label={`${addLabel} ${label}`} onPress={onAdd}>
              {addLabel}
            </Button>
            <span className="rp-label">{count}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
