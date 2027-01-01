import { PrismaClient } from "@prisma/client";

// Left out unless a query opts in with `omit: { … : false }`. Secrets:
// user.passwordHash (only the auth flows do) and server.agentKeyHash (never).
// server.alertLimits has its own endpoint and is needed only to check readings.
const prisma = new PrismaClient({
  omit: {
    user: { passwordHash: true },
    server: { agentKeyHash: true, alertLimits: true },
  },
});

export default prisma;
