-- CreateTable
CREATE TABLE "LauncherLaunch" (
    "userId" UUID NOT NULL,
    "manifestVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LauncherLaunch_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "LauncherLaunch" ADD CONSTRAINT "LauncherLaunch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
