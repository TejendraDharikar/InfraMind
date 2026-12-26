import type { Server } from "@prisma/client";
import prisma from "../db";
import { hashAgentKey } from "./agent-keys";

/** The server behind an agent key, with what is needed to check its readings. */
export type AgentServer = Omit<Server, "agentKeyHash">;

/**
 * How long a looked-up key is trusted. Changes made through this process
 * call `forgetAgentServers`, so this only bounds changes made elsewhere
 * (a second instance, or SQL run by hand).
 */
const TRUST_MS = 5 * 60 * 1000;

const known = new Map<string, { server: AgentServer; until: number }>();
/** Goes up on every forget, so a lookup that was already running isn't kept. */
let generation = 0;

/**
 * The server an agent key belongs to, or null. Agents report every few
 * seconds, so the answer is kept in memory instead of asking the database
 * for every reading. Unknown keys are never kept.
 */
export const findAgentServer = async (
  key: string,
  now = Date.now(),
): Promise<AgentServer | null> => {
  const agentKeyHash = hashAgentKey(key);
  const hit = known.get(agentKeyHash);
  if (hit && now < hit.until) return hit.server;
  known.delete(agentKeyHash);

  const startedAt = generation;
  const server = await prisma.server.findUnique({
    where: { agentKeyHash },
    omit: { alertLimits: false },
  });
  if (server && generation === startedAt) {
    known.set(agentKeyHash, { server, until: now + TRUST_MS });
  }
  return server;
};

/**
 * Call after changing or deleting a server or its key: the next reading of
 * every agent looks its server up again, and a revoked key stops at once.
 */
export const forgetAgentServers = () => {
  generation += 1;
  known.clear();
};
