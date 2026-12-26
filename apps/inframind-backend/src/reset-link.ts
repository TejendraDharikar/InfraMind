import { env } from "./config/env";
import prisma from "./db";
import { createResetLink } from "./services/password-reset";

/**
 * Makes a password reset link for any account, for whoever runs the site. Needed
 * for people an admin can't help: owners, and members of several organisations.
 *   yarn reset-link someone@example.com https://your-site.example
 */
const main = async () => {
  const [email, site = env.frontendOrigin] = process.argv.slice(2);
  if (!email) {
    throw new Error("Usage: yarn reset-link <email> [address of the website]");
  }
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
  if (!user) throw new Error(`No account uses ${email}`);
  const link = await createResetLink(user.id, null, new URL(site).origin);
  console.log(`Password reset link for ${user.email}:\n\n  ${link.url}\n`);
  console.log(
    `It works once, until ${link.expiresAt.toLocaleString()}. Send it only to them.`,
  );
};

main()
  .catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
