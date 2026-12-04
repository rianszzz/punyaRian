import { useEffect, useRef } from 'react';

/**
 * Focus follows the swap between a button (`open`) and its confirmation: to "Batal" (`cancel`, the safe
 * choice) while `asking`, then back to the button.
 */
export function useConfirmFocus(asking) {
  const open = useRef(null);
  const cancel = useRef(null);
  const was = useRef(asking);

  useEffect(() => {
    if (asking) {
      cancel.current?.focus();
      cancel.current?.scrollIntoView({ block: 'nearest' }); // clear of the dock (scroll-margin)
    } else if (was.current) {
      open.current?.focus();
    }
    was.current = asking;
  }, [asking]);

  return { open, cancel };
}
