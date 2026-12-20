-- CreateTable
CREATE TABLE "ModpackState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "minecraftVersion" TEXT NOT NULL DEFAULT '1.21.1',
    "fabricLoaderVersion" TEXT NOT NULL DEFAULT '0.19.5',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModpackState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModpackFile" (
    "id" UUID NOT NULL,
    "path" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModpackFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ModpackFile_path_key" ON "ModpackFile"("path");
