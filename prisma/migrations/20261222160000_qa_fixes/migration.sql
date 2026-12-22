-- AlterTable
ALTER TABLE "PricePaid" ADD COLUMN "clientKey" TEXT;

-- AlterTable
ALTER TABLE "FlyerItem" ADD COLUMN "multiBuy" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "FlyerItem" ADD COLUMN "readAt" DATETIME;

-- CreateIndex
CREATE UNIQUE INDEX "PricePaid_clientKey_key" ON "PricePaid"("clientKey");

-- Never-bought meat, seafood, produce and deli items were created as "each",
-- which hid the /lb and /kg shelf price check. Data only, nothing is removed.
UPDATE "Product" SET "kind" = 'mass'
WHERE "kind" = 'count'
  AND "category" IN ('Meat', 'Seafood', 'Produce', 'Deli')
  AND NOT EXISTS (SELECT 1 FROM "PricePaid" WHERE "PricePaid"."productId" = "Product"."id");
