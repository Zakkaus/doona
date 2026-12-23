/**
 * Content that replaces other content in place. When `swapKey` changes the
 * new content fades in (240ms). The old content leaves at once, nothing on
 * mount, and nothing under reduced motion.
 *
 *   <Crossfade swapKey={activeTab} gap={SECTION_GAP}>{sections}</Crossfade>
 *
 * A block Crossfade stacks its children with `gap` (SECTION_GAP from
 * the screen's content gap) and is a MOTION_GROUP, so the page stagger still enters
 * its sections one by one.
 */
import {useLayoutEffect, useRef} from 'react';
import type {ComponentProps, ReactNode} from 'react';
import {VStack} from '@astryxdesign/core/Stack';
import {EASE, MOTION} from './tokens';
import {cancelOnReducedMotion, prefersReducedMotion} from './useReducedMotion';
import {MOTION_GROUP} from './pageStagger';

export function Crossfade({
  swapKey,
  inline = false,
  gap,
  children
}: {
  swapKey: string | number;
  /** Sit in a line of text or a row (a status label) instead of a block. */
  inline?: boolean;
  /** Gap between children of a block swap; SECTION_GAP for page sections. */
  gap?: ComponentProps<typeof VStack>['gap'];
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(swapKey);
  useLayoutEffect(() => {
    // Keyed on the value, not on mount, so StrictMode's re-run stays still.
    if (last.current === swapKey) return;
    last.current = swapKey;
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const animation = el.animate([{opacity: 0}, {opacity: 1}], {duration: MOTION.swapDuration, easing: EASE});
    return cancelOnReducedMotion([animation]);
  }, [swapKey]);
  if (inline) {
    return (
      <VStack ref={ref} style={{display: 'inline-flex', minWidth: 0}}>
        {children}
      </VStack>
    );
  }
  return (
    <VStack ref={ref} {...MOTION_GROUP} style={{minWidth: 0}}>
      <VStack {...MOTION_GROUP} gap={gap}>
        {children}
      </VStack>
    </VStack>
  );
}
