-- AlterTable
ALTER TABLE "ProjectProposal" ADD COLUMN     "revisedAt" TIMESTAMP(3),
ADD COLUMN     "revisedById" TEXT,
ADD COLUMN     "revisionReason" TEXT;

-- AddForeignKey
ALTER TABLE "ProjectProposal" ADD CONSTRAINT "ProjectProposal_revisedById_fkey" FOREIGN KEY ("revisedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
