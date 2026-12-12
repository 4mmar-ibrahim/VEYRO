CREATE TABLE "SupportThread" (
  "customerId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "SupportMessage" (
  "id" SERIAL PRIMARY KEY,
  "customerId" TEXT NOT NULL REFERENCES "SupportThread"("customerId") ON DELETE CASCADE ON UPDATE CASCADE,
  "senderId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "fromSupport" BOOLEAN NOT NULL,
  "text" VARCHAR(2000) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "SupportThread_updatedAt_customerId_idx" ON "SupportThread"("updatedAt", "customerId");
CREATE INDEX "SupportMessage_customerId_id_idx" ON "SupportMessage"("customerId", "id");
CREATE INDEX "SupportMessage_senderId_idx" ON "SupportMessage"("senderId");

ALTER TABLE "SupportThread" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SupportMessage" ENABLE ROW LEVEL SECURITY;
