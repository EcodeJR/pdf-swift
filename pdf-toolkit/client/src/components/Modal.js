import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// Native dialogs provide keyboard containment, background inertness and focus restoration.
export default function Modal({
  children,
  label,
  onClose,
  busy = false,
  className = '',
  onKeyDown
}) {
  const ref = useRef(null);
  const callback = useRef(onClose);
  callback.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    const containFocus = event => {
      if (event.key !== 'Tab' || event.ctrlKey || event.metaKey) return;
      const dialogs = document.querySelectorAll('dialog[open]');
      if (dialogs[dialogs.length - 1] !== dialog) return;
      const controls = [...dialog.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')]
        .filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (!first) { event.preventDefault(); dialog.focus(); return; }
      const active = document.activeElement;
      if (!dialog.contains(active) || (event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', containFocus, true);
    return () => {
      document.removeEventListener('keydown', containFocus, true);
      dialog.close();
      document.body.style.overflow = overflow;
      if (previous?.isConnected && !previous.matches(':disabled')) previous.focus({preventScroll:true});
      else document.getElementById('main-content')?.focus({preventScroll:true});
    };
  }, []);
  return createPortal(<dialog ref={ref} aria-label={label} aria-modal="true" className={`app-modal ${className}`} onKeyDown={onKeyDown} onCancel={event => {
    event.preventDefault();
    if (!busy) callback.current?.();
  }}>
    {children}
  </dialog>, document.body);
}
