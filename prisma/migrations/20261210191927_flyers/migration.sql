-- CreateTable
CREATE TABLE "FlyerWeek" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "weekStart" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "FlyerQuery" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "weekId" INTEGER NOT NULL,
    "query" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FlyerQuery_weekId_fkey" FOREIGN KEY ("weekId") REFERENCES "FlyerWeek" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FlyerItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "weekId" INTEGER NOT NULL,
    "flippId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "flyerKey" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "priceText" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "quantity" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "centsPerCanonical" REAL NOT NULL,
    "sizeKnown" BOOLEAN NOT NULL,
    "saleStory" TEXT,
    "validFrom" TEXT,
    "validTo" TEXT,
    "imageUrl" TEXT,
    "pageUrl" TEXT,
    CONSTRAINT "FlyerItem_weekId_fkey" FOREIGN KEY ("weekId") REFERENCES "FlyerWeek" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MatchRule" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productId" INTEGER NOT NULL,
    "flyerKey" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MatchRule_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FlyerSize" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "flyerKey" TEXT NOT NULL,
    "storeName" TEXT NOT NULL,
    "quantity" REAL NOT NULL,
    "unit" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "FlyerWeek_weekStart_postalCode_key" ON "FlyerWeek"("weekStart", "postalCode");

-- CreateIndex
CREATE UNIQUE INDEX "FlyerQuery_weekId_query_key" ON "FlyerQuery"("weekId", "query");

-- CreateIndex
CREATE INDEX "FlyerItem_weekId_storeName_idx" ON "FlyerItem"("weekId", "storeName");

-- CreateIndex
CREATE UNIQUE INDEX "FlyerItem_weekId_flippId_key" ON "FlyerItem"("weekId", "flippId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchRule_productId_flyerKey_key" ON "MatchRule"("productId", "flyerKey");

-- CreateIndex
CREATE UNIQUE INDEX "FlyerSize_flyerKey_storeName_key" ON "FlyerSize"("flyerKey", "storeName");
