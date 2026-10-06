import { useEffect } from "react";
import { DISPLAY_NAME_CHANGED_EVENT } from "../../displayName";

/**
 * The navbar pencil owns renaming (D1); a live room must hear it or
 * the roster goes stale until the next join. Bridges the identity
 * module's window announcement onto the room socket's rename — the
 * server echoes back and `yourName` updates like it always did.
 */
export function useRoomRenameSync(
  rename: (displayName: string) => void,
): void {
  useEffect(() => {
    const onRenamed = (event: Event): void => {
      rename((event as CustomEvent<string>).detail);
    };

    window.addEventListener(DISPLAY_NAME_CHANGED_EVENT, onRenamed);

    return () =>
      window.removeEventListener(DISPLAY_NAME_CHANGED_EVENT, onRenamed);
  }, [rename]);
}
