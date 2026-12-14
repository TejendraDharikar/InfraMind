import { createHash, randomBytes } from "crypto";

/** Agent keys look like `imk_<43 url-safe characters>` (256 random bits). */
export const AGENT_KEY_PREFIX = "imk_";

/** Shown in the UI so people can tell keys apart; not enough to use one. */
const VISIBLE_LENGTH = AGENT_KEY_PREFIX.length + 8;

/**
 * Keys are random and long, so a fast hash is enough: unlike passwords they
 * can't be guessed from a dictionary. Lookups go by hash.
 */
export const hashAgentKey = (key: string) =>
  createHash("sha256").update(key).digest("hex");

export const generateAgentKey = () => {
  const key = AGENT_KEY_PREFIX + randomBytes(32).toString("base64url");
  return { key, prefix: key.slice(0, VISIBLE_LENGTH), hash: hashAgentKey(key) };
};

/** The key from an `Authorization: Bearer imk_…` header, if there is one. */
export const agentKeyFromHeader = (header: string | undefined) => {
  const match = /^Bearer\s+(imk_[A-Za-z0-9_-]+)$/.exec(header ?? "");
  return match ? match[1] : null;
};
