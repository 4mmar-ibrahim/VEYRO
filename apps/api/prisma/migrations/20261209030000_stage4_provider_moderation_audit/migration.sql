-- Stage 4: Optimistic concurrency version counters and idempotent moderation submissions
ALTER TABLE "ProviderProfile" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ProviderApplication" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ProviderService" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX "ServiceModeration_ownerUserId_clientRequestId_key"
  ON "ServiceModeration"("ownerUserId", "clientRequestId");

CREATE INDEX "ProviderService_status_approvedRevisionId_idx"
  ON "ProviderService"("status", "approvedRevisionId");

CREATE INDEX "AuditEvent_actorUserId_createdAt_idx"
  ON "AuditEvent"("actorUserId", "createdAt");
