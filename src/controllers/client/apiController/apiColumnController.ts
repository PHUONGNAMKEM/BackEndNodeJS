import { Request, Response } from "express";
import { handleCreateColumn, handleDeleteColumn, handleGetAllColumn, handleReorderColumns, handleUpdateColumn } from "services/client/api/columnServiceApi";

const getAllColumnAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const columns = await handleGetAllColumn(+idGoal);
        res.status(200).json({
            data: columns,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot get all Column", error
        });
    }
}

const createColumnForGoalId = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const { title } = req.body;
        if (!title || !String(title).trim()) {
            return res.status(400).json({ message: "Title is required" });
        }
        const column = await handleCreateColumn(String(title).trim(), +idGoal);
        res.status(201).json({
            data: column,
            success: true,
            statusCode: 201
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot create a Column", error
        });
    }
}

const deleteColumnAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal, idColumn } = req.params;
        const columnDeleted = await handleDeleteColumn(+idGoal, +idColumn);
        res.status(200).json({
            data: columnDeleted,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot delete this Column", error
        });
    }
}

const updateColumnAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal, idColumn } = req.params;
        const { title } = req.body;
        if (!title || !String(title).trim()) {
            return res.status(400).json({ message: "Title is required" });
        }
        const columnUpdated = await handleUpdateColumn(+idGoal, +idColumn, String(title).trim());
        res.status(200).json({
            data: columnUpdated,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot update this Column", error
        });
    }
}

// Body: { columnIds: number[] } in the new display order
const reorderColumnsAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const { columnIds } = req.body;
        if (!Array.isArray(columnIds) || columnIds.some((id: unknown) => !Number.isInteger(Number(id)))) {
            return res.status(400).json({ message: "columnIds must be an array of list ids" });
        }
        const columns = await handleReorderColumns(+idGoal, columnIds.map(Number));
        res.status(200).json({
            data: columns,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot reorder lists", error
        });
    }
}

export {
    getAllColumnAPI, createColumnForGoalId, deleteColumnAPI, updateColumnAPI, reorderColumnsAPI
}
