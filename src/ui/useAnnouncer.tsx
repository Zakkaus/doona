import {useCallback, useState} from 'react';
import {VisuallyHidden} from 'react-aria';

// Text for a screen reader alone: `announce` says it, and `region` is the live region to render where it stays mounted.
// The serial makes a repeated message a new node, so it is read again.
export function useAnnouncer() {
  const [announcement, setAnnouncement] = useState({text: '', serial: 0});
  const announce = useCallback((text: string) => setAnnouncement(previous => ({text, serial: previous.serial + 1})), []);
  const region = (
    <VisuallyHidden>
      <span role="status">
        <span key={announcement.serial}>{announcement.text}</span>
      </span>
    </VisuallyHidden>
  );
  return {announce, region};
}
