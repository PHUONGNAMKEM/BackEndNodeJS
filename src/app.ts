import 'dotenv/config' // must stay first: other modules read process.env when they are loaded
import express, { NextFunction, Request, Response } from "express";
import cors from 'cors';
import apiRoutes from "routes/api";
import { prisma } from "config/client";
import { startDemo } from 'src/services/demo';
import { UPLOAD_ROOT } from 'src/services/storage/imageStorage';

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST; // production: 127.0.0.1 (only nginx reaches the app); dev: all interfaces
const isProduction = process.env.NODE_ENV === 'production';

// Stop at startup rather than fail on the first login
if (isProduction) {
    const missing = ['DATABASE_URL', 'JWT_SECRET', 'JWT_EXPIRES_IN', 'CORS_ORIGINS'].filter(name => !process.env[name]);
    if (missing.length > 0) {
        console.error(`Missing environment variables: ${missing.join(', ')}`);
        process.exit(1);
    }
}

const app = express();

// behind nginx: read the client IP and https from the X-Forwarded-* headers
app.set('trust proxy', 1);
app.disable('x-powered-by');

// config cors: CORS_ORIGINS = allowed frontends, separated by commas. Not set (dev only) = any origin
const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins.length > 0 ? allowedOrigins : true }));

// health check for the deploy script (no login, no database)
app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
});

// config req.body
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// config static files: images/css/js
app.use(express.static('public'));

// uploaded images (D-018): the file name is the hash of its content, so it never changes
app.use('/uploads', express.static(UPLOAD_ROOT, { maxAge: '365d', immutable: true }));

// config routes
apiRoutes(app);

// every other error (e.g. invalid JSON body): clean JSON, no stack trace
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const statusCode = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (statusCode === 500) console.error(err);
    res.status(statusCode).json({
        data: null,
        message: statusCode === 500 && isProduction ? 'Internal server error' : err.message,
        success: false,
        statusCode,
    });
});

const onListening = () => console.log(`My app is running on port: ${PORT}`);
const server = HOST ? app.listen(PORT, HOST, onListening) : app.listen(PORT, onListening);

startDemo();

// systemd restart: finish the running requests, then close the database connections
const shutdown = () => {
    server.close(async () => {
        await prisma.$disconnect();
        process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
