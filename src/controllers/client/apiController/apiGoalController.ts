import { Request, Response } from "express";
import {
    handleAddTypeofGoalToGoalType, handleApplyCardColorToAllGoals, handleCreateGoal, handleCreateGoalFromTemplate,
    handleCreateTypeofGoal, handleDeleteAllTypeofGoal, handleDeleteGoal, handleDeleteTypeofGoalOnGoalType,
    handleGetAllGoalAPI, handleGetAllGoalByUserIdAPI, handleGetAllTypeofGoal, handleGetGoalById, handleGetTypeofGoal,
    handleSetGoalBookmark, handleUpdateGoal, handleUpdateGoalAppearance, handleUpdateTypeofGoal, TemplateColumnInput
} from "services/client/api/goalServiceApi";
import { deadlineValidation, updateDeadlineValidation } from "config/deadlineValidation";
import { Prisma } from "@prisma/client";

const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const isTrue = (value: unknown) => value === true || value === 'true';

// "" / "null" / null -> null (remove), valid hex -> hex, anything else -> undefined (keep)
const parseColor = (value: unknown): string | null | undefined => {
    if (value === undefined) return undefined;
    if (value === null || value === '' || value === 'null') return null;
    if (typeof value === 'string' && HEX_COLOR.test(value.trim())) return value.trim();
    return undefined;
}

const uploadedFileName = (req: Request, field: string): string | undefined => {
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    return files?.[field]?.[0]?.filename;
}

const updateGoalAPI = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { title, description, startDate, endDate, isPublic } = req.body;

        if (!title || !description || !endDate) {
            return res.status(400).json({ message: "Title, description and end date are required" });
        }

        const current = await handleGetGoalById(+id);
        if (!current) {
            return res.status(404).json({ message: "Goal not found" });
        }

        const checkDeadline = updateDeadlineValidation(startDate || current.startDate, endDate);
        if (!checkDeadline.valid) {
            return res.status(400).json({ message: checkDeadline.error });
        }

        const goalUpdated = await handleUpdateGoal(+id, {
            title,
            description,
            startDate: startDate ? checkDeadline.startDate!.toDate() : undefined,
            endDate: checkDeadline.endDate!.toDate(),
            isPublic: isTrue(isPublic),
            // Keep the current image unless a new one was uploaded
            background: req.file?.filename,
        });

        res.status(200).json({
            data: goalUpdated,
            message: "Goal updated successfully",
            success: true,
            statusCode: 200
        })
    } catch (error) {
        return res.status(500).json({
            message: "Update Goal Failed",
            error: (error as Error).message
        });
    }
}

const getAllGoalAPI = async (req: Request, res: Response) => {
    const goals = await handleGetAllGoalAPI();
    res.status(200).json({
        data: goals,
        message: "Goal fetched info successfully",
        success: true,
        statusCode: 200
    })
}

// The JWT middleware already verified the token and put the user in req.user
const getAllGoalByUserIdAPI = async (req: Request, res: Response) => {
    try {
        const goals = await handleGetAllGoalByUserIdAPI(Number(req.user!.id));
        res.status(200).json({
            data: goals,
            message: "Goal fetched info successfully",
            success: true,
            statusCode: 200
        })
    } catch (error) {
        return res.status(500).json({ message: "Cannot get goals", error: (error as Error).message });
    }
}

const getGoalByIdAPI = async (req: Request, res: Response) => {
    const { id } = req.params;
    const goal = await handleGetGoalById(+id);

    res.status(200).json({
        data: goal,
        message: "Goal fetched successfully",
        success: true,
        statusCode: 200
    })
}

const deleteGoalAPI = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const goal = await handleDeleteGoal(+id);

        res.status(200).json({
            data: goal,
            message: "Goal deleted successfully",
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Goal Deleted Failed", error
        });
    }
}

const uploadFileBackgroundAPI = async (req: Request, res: Response) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                message: "No file uploaded",
                success: false
            });
        }

        res.status(200).json({
            fileUploaded: req.file.filename,
            message: "File uploaded successfully",
            success: true
        });
    } catch (error) {
        res.status(500).json({
            message: "Upload file failed",
            error: (error as Error).message
        });
    }
}

