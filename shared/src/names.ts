/** Guest display names: the shared validity rule and the name minter. */

/** Longest name a peer may wear. Rosters must stay scannable. */
export const MAX_DISPLAY_NAME_LENGTH = 32;

/**
 * True iff `name` may cross the wire: 1–32 chars, trimmed, no control
 * characters. Server and client validate with the same rule so a name
 * is either valid everywhere or rejected at the border.
 */
export function isValidDisplayName(name: string): boolean {
  if (name.length < 1 || name.length > MAX_DISPLAY_NAME_LENGTH) {
    return false;
  }

  if (name !== name.trim()) return false;

  return ![...name].some((ch) => ch < " " || ch === "\u007f");
}

/* Word lists carried over verbatim from the prototype's names.ts
 * (Screego-style adjective-noun, e.g. "quiet-falcon"). */
const NAME_ADJECTIVES = [
  "quiet", "bright", "swift", "calm", "bold", "lucky", "clever", "gentle",
  "brave", "cosy", "eager", "fancy", "happy", "jolly", "keen", "mellow",
  "nimble", "polite", "proud", "rapid", "shy", "silly", "smooth", "sturdy",
  "tidy", "warm", "witty", "zesty", "amber", "cobalt", "dusty", "misty",
  "sunny", "fuzzy", "silent", "brisk",
] as const;

const NAME_NOUNS = [
  "falcon", "otter", "maple", "comet", "harbor", "lantern", "meadow",
  "puffin", "quartz", "raven", "sparrow", "tiger", "urchin", "willow",
  "zephyr", "badger", "cinder", "dune", "ember", "fjord", "glacier",
  "heron", "island", "juniper", "kettle", "lynx", "marmot", "nectar",
  "orbit", "pebble", "ridge", "sable", "thistle", "vertex", "walnut",
  "yarrow",
] as const;

/** Mints an anonymous display name ("quiet-falcon"); rng injectable for tests. */
export function generateDisplayName(
  random: () => number = Math.random,
): string {
  const adjective =
    NAME_ADJECTIVES[Math.floor(random() * NAME_ADJECTIVES.length)];
  const noun = NAME_NOUNS[Math.floor(random() * NAME_NOUNS.length)];

  return `${adjective}-${noun}`;
}
