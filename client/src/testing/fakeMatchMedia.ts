/**
 * jsdom has no `matchMedia`. This stands one in: `window.matchMedia`
 * returns a list per query whose `matches` the test flips with
 * `setMatches`, which fires the list's "change" listeners the way a
 * real resize would. Entries live for the module's life, so a list the
 * code cached (useMediaQuery does) keeps pointing at its entry across
 * installs. `listenerCount` lets a test prove an unsubscribe.
 */
export type MatchMediaControl = {
  setMatches: (query: string, matches: boolean) => void;
  listenerCount: (query: string) => number;
};

type Listener = () => void;

const entries = new Map<string, { matches: boolean; listeners: Set<Listener> }>();

function entry(query: string): { matches: boolean; listeners: Set<Listener> } {
  let current = entries.get(query);

  if (!current) {
    current = { matches: false, listeners: new Set() };
    entries.set(query, current);
  }

  return current;
}

export function installFakeMatchMedia(
  initial: Record<string, boolean> = {},
): MatchMediaControl {
  for (const [query, matches] of Object.entries(initial)) {
    entry(query).matches = matches;
  }

  window.matchMedia = (query: string): MediaQueryList => {
    const current = entry(query);

    return {
      get matches() {
        return current.matches;
      },
      media: query,
      addEventListener: (_type: "change", listener: Listener) => {
        current.listeners.add(listener);
      },
      removeEventListener: (_type: "change", listener: Listener) => {
        current.listeners.delete(listener);
      },
    } as unknown as MediaQueryList;
  };

  return {
    setMatches: (query, matches) => {
      const current = entry(query);

      current.matches = matches;

      for (const listener of current.listeners) listener();
    },
    listenerCount: (query) => entry(query).listeners.size,
  };
}