const createGoalAPI = async (req: Request, res: Response) => {
    try {
        const { title, description, startDate, endDate, isPublic } = req.body;
        const idUser = req.user!.id;

        if (!title || !description || !startDate || !endDate) {
            return res.status(400).json({
                message: "Title, description and date (start - end) are required"
            });
        }

        const checkDeadline = deadlineValidation(startDate, endDate);
        if (!checkDeadline.valid) {
            return res.status(400).json({ message: checkDeadline.error });
        }

        const newGoal = await handleCreateGoal(
            +idUser, title, description, isTrue(isPublic),
            checkDeadline.startDate!, checkDeadline.endDate!,
            req.file?.filename ?? null
        );

        return res.status(201).json({
            data: newGoal,
            message: "Goal created successfully",
            success: true,
            statusCode: 201
        })
    } catch (error) {
        return res.status(500).json({
            message: "Create Goal Failed",
            error: (error as Error).message
        });
    }
}

// Saved goals
const setGoalBookmarkAPI = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const goal = await handleSetGoalBookmark(+id, isTrue(req.body.isBookmarked));
        res.status(200).json({
            data: goal,
            message: goal.isBookmarked ? "Goal saved" : "Goal removed from saved",
            success: true,
            statusCode: 200
        });
    } catch (error) {
        res.status(500).json({ message: "Cannot save this goal", error: (error as Error).message });
    }
}

/**
 * Appearance of one goal (multipart/form-data):
 * - cardColor / boardColor: hex color, or "" to remove
 * - cardImage / boardImage: image files
 * - removeCardImage / removeBoardImage: "true" to remove the image
 */
const updateGoalAppearanceAPI = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const body = req.body ?? {};

        const cardImage = uploadedFileName(req, 'cardImage');
        const boardImage = uploadedFileName(req, 'boardImage');

        const goal = await handleUpdateGoalAppearance(+id, {
            cardColor: parseColor(body.cardColor),
            background: cardImage ?? (isTrue(body.removeCardImage) ? null : undefined),
            boardColor: parseColor(body.boardColor),
            boardBackground: boardImage ?? (isTrue(body.removeBoardImage) ? null : undefined),
        });

        res.status(200).json({
            data: goal,
            message: "Appearance updated",
            success: true,
            statusCode: 200
        });
    } catch (error) {
        res.status(500).json({ message: "Cannot update appearance", error: (error as Error).message });
    }
}

const applyCardColorToAllAPI = async (req: Request, res: Response) => {
    try {
        const cardColor = parseColor(req.body?.cardColor);
        if (cardColor === undefined) {
            return res.status(400).json({ message: "A valid hex color is required (or empty to reset)" });
        }

        const result = await handleApplyCardColorToAllGoals(Number(req.user!.id), cardColor);
        res.status(200).json({
            data: { updated: result.count },
            message: "Color applied to all goals",
            success: true,
            statusCode: 200
        });
    } catch (error) {
        res.status(500).json({ message: "Cannot apply color", error: (error as Error).message });
    }
}

// Create a goal + columns + tasks from a template
const createGoalFromTemplateAPI = async (req: Request, res: Response) => {
    try {
        const { title, description, startDate, endDate, cardColor, label, columns } = req.body ?? {};

        if (!title || typeof title !== 'string' || title.length > 200) {
            return res.status(400).json({ message: "Title is required (max 200 characters)" });
        }

        const checkDeadline = deadlineValidation(startDate, endDate);
        if (!checkDeadline.valid) {
            return res.status(400).json({ message: checkDeadline.error });
        }

        if (!Array.isArray(columns) || columns.length === 0 || columns.length > 10) {
            return res.status(400).json({ message: "A template needs between 1 and 10 lists" });
        }

        const cleanColumns: TemplateColumnInput[] = columns.map((column: any) => ({
            title: String(column?.title ?? '').slice(0, 200) || 'List',
            tasks: (Array.isArray(column?.tasks) ? column.tasks : [])
                .slice(0, 30)
                .filter((task: any) => task && String(task.title ?? '').trim())
                .map((task: any) => ({
                    title: String(task.title).slice(0, 200),
                    dueInDays: Number.isFinite(Number(task.dueInDays)) ? Number(task.dueInDays) : 0
                }))
        }));

        const cleanLabel = label && typeof label.name === 'string' && label.name.trim()
            ? { name: label.name.trim().slice(0, 100), color: parseColor(label.color) || '#1677ff' }
            : null;

        const goal = await handleCreateGoalFromTemplate(Number(req.user!.id), {
            title,
            description: typeof description === 'string' && description.trim() ? description : title,
            startDate: checkDeadline.startDate!,
            endDate: checkDeadline.endDate!,
            cardColor: parseColor(cardColor) ?? null,
            label: cleanLabel,
            columns: cleanColumns,
        });

        res.status(201).json({
            data: goal,
            message: "Goal created from template",
            success: true,
            statusCode: 201
        });
    } catch (error) {
        res.status(500).json({ message: "Cannot create goal from template", error: (error as Error).message });
    }
}

