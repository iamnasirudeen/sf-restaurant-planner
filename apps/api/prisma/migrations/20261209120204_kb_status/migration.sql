-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "permanentlyClosed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "websiteStatus" TEXT;
