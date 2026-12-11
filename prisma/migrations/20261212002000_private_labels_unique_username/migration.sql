-- Labels become private to each user (PLAN 4.2) and usernames unique (PLAN 4.3).
-- Existing labels are given to the user whose goals use them; a label shared by
-- several users is copied once per extra user and their goals are moved to the copy.

-- 1. Label names are no longer unique system-wide
DROP INDEX `TypeofGoal_nameType_key` ON `TypeofGoal`;

-- 2. Owner column, nullable while the data is moved
ALTER TABLE `TypeofGoal` ADD COLUMN `idUser` INTEGER NULL;

-- 3. Owner = the (smallest) user id among the goals that use the label
UPDATE `TypeofGoal` t
JOIN (
    SELECT gt.`idTypeGoal`, MIN(g.`idUser`) AS `owner`
    FROM `GoalType` gt
    JOIN `Goal` g ON g.`idGoal` = gt.`idGoal`
    GROUP BY gt.`idTypeGoal`
) o ON o.`idTypeGoal` = t.`idTypeGoal`
SET t.`idUser` = o.`owner`;

-- 4. A copy of each shared label for every other user who uses it
INSERT INTO `TypeofGoal` (`nameType`, `theme`, `idUser`)
SELECT DISTINCT t.`nameType`, t.`theme`, g.`idUser`
FROM `TypeofGoal` t
JOIN `GoalType` gt ON gt.`idTypeGoal` = t.`idTypeGoal`
JOIN `Goal` g ON g.`idGoal` = gt.`idGoal`
WHERE g.`idUser` <> t.`idUser`;

-- 5. Point those users' goals to their own copy
UPDATE `GoalType` gt
JOIN `Goal` g ON g.`idGoal` = gt.`idGoal`
JOIN `TypeofGoal` old ON old.`idTypeGoal` = gt.`idTypeGoal`
JOIN `TypeofGoal` mine ON mine.`nameType` = old.`nameType` AND mine.`idUser` = g.`idUser`
SET gt.`idTypeGoal` = mine.`idTypeGoal`
WHERE old.`idUser` <> g.`idUser`;

-- 6. Labels used by no goal: give them to the first user so nothing is lost
UPDATE `TypeofGoal` SET `idUser` = (SELECT MIN(`idUser`) FROM `User`) WHERE `idUser` IS NULL;
DELETE FROM `TypeofGoal` WHERE `idUser` IS NULL; -- only when there is no user at all

-- 7. Now every label has an owner
ALTER TABLE `TypeofGoal` MODIFY `idUser` INTEGER NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `TypeofGoal_idUser_nameType_key` ON `TypeofGoal`(`idUser`, `nameType`);

-- CreateIndex
CREATE UNIQUE INDEX `User_username_key` ON `User`(`username`);

-- AddForeignKey
ALTER TABLE `TypeofGoal` ADD CONSTRAINT `TypeofGoal_idUser_fkey` FOREIGN KEY (`idUser`) REFERENCES `User`(`idUser`) ON DELETE CASCADE ON UPDATE CASCADE;
