-- AlterTable
ALTER TABLE `goal` ADD COLUMN `boardBackground` VARCHAR(512) NULL,
    ADD COLUMN `boardColor` VARCHAR(50) NULL,
    ADD COLUMN `cardColor` VARCHAR(50) NULL,
    ADD COLUMN `isBookmarked` BOOLEAN NOT NULL DEFAULT false;
