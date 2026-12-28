-- AlterEnum
ALTER TYPE "BorrowStatus" ADD VALUE 'OWNER_APPROVED' AFTER 'PENDING';

-- AlterTable
ALTER TABLE "Borrowing" ADD COLUMN "requestId" TEXT;

-- CreateTable
CREATE TABLE "AssetRequest" (
    "id" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "closeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AssetRequest_requesterId_idx" ON "AssetRequest"("requesterId");
CREATE INDEX "Borrowing_requestId_idx" ON "Borrowing"("requestId");

ALTER TABLE "AssetRequest" ADD CONSTRAINT "AssetRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Borrowing" ADD CONSTRAINT "Borrowing_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AssetRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
