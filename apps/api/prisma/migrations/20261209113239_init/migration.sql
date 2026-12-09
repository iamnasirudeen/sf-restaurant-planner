-- CreateEnum
CREATE TYPE "Tier" AS ENUM ('DEEP', 'BASIC');

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('OSM', 'WEBSITE', 'WEB_SEARCH', 'MANUAL');

-- CreateEnum
CREATE TYPE "SpanKind" AS ENUM ('STEP', 'LLM', 'TOOL');

-- CreateEnum
CREATE TYPE "RunStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "Restaurant" (
    "id" TEXT NOT NULL,
    "osmId" TEXT,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "neighborhood" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "website" TEXT NOT NULL,
    "cuisines" TEXT[],
    "priceLevel" INTEGER,
    "entreeMinUsd" INTEGER,
    "entreeMaxUsd" INTEGER,
    "hours" JSONB,
    "dietary" TEXT[],
    "styleTags" TEXT[],
    "reservations" TEXT,
    "tier" "Tier" NOT NULL DEFAULT 'BASIC',
    "searchDoc" tsvector,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Restaurant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fact" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "quote" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "sourceType" "SourceType" NOT NULL,
    "method" TEXT NOT NULL,
    "retrievedAt" TIMESTAMP(3) NOT NULL,
    "ttlDays" INTEGER NOT NULL,

    CONSTRAINT "Fact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Snapshot" (
    "url" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "httpStatus" INTEGER NOT NULL,
    "robotsAllowed" BOOLEAN NOT NULL,

    CONSTRAINT "Snapshot_pkey" PRIMARY KEY ("url")
);

-- CreateTable
CREATE TABLE "Run" (
    "id" TEXT NOT NULL,
    "request" JSONB NOT NULL,
    "result" JSONB,
    "status" "RunStatus" NOT NULL DEFAULT 'RUNNING',
    "costUsd" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Span" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "parentId" TEXT,
    "kind" "SpanKind" NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "modelRequested" TEXT,
    "modelServed" TEXT,
    "tokensIn" INTEGER,
    "tokensOut" INTEGER,
    "costUsd" DOUBLE PRECISION,
    "latencyMs" INTEGER,
    "fallbackReason" TEXT,
    "input" JSONB,
    "output" JSONB,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Span_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_osmId_key" ON "Restaurant"("osmId");

-- CreateIndex
CREATE INDEX "Restaurant_neighborhood_idx" ON "Restaurant"("neighborhood");

-- CreateIndex
CREATE INDEX "Fact_restaurantId_field_idx" ON "Fact"("restaurantId", "field");

-- CreateIndex
CREATE INDEX "Span_runId_idx" ON "Span"("runId");

-- AddForeignKey
ALTER TABLE "Fact" ADD CONSTRAINT "Fact_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Span" ADD CONSTRAINT "Span_runId_fkey" FOREIGN KEY ("runId") REFERENCES "Run"("id") ON DELETE CASCADE ON UPDATE CASCADE;
