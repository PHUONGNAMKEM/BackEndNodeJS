import multer from 'multer'
import { NextFunction, Request, Response } from 'express';
import { isDemoUser } from 'src/services/demo';
import { ImageKind, saveImage } from 'src/services/storage/imageStorage';

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpg', 'image/jpeg', 'image/webp'];
// The browser compresses images before sending them (WEBP, max 1920px), so 2MB is plenty
const MAX_FILE_SIZE_MB = 2;

// Keep the upload in memory: imageStorage decides the file name (hash of the content)
// and the folder (per user). The client can no longer choose where files are written.
const uploader = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 1024 * 1024 * MAX_FILE_SIZE_MB
    },
    fileFilter: (req, file, cb) => {
        if (isDemoUser((req as Request).user?.id)) {
            // a public account must not become free picture hosting
            cb(new Error('Pictures cannot be uploaded with the demo account.'));
        } else if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only JPEG, PNG and WEBP images are allowed.'));
        }
    },
});

const uploadedFiles = (req: Request): Express.Multer.File[] => {
    if (req.file) return [req.file];
    if (req.files && !Array.isArray(req.files)) return Object.values(req.files).flat();
    return Array.isArray(req.files) ? req.files : [];
};

/**
 * Run a multer handler, store the files, and set file.filename to the stored key
 * (controllers read it as before). Every error becomes a clean JSON 400 response.
 */
const withStorage = (handler: (req: Request, res: Response, cb: (err?: unknown) => void) => void, kind: ImageKind = 'goals') => {
    return (req: Request, res: Response, next: NextFunction) => {
        const fail = (err: unknown) => {
            const message = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
                ? `File is too large (max ${MAX_FILE_SIZE_MB}MB)`
                : (err as Error)?.message || 'Upload failed';

            return res.status(400).json({
                data: null,
                message,
                success: false,
                statusCode: 400,
            });
        };

        handler(req, res, async (err?: unknown) => {
            if (err) return fail(err);
            try {
                for (const file of uploadedFiles(req)) {
                    file.filename = await saveImage(file.buffer, file.mimetype, Number(req.user!.id), kind);
                }
                next();
            } catch (storeError) {
                fail(storeError);
            }
        });
    };
}

const fileUploadMiddleware = (fieldName: string, kind: ImageKind = 'goals') =>
    withStorage(uploader.single(fieldName), kind);

const fileUploadFieldsMiddleware = (fieldNames: string[]) =>
    withStorage(uploader.fields(fieldNames.map(name => ({ name, maxCount: 1 }))));

export { fileUploadFieldsMiddleware, MAX_FILE_SIZE_MB };
export default fileUploadMiddleware;
