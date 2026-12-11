CREATE TABLE "CampaignReport" (
    "unitId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "points" JSONB NOT NULL,
    "target" INTEGER,
    "personnel" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CampaignReport_pkey" PRIMARY KEY ("unitId", "day"),
    CONSTRAINT "CampaignReport_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "Unit"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "CampaignReport_day_idx" ON "CampaignReport" ("day");
