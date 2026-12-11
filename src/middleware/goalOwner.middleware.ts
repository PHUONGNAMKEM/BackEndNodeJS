import { Request, Response, NextFunction } from "express";
import { prisma } from "config/client";

type IdSource = 'params' | 'body';

const readId = (req: Request, field: string, from: IdSource) =>
    Number(from === 'body' ? req.body?.[field] : req.params[field]);

/**
 * Only let the owner of a goal read or change it (and its columns / tasks).
 * field is where the goal id is (":id", ":idGoal", or a body field when from = 'body').
 */
const checkGoalOwner = (field: string = 'idGoal', from: IdSource = 'params') => {
    return async (req: Request, res: Response, next: NextFunction) => {
        const idGoal = readId(req, field, from);
        if (!Number.isInteger(idGoal) || idGoal <= 0) {
            return res.status(400).json({ data: null, message: "Invalid goal id" });
        }

        const goal = await prisma.goal.findUnique({
            where: { idGoal },
            select: { idUser: true }
        });

        if (!goal) {
            return res.status(404).json({ data: null, message: "Goal not found" });
        }

        if (goal.idUser !== Number(req.user?.id)) {
            return res.status(403).json({ data: null, message: "Forbidden: this goal belongs to another user" });
        }

        next();
    };
};

/**
 * Only let the owner of a label rename, recolor, attach or delete it (labels are private).
 */
const checkLabelOwner = (field: string = 'idTypeGoal', from: IdSource = 'params') => {
    return async (req: Request, res: Response, next: NextFunction) => {
        const idTypeGoal = readId(req, field, from);
        if (!Number.isInteger(idTypeGoal) || idTypeGoal <= 0) {
            return res.status(400).json({ data: null, message: "Invalid label id" });
        }

        const label = await prisma.typeofGoal.findUnique({
            where: { idTypeGoal },
            select: { idUser: true }
        });

        if (!label) {
            return res.status(404).json({ data: null, message: "Label not found" });
        }

        if (label.idUser !== Number(req.user?.id)) {
            return res.status(403).json({ data: null, message: "Forbidden: this label belongs to another user" });
        }

        next();
    };
};

export { checkGoalOwner, checkLabelOwner };
