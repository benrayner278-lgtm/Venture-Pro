const prisma = require('./prisma');

// Adds the email-verification columns if this database was created before them.
// Existing accounts default to verified, so nobody is locked out of a feature they already use.
const ensureAccountColumns = async () => {
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT true');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "verifyTokenHash" TEXT');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "verifyTokenExpiresAt" TIMESTAMP(3)');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "pendingEmail" TEXT');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "pendingEmailTokenHash" TEXT');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "pendingEmailExpiresAt" TIMESTAMP(3)');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referralCode" TEXT');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referredById" TEXT');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referralRewarded" BOOLEAN NOT NULL DEFAULT false');
  await prisma.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "users_referralCode_key" ON "users" ("referralCode")');
};

const verifiedOrError = (user) =>
  user && user.emailVerified === false
    ? 'Confirm your email address before using this. Open the link we sent you, or ask for a new one in Settings.'
    : '';

module.exports = { ensureAccountColumns, verifiedOrError };
