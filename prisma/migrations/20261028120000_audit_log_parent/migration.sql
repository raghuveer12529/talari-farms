-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN "parentId" TEXT;

-- CreateIndex
CREATE INDEX "AuditLog_parentId_idx" ON "AuditLog"("parentId");
