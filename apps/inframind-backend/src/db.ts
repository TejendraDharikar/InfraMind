import { PrismaClient } from "@prisma/client";

// Secrets are never returned unless a query opts in with `omit: { … : false }`:
// user.passwordHash (only the auth flows do) and server.agentKeyHash (never).
const prisma = new PrismaClient({
  omit: { user: { passwordHash: true }, server: { agentKeyHash: true } },
});

export default prisma;
