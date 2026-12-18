-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "confirmedNeeds" TEXT[] DEFAULT ARRAY[]::TEXT[];
