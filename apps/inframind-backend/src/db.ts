import { PrismaClient } from '@prisma/client';

// passwordHash is never returned unless a query opts in with
// `omit: { passwordHash: false }` (only the auth flows do).
const prisma = new PrismaClient({ omit: { user: { passwordHash: true } } });

export default prisma;
