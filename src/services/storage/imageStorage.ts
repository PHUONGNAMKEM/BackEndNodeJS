import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { prisma } from "config/client";

/**
 * Where goal images live (decision D-018).
 *
 * New images: <UPLOAD_DIR>/goals/<idUser>/<sha256>.<ext>, served at /uploads/<key>.
 * The database stores the key "goals/<idUser>/<sha256>.<ext>".
 * - outside public/ and outside git (UPLOAD_DIR, default "uploads")
 * - the name is the hash of the content: the same image uploaded twice is stored once,
 *   and a key never changes content, so browsers may cache it for a year
 *
 * Old images: public/images/backgroundGoal/<uuid>.<ext>, the database stores only the
 * file name (no "/"). They are still served and cleaned up, never moved.
 *
 * To move to cloud storage later (S3, R2, Cloudinary...), change only this file.
 */

export const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || "uploads");
const LEGACY_DIR = path.resolve("public/images/backgroundGoal");

// Old data stores this name for "no image": it is a shared file, never delete it
const DEFAULT_IMAGE = "background_default.jpg";

const EXTENSIONS: Record<string, string> = {
    "image/webp": "webp",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
};

// Check the first bytes, so a renamed file of another kind is refused
const looksLikeImage = (buffer: Buffer, mimetype: string) => {
    const ascii = (start: number, end: number) => buffer.subarray(start, end).toString("ascii");
    switch (EXTENSIONS[mimetype]) {
        case "png": return buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
        case "jpg": return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
        case "webp": return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
        default: return false;
    }
};

/** Save an uploaded goal image of a user and return its key. */
export const saveGoalImage = async (buffer: Buffer, mimetype: string, idUser: number): Promise<string> => {
    if (!looksLikeImage(buffer, mimetype)) {
        throw new Error("The file is not a valid JPEG, PNG or WEBP image.");
    }
    const hash = crypto.createHash("sha256").update(buffer).digest("hex");
    const key = `goals/${idUser}/${hash}.${EXTENSIONS[mimetype]}`;
    const filePath = path.join(UPLOAD_ROOT, key);

    await fs.mkdir(path.dirname(filePath), { recursive: true });
    try {
        await fs.writeFile(filePath, buffer, { flag: "wx" }); // "wx": keep the existing copy
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    return key;
};

// Disk path of a stored key or legacy file name; null when it points outside the image folders
const filePathOf = (key: string): string | null => {
    if (!key.includes("/")) return path.join(LEGACY_DIR, path.basename(key));
    const filePath = path.resolve(UPLOAD_ROOT, key);
    return filePath.startsWith(UPLOAD_ROOT + path.sep) ? filePath : null;
};

/**
 * Delete stored images that no goal uses any more
 * (after an image is replaced or removed, or a goal is deleted).
 * Errors are logged, never thrown: a leftover file must not fail the request.
 */
export const removeUnusedGoalImages = async (keys: (string | null | undefined)[]) => {
    const candidates = [...new Set(keys)].filter((key): key is string => !!key && key !== DEFAULT_IMAGE);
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
        .filter(key => !used.has(key))
        .map(async key => {
            const filePath = filePathOf(key);
            if (!filePath) return;
            try {
                await fs.unlink(filePath);
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                    console.error(`Cannot delete goal image ${key}:`, error);
                }
            }
        }));
};
