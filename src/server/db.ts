/**
 * Prisma client singleton. Next dev-mode hot reload otherwise leaks connections.
 *
 * Nothing outside src/server/repo/ should import this — see the portability contract in
 * prisma/schema.prisma. Keeping every query behind the repo layer is what makes the
 * Supabase migration a schema change rather than a hunt through route handlers.
 */

import { PrismaClient } from "@/generated/prisma";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
