/** Guest display names + account emails: shared rules and minters. */

/** Longest name a peer may wear. Rosters must stay scannable. */
export const MAX_DISPLAY_NAME_LENGTH = 32;

/**
 * The app has no mail domain: usernames are the only login handle, and
 * Better Auth's email column is NOT NULL, so it gets a synthetic value.
 * Lowercasing matches the username plugin's normalization, keeping
 * emails 1:1 with handles. Server and client build these identically.
 */
export const SYNTHETIC_EMAIL_DOMAIN = "users.amphi.internal";

/** The synthetic email for a username: `<handle>@users.amphi.internal`. */
export function syntheticEmail(username: string): string {
  return `${username.toLowerCase()}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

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

/* ---- the account wire name (audit L3) --------------------------------- */

/** The name an account wears in rooms, resolved identically on both
 * ends: the display name when it fits the wire rules, else the
 * username, else null (the caller falls back — for the server that's
 * the client-sent guest identity; setup's optional name field carries
 * no length cap and better-auth defaults a missing one to the synthetic
 * email, so an invalid name must never get a join rejected). The
 * server STAMPS token joins with this; the client only uses it to
 * pre-fill the join frame it sends. */
export function accountWireName(
  name: string,
  username: string,
): string | null {
  if (isValidDisplayName(name)) return name;

  if (isValidDisplayName(username)) return username;

  return null;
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
