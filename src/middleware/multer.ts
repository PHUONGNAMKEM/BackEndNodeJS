import multer from 'multer'
import path from 'path'
import { v4 } from 'uuid';
import fs from 'fs';

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpg', 'image/jpeg', 'image/webp'];
const MAX_FILE_SIZE_MB = 5;

const buildUploader = (dir: string) => multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => {
            // Folder can be overridden with the "folder-upload" header, otherwise use the default dir
            const folderFromHeader = req.headers['folder-upload'] as string;
            const finalDir = folderFromHeader || dir;
            const fullPath = path.join('public/images/', finalDir);

            if (!fs.existsSync(fullPath)) {
                fs.mkdirSync(fullPath, { recursive: true });
            }

            cb(null, fullPath);
        },
        filename: (req, file, cb) => {
            const extension = path.extname(file.originalname); // .png, .jpg, ...
            cb(null, v4() + extension);
        }
    }),
    limits: {
        fileSize: 1024 * 1024 * MAX_FILE_SIZE_MB
    },
    fileFilter: (req: Express.Request, file: Express.Multer.File, cb: Function) => {
        if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only JPEG, PNG and WEBP images are allowed.'), false);
        }
    },
});

// Wrap a multer handler so every upload error becomes a clean JSON 400 response
const withErrorHandling = (handler: (req: any, res: any, cb: (err: any) => void) => void) => {
    return (req: any, res: any, next: any) => {
        handler(req, res, (err: any) => {
            if (!err) return next();

            const message = err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
                ? `File is too large (max ${MAX_FILE_SIZE_MB}MB)`
                : (err as Error).message || 'Upload failed';

            return res.status(400).json({
                data: null,
                message,
                success: false,
                statusCode: 400,
            });
        });
    };
}

const fileUploadMiddleware = (fieldName: string, dir: string = 'backgroundGoal') =>
    withErrorHandling(buildUploader(dir).single(fieldName));

const fileUploadFieldsMiddleware = (fieldNames: string[], dir: string = 'backgroundGoal') =>
    withErrorHandling(buildUploader(dir).fields(fieldNames.map(name => ({ name, maxCount: 1 }))));

export { fileUploadFieldsMiddleware };
export default fileUploadMiddleware;