// Type of Goal
const getAllTypeofGoalAPI = async (req: Request, res: Response) => {
    try {
        const types = await handleGetAllTypeofGoal(Number(req.user!.id));
        res.status(200).json({
            data: types,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot get Type of this Goal", error
        });
    }
}

const getTypeofGoalByIdAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const types = await handleGetTypeofGoal(+idGoal);
        res.status(200).json({
            data: types,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot get Type of this Goal", error
        });
    }
}

const addTypeofGoalToGoalTypeAPI = async (req: Request, res: Response) => {
    try {
        const { idTypeGoal, idGoal } = req.body;
        const types = await handleAddTypeofGoalToGoalType(+idTypeGoal, +idGoal);
        res.status(201).json({
            data: types,
            success: true,
            statusCode: 201
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot create a new Type of Goal", error
        });
    }
}

// Label name: required, at most 100 characters
const readLabelName = (value: unknown) => {
    const name = String(value ?? '').trim();
    return name && name.length <= 100 ? name : null;
}

const LABEL_NAME_TAKEN = "You already have a label with this name, please choose another name";

const createNewTypeofGoalAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const nameType = readLabelName(req.body?.nameType);
        if (!nameType) {
            return res.status(400).json({ data: null, message: "Label name is required (max 100 characters)" });
        }
        const theme = parseColor(req.body?.theme) ?? '#0958d9';
        const types = await handleCreateTypeofGoal(Number(req.user!.id), nameType, theme, +idGoal);
        res.status(201).json({
            data: types,
            success: true,
            statusCode: 201
        })
    } catch (error: any) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return res.status(400).json({
                data: null,
                message: LABEL_NAME_TAKEN,
                success: false,
                statusCode: 400
            });
        }
        return res.status(500).json({
            message: "Cannot create a new Type of Goal",
            error: error.message,
            success: false,
            statusCode: 500
        });
    }
}

const updateTypeofGoalAPI = async (req: Request, res: Response) => {
    try {
        const { idTypeGoal } = req.params;
        const nameType = readLabelName(req.body?.nameType);
        if (!nameType) {
            return res.status(400).json({ data: null, message: "Label name is required (max 100 characters)" });
        }
        const theme = parseColor(req.body?.theme) ?? '#0958d9';
        const types = await handleUpdateTypeofGoal(+idTypeGoal, nameType, theme);
        res.status(200).json({
            data: types,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return res.status(400).json({ data: null, message: LABEL_NAME_TAKEN });
        }
        res.status(500).json({
            message: "Cannot update this Type of Goal", error
        });
    }
}

const deleteAllTypeofGoalAPI = async (req: Request, res: Response) => {
    try {
        const { idTypeGoal } = req.params;
        const types = await handleDeleteAllTypeofGoal(+idTypeGoal);
        res.status(200).json({
            data: types,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot delete this Type of Goal", error
        });
    }
}

const deleteTypeofGoalOnGoalTypeAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal, idTypeGoal } = req.body;
        const types = await handleDeleteTypeofGoalOnGoalType(+idTypeGoal, +idGoal);
        res.status(200).json({
            data: types,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot delete this Type of Goal", error
        });
    }
}

export {
    updateGoalAPI, getAllGoalAPI, getGoalByIdAPI, deleteGoalAPI, createGoalAPI,
    getTypeofGoalByIdAPI, getAllGoalByUserIdAPI, uploadFileBackgroundAPI, getAllTypeofGoalAPI,
    createNewTypeofGoalAPI, updateTypeofGoalAPI, deleteTypeofGoalOnGoalTypeAPI, deleteAllTypeofGoalAPI,
    addTypeofGoalToGoalTypeAPI, setGoalBookmarkAPI, updateGoalAppearanceAPI, applyCardColorToAllAPI,
    createGoalFromTemplateAPI
}
