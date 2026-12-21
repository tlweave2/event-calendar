-- CreateTable
CREATE TABLE "flyer_extractions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "eventId" TEXT,
    "source" VARCHAR(20) NOT NULL,
    "model" VARCHAR(100) NOT NULL,
    "fields" JSONB,
    "error" VARCHAR(255),
    "imageBytes" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flyer_extractions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "flyer_extractions_tenantId_createdAt_idx" ON "flyer_extractions"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "flyer_extractions_eventId_idx" ON "flyer_extractions"("eventId");

-- AddForeignKey
ALTER TABLE "flyer_extractions" ADD CONSTRAINT "flyer_extractions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flyer_extractions" ADD CONSTRAINT "flyer_extractions_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

