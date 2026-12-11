import { createDeadlineValidation, updateDeadlineValidation } from "config/deadlineValidation";
import { Request, Response } from "express";
import { prisma } from "config/client";
import {
    handleCreateTask, handleDeleteTask, handleGetTasksByGoalId, handleGetTasksByUserId, handleUpdateStatusTask,
    handleUpdateTask, handleUpdateTaskColumn, handleUpdateTaskOrders
} from "services/client/api/taskServiceApi";

// The column must belong to the goal in the URL
const columnBelongsToGoal = async (idColumn: number, idGoal: number) => {
    const column = await prisma.column.findFirst({ where: { idColumn, idGoal }, select: { idColumn: true } });
    return !!column;
}

const taskBelongsToGoal = async (idTask: number, idGoal: number) => {
    const task = await prisma.task.findFirst({ where: { idTask, idGoal }, select: { idTask: true } });
    return !!task;
}

const getTaskByIdOfGoal = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const tasks = await handleGetTasksByGoalId(+idGoal);
        res.status(200).json({
            data: tasks,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot get this Task", error
        });
    }
}

const getAllTasksOfUserAPI = async (req: Request, res: Response) => {
    try {
        const tasks = await handleGetTasksByUserId(Number(req.user!.id));
        res.status(200).json({
            data: tasks,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({ message: "Cannot get tasks", error: (error as Error).message });
    }
}

const updateStatusTask = async (req: Request, res: Response) => {
    try {
        const { idGoal, idTask } = req.params;
        const { isDone } = req.body;
        const taskUpdated = await handleUpdateStatusTask(+idGoal, +idTask, isDone === true || isDone === 'true');
        res.status(200).json({
            data: taskUpdated,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot update this Task", error
        });
    }
}

const createTaskAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const { title, isDone, startDate, dueDate, idColumn } = req.body;

        if (!title || !String(title).trim()) {
            return res.status(400).json({ message: "Title is required" });
        }

        const checkDeadline = createDeadlineValidation(dueDate);
        if (!checkDeadline.valid) {
            return res.status(400).json({ message: checkDeadline.error });
        }

        if (!(await columnBelongsToGoal(+idColumn, +idGoal))) {
            return res.status(400).json({ message: "This list does not belong to the goal" });
        }

        const newTask = await handleCreateTask(String(title).trim(), checkDeadline.endDate!.toDate(), +idGoal, +idColumn, isDone, startDate);
        res.status(200).json({
            data: newTask,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot create a Task", error
        });
    }
}

const updateTaskColumn = async (req: Request, res: Response) => {
    try {
        const { idGoal, idTask } = req.params;
        const { newColumnId } = req.body;

        if (!(await taskBelongsToGoal(+idTask, +idGoal)) || !(await columnBelongsToGoal(+newColumnId, +idGoal))) {
            return res.status(400).json({ message: "Task or list does not belong to the goal" });
        }

        const taskUpdated = await handleUpdateTaskColumn(+idTask, +newColumnId);
        res.status(200).json({
            data: taskUpdated,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot update this Task's position", error
        });
    }
}

const updateTaskOrders = async (req: Request, res: Response) => {
    try {
        const { idGoal } = req.params;
        const { tasks } = req.body;
        if (!Array.isArray(tasks)) {
            return res.status(400).json({ message: "tasks must be an array" });
        }
        const taskUpdated = await handleUpdateTaskOrders(+idGoal, tasks);
        res.status(200).json({
            data: taskUpdated,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot update this Task's position", error
        });
    }
}

const updateTaskAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal, idTask } = req.params
        const { title, startDate, dueDate } = req.body;

        if (!title || !String(title).trim()) {
            return res.status(400).json({ message: "Title is required" });
        }

        const checkDeadline = updateDeadlineValidation(startDate, dueDate);
        if (!checkDeadline.valid) {
            return res.status(400).json({ message: checkDeadline.error });
        }

        if (!(await taskBelongsToGoal(+idTask, +idGoal))) {
            return res.status(404).json({ message: "Task not found in this goal" });
        }

        const taskUpdated = await handleUpdateTask(+idTask, {
            title: String(title).trim(),
            startDate: checkDeadline.startDate!.toDate(),
            dueDate: checkDeadline.endDate!.toDate(),
        });
        res.status(200).json({
            data: taskUpdated,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot update this Task", error
        });
    }
}

const deleteTaskAPI = async (req: Request, res: Response) => {
    try {
        const { idGoal, idTask } = req.params

        if (!(await taskBelongsToGoal(+idTask, +idGoal))) {
            return res.status(404).json({ message: "Task not found in this goal" });
        }

        const taskDeleted = await handleDeleteTask(+idTask);
        res.status(200).json({
            data: taskDeleted,
            success: true,
            statusCode: 200
        })
    } catch (error) {
        res.status(500).json({
            message: "Cannot delete this Task", error
        });
    }
}

export {
    getTaskByIdOfGoal, getAllTasksOfUserAPI, updateStatusTask, createTaskAPI, updateTaskColumn, updateTaskOrders,
    updateTaskAPI, deleteTaskAPI
}
