import { NextFunction, Request, Response } from "express";
import { isDemoUser, noteDemoUse } from "src/services/demo";

/** Remember when visitors use the demo account, so its data is not reset under their hands */
const trackDemo = (req: Request, _res: Response, next: NextFunction) => {
    if (isDemoUser(req.user?.id)) noteDemoUse(req.method !== 'GET');
    next();
};

/** Everybody shares the demo account: nobody may change its name, email, password or picture */
const notForDemo = (req: Request, res: Response, next: NextFunction) => {
    if (!isDemoUser(req.user?.id)) return next();
    return res.status(403).json({
        data: null,
        message: "This is a shared demo account, so it cannot be changed. Sign up to get your own account.",
        success: false,
        statusCode: 403,
    });
};

export { notForDemo, trackDemo };
