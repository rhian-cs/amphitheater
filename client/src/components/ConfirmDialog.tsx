import { useEffect, useRef, type ReactNode } from "react";

/**
 * In-app confirmation on a native <dialog>: showModal() brings the
 * modal focus trap, Escape (the "cancel" event) and the backdrop for
 * free — platform behavior we would otherwise hand-roll. The parent
 * owns the open state: mount = open, unmount = closed.
 */
export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  cancelLabel,
  isDanger = false,
  onConfirm,
  onCancel,
}: {
  title: ReactNode;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  isDanger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // StrictMode remounts effects in dev; showModal on an already-open
    // dialog throws, so guard on `open`.
    const dialog = ref.current;

    if (dialog && !dialog.open) dialog.showModal();
  });

  return (
    <dialog
      ref={ref}
      // Escape arrives as "cancel": swallow the native close so every
      // dismissal funnels through the parent's state.
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(24rem,90vw)] rounded-lg border border-neutral-800 bg-neutral-900 p-5 backdrop:bg-black/60"
    >
      <h2 className="text-base font-semibold text-neutral-100">{title}</h2>
      <p className="mt-2 text-sm text-neutral-400">{body}</p>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={
            "rounded-md px-3 py-1.5 text-sm font-medium " +
            (isDanger
              ? "bg-red-600 text-white hover:bg-red-500"
              : "bg-primary-soft text-neutral-950 hover:bg-primary")
          }
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
