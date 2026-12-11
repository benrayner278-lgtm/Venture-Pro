const prisma = require('./prisma');

// Adds the email-verification columns (and later additions) if this database was created before them.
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
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "purchasedCredits" INTEGER NOT NULL DEFAULT 0');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "badgeRemoved" BOOLEAN NOT NULL DEFAULT false');
  await prisma.$executeRawUnsafe('ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "badgeSubscriptionId" TEXT');
  await prisma.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "users_referralCode_key" ON "users" ("referralCode")');
  // Where a new account came from (the ?ref= and utm_ tags on the link they arrived on).
  for (const column of ['signupRef', 'utmSource', 'utmMedium', 'utmCampaign', 'utmContent']) {
    await prisma.$executeRawUnsafe(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "${column}" TEXT`);
  }
  await prisma.$executeRawUnsafe('ALTER TABLE "sites" ADD COLUMN IF NOT EXISTS "showInGallery" BOOLEAN NOT NULL DEFAULT false');
  await prisma.$executeRawUnsafe('ALTER TABLE "sites" ADD COLUMN IF NOT EXISTS "galleryApproved" BOOLEAN NOT NULL DEFAULT false');
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "login_failures" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "login_failures_pkey" PRIMARY KEY ("id")
  )`);
  await prisma.$executeRawUnsafe('CREATE UNIQUE INDEX IF NOT EXISTS "login_failures_email_ipHash_key" ON "login_failures" ("email", "ipHash")');
  await prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "login_failures_email_windowStart_idx" ON "login_failures" ("email", "windowStart")');
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "enquiries" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "enquiries_pkey" PRIMARY KEY ("id")
  )`);
  await prisma.$executeRawUnsafe('CREATE INDEX IF NOT EXISTS "enquiries_siteId_createdAt_idx" ON "enquiries" ("siteId", "createdAt")');
  await prisma.$executeRawUnsafe('ALTER TABLE "enquiries" ADD COLUMN IF NOT EXISTS "read" BOOLEAN NOT NULL DEFAULT false');
};

const verifiedOrError = (user) =>
  user && user.emailVerified === false
    ? 'Confirm your email address before using this. Open the link we sent you, or ask for a new one in Settings.'
    : '';

module.exports = { ensureAccountColumns, verifiedOrError };
