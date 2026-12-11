import fs from "fs/promises";
import path from "path";
import { prisma } from "config/client";

// Folder that multer saves goal images into (see middleware/multer.ts)
const GOAL_IMAGE_DIR = path.join(process.cwd(), "public/images/backgroundGoal");

// Old data stores this name for "no image": it is a shared file, never delete it
const DEFAULT_IMAGE = "background_default.jpg";

/**
 * Delete image files of goals that are no longer used by any goal
 * (after an image is replaced or removed, or a goal is deleted).
 * Errors are logged, never thrown: a leftover file must not fail the request.
 */
export const removeUnusedGoalImages = async (fileNames: (string | null | undefined)[]) => {
    const candidates = [...new Set(fileNames)]
        .filter((name): name is string => !!name && name !== DEFAULT_IMAGE)
        .map(name => path.basename(name)); // never leave the image folder

    if (candidates.length === 0) return;

    const stillUsed = await prisma.goal.findMany({
        where: {
            OR: [
                { background: { in: candidates } },
                { boardBackground: { in: candidates } },
            ]
        },
        select: { background: true, boardBackground: true }
    });
    const used = new Set(stillUsed.flatMap(goal => [goal.background, goal.boardBackground]));

    await Promise.all(candidates
        .filter(name => !used.has(name))
        .map(async name => {
            try {
                await fs.unlink(path.join(GOAL_IMAGE_DIR, name));
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                    console.error(`Cannot delete goal image ${name}:`, error);
                }
            }
        }));
};
