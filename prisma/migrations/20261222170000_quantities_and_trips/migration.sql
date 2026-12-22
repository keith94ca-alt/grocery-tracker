-- AlterTable
ALTER TABLE "ListItem" ADD COLUMN "quantity" REAL;
ALTER TABLE "ListItem" ADD COLUMN "unit" TEXT;
ALTER TABLE "ListItem" ADD COLUMN "expectedCents" INTEGER;
ALTER TABLE "ListItem" ADD COLUMN "expectedStore" TEXT;
ALTER TABLE "ListItem" ADD COLUMN "expectedQuantity" REAL;
ALTER TABLE "ListItem" ADD COLUMN "expectedUnit" TEXT;

-- AlterTable
ALTER TABLE "PricePaid" ADD COLUMN "tripCents" INTEGER;
ALTER TABLE "PricePaid" ADD COLUMN "expectedCents" INTEGER;
ALTER TABLE "PricePaid" ADD COLUMN "expectedStore" TEXT;
