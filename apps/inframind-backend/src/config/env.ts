import "dotenv/config";

const isProduction = process.env.NODE_ENV === "production";

const requireSecret = (name: string): string => {
  const value = process.env[name];
  if (!value || value.length < 32) {
    throw new Error(
      `${name} must be set to a random string of at least 32 characters ` +
        `(e.g. \`openssl rand -hex 32\`). See apps/inframind-backend/.env.example.`,
    );
  }
  return value;
};

export const env = {
  isProduction,
  isTest: process.env.NODE_ENV === "test",
  port: Number(process.env.PORT) || 5000,
  frontendOrigin: process.env.FRONTEND_ORIGIN || "http://localhost:3000",
  jwtSecret: requireSecret("JWT_SECRET"),
  sessionTtlSeconds:
    Number(process.env.SESSION_TTL_SECONDS) || 7 * 24 * 60 * 60,
  /** A server whose agent is silent this long is marked OFFLINE. */
  agentOfflineAfterSeconds:
    Number(process.env.AGENT_OFFLINE_AFTER_SECONDS) || 120,
};
