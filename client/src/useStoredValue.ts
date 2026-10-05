import { useCallback, useMemo, useState } from "react";
import { createStore, type StorageDeclaration } from "./storage";

/**
 * React binding for the versioned storage layer: the value lives in
 * state and writes through to the store. The declaration must be a
 * module-level constant (stable identity), which every domain's is.
 */
export function useStoredValue<T>(
  declaration: StorageDeclaration<T>,
): [T, (next: T) => void] {
  const store = useMemo(() => createStore(declaration), [declaration]);
  const [value, setValue] = useState(() => store.read());

  const update = useCallback(
    (next: T) => {
      store.write(next);
      setValue(next);
    },
    [store],
  );

  return [value, update];
}
