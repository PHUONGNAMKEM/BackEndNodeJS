import { prisma } from "config/client"
import { updateStatusProgressGoal } from "./goalServiceApi";

const handleGetAllColumn = async (idGoal: number) => {
    return await prisma.column.findMany({
        where: { idGoal },
        orderBy: [{ order: 'asc' }, { idColumn: 'asc' }]
    });
}

const handleCreateColumn = async (title: string, idGoal: number) => {
    const lastColumn = await prisma.column.findFirst({
        where: { idGoal },
        orderBy: { order: 'desc' },
    });

    return await prisma.column.create({
        data: {
            title,
            order: (lastColumn?.order ?? 0) + 1,
            idGoal
        },
    });
}

// Deleting a list also deletes its tasks, then the goal progress is recalculated
const handleDeleteColumn = async (idGoal: number, idColumn: number) => {
    const columnDeleted = await prisma.$transaction(async (tx) => {
        await tx.task.deleteMany({ where: { idColumn, idGoal } });
        return await tx.column.delete({ where: { idColumn, idGoal } });
    });

    await updateStatusProgressGoal(idGoal);
    return columnDeleted;
}

const handleUpdateColumn = async (idGoal: number, idColumn: number, title: string) => {
    return await prisma.column.update({
        where: { idColumn, idGoal },
        data: { title }
    });
}

// Save a new order of the lists of a goal: ids in display order
const handleReorderColumns = async (idGoal: number, orderedIds: number[]) => {
    return await prisma.$transaction(
        orderedIds.map((idColumn, index) =>
            prisma.column.update({
                where: { idColumn, idGoal },
                data: { order: index + 1 }
            })
        )
    );
}

export {
    handleGetAllColumn, handleCreateColumn, handleDeleteColumn, handleUpdateColumn, handleReorderColumns
}
