import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";

/**
 * Outside-pointerdown + Escape → close, while open. Owns the root
 * ref the caller scopes "outside" against. (House style: one hook
 * per concern, beside its component.)
 */
function usePopoverDismiss(
  open: boolean,
  onClose: () => void,
): React.RefObject<HTMLDivElement | null> {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) onClose();
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return rootRef;
}

/**
 * A minimal non-modal popover (D4): a quiet toggle button and an
 * absolutely positioned panel below it. React owns the open state so
 * it is testable; the dismiss contract lives in usePopoverDismiss —
 * hand-rolled in ~40 lines because the roster panel needs nothing
 * more. If another use or a modal need appears, promote to a
 * dependency instead.
 */

/** The header's quiet toggle look — shared with the chat button, which
 * is a toggle too but not a popover. */
export const POPOVER_BUTTON_CLASS =
  "flex h-9 items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 text-sm text-neutral-300 transition hover:border-primary hover:text-primary-strong aria-expanded:border-primary aria-expanded:text-primary-strong disabled:pointer-events-none disabled:opacity-40";
export function Popover({
  label,
  buttonContent,
  panelClassName = "w-72",
  children,
  ...buttonRest
}: {
  /** Accessible name for button and panel — the concern's name. */
  label: string;
  /** Icon (+ optional live badge) inside the button. */
  buttonContent: ReactNode;
  panelClassName?: string;
  children: ReactNode;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children">) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const rootRef = usePopoverDismiss(open, close);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className={POPOVER_BUTTON_CLASS}
        {...buttonRest}
      >
        {buttonContent}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={`absolute right-0 top-full z-20 mt-2 rounded-lg border border-neutral-700 bg-neutral-900 p-4 text-left shadow-xl ${panelClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
