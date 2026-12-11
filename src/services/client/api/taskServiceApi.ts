import { prisma } from "config/client"
import { updateStatusProgressGoal } from "./goalServiceApi";

const handleGetTasksByGoalId = async (idGoal: number) => {
    return await prisma.task.findMany({
        where: { idGoal },
        orderBy: { priority: 'asc' }
    });
}

// Every task of a user, with the goal and list it belongs to (Tasks page)
const handleGetTasksByUserId = async (idUser: number) => {
    return await prisma.task.findMany({
        where: { goal: { idUser } },
        include: {
            goal: { select: { idGoal: true, title: true } },
            column: { select: { idColumn: true, title: true } }
        },
        orderBy: [{ dueDate: 'asc' }, { priority: 'asc' }]
    });
}

const handleUpdateStatusTask = async (idGoal: number, idTask: number, statusPicked: boolean) => {
    const task = await prisma.task.update({
        where: { idTask, idGoal },
        data: { isDone: statusPicked },
    });
    await updateStatusProgressGoal(idGoal);
    return task;
}

const handleCreateTask = async (title: string, dueDate: Date, idGoal: number, idColumn: number, isDone?: boolean, startDate?: Date,) => {
    // New tasks go to the bottom of their list
    const lastTask = await prisma.task.findFirst({
        where: { idColumn },
        orderBy: { priority: 'desc' },
        select: { priority: true }
    });

    const task = await prisma.task.create({
        data: {
            title,
            isDone: isDone ?? false,
            startDate: startDate ?? new Date(),
            dueDate,
            priority: (lastTask?.priority ?? -1) + 1,
            idColumn,
            idGoal
        },
    });
    await updateStatusProgressGoal(idGoal);
    return task;
}

const handleUpdateTaskColumn = async (idTask: number, newColumnId: number) => {
    return await prisma.task.update({
        where: { idTask },
        data: { idColumn: newColumnId },
    });
}

const handleUpdateTaskOrders = async (idGoal: number, tasks: { idTask: number; priority: number }[]) => {
    return await prisma.$transaction(
        tasks.map((t) =>
            prisma.task.update({
                where: { idTask: t.idTask, idGoal },
                data: { priority: t.priority },
            })
        )
    );
}

const handleUpdateTask = async (idTask: number,
    updateData: {
        title: string;
        startDate: Date;
        dueDate: Date;
    }
) => {
    const task = await prisma.task.update({
        where: { idTask },
        data: {
            title: updateData.title,
            startDate: updateData.startDate,
            dueDate: updateData.dueDate,
        }
    });
    await updateStatusProgressGoal(task.idGoal);
    return task;
}

const handleDeleteTask = async (idTask: number) => {
    const taskDeleted = await prisma.task.delete({
        where: { idTask }
    });
    // Progress depends on the number of tasks, so recalculate it
    await updateStatusProgressGoal(taskDeleted.idGoal);
    return taskDeleted;
}

export {
    handleGetTasksByGoalId, handleGetTasksByUserId, handleUpdateStatusTask, handleCreateTask,
    handleUpdateTaskColumn, handleUpdateTaskOrders, handleUpdateTask,
    handleDeleteTask
}
