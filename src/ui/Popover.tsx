import {Popover as RPopover, type PopoverProps} from 'react-aria-components';
import {usePopoverBoundary} from './hooks';
import {cx} from './cx';

// Every popover of the library: the surface, below its trigger at the start by default, inside the band between the top
// bar and the bottom navigation, and on its layer. React Aria writes z-index 100000 into the style it returns, over
// every token; the caller's style is applied after it, so the layer set here wins.
export function Popover({className, style, ...props}: PopoverProps & {className?: string}) {
  const boundary = usePopoverBoundary();
  return (
    <RPopover
      {...props}
      placement={props.placement ?? 'bottom start'}
      boundaryElement={props.boundaryElement ?? boundary}
      className={cx('rp-popover', className)}
      style={render => ({...(typeof style === 'function' ? style(render) : style), zIndex: 'var(--rp-z-popover)'})}
    />
  );
}
