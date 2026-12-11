import { Request, Response, NextFunction } from "express";

export const authorizeRole = (roles: string[]) => {
    return (req: Request, res: Response, next: NextFunction) => {
        const userRole = req.user?.role;

        if (!userRole || !roles.includes(userRole)) {
            return res.status(403).json({
                data: null,
                message: "Forbidden: You do not have permission"
            });
        }
        next();
    };
};

/**
 * Let a user reach only their own record (route param paramName), unless they are ADMIN.
 */
export const authorizeSelfOrAdmin = (paramName: string = 'id') => {
    return (req: Request, res: Response, next: NextFunction) => {
        const isAdmin = req.user?.role === "ADMIN";
        const isSelf = Number(req.params[paramName]) === Number(req.user?.id);

        if (!isAdmin && !isSelf) {
            return res.status(403).json({
                data: null,
                message: "Forbidden: You do not have permission"
            });
        }
        next();
    };
};
