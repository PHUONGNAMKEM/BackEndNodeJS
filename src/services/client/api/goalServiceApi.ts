import { GoalStatus, Prisma } from "@prisma/client";
import { prisma } from "config/client"
import dayjs, { Dayjs } from "dayjs";
import { removeUnusedGoalImages } from "src/services/storage/imageStorage";

const goalInclude = {
    goalTypes: {
        include: { typeofGoal: true }
    }
} satisfies Prisma.GoalInclude;

type GoalUpdateInput = {
    title: string;
    description: string;
    startDate?: Date;
    endDate: Date;
    isPublic: boolean;
    background?: string | null; // undefined = keep the current image
};

const handleUpdateGoal = async (idGoal: number, input: GoalUpdateInput) => {
    const before = await prisma.goal.findUnique({ where: { idGoal }, select: { background: true } });
    const updatedGoal = await prisma.goal.update({
        where: { idGoal },
        data: {
            title: input.title,
            description: input.description,
            ...(input.startDate ? { startDate: input.startDate } : {}),
            endDate: input.endDate,
            isPublic: input.isPublic,
            ...(input.background !== undefined ? { background: input.background } : {}),
        }
    });
    await updateStatusProgressGoal(idGoal);
    if (input.background !== undefined && before?.background !== input.background) {
        await removeUnusedGoalImages([before?.background]);
    }
    return updatedGoal;
}

const handleGetAllGoalAPI = async () => {
    return await prisma.goal.findMany();
}

/**
 * Status of a goal from its progress and dates (archived stays archived):
 * - completed when progress reaches 100
 * - overdue when the end date has passed and the goal is not completed
 * - pending when it has not started yet, otherwise active
 */
const computeGoalStatus = (goal: { progress: number; startDate: Date; endDate: Date; status: GoalStatus }): GoalStatus => {
    const today = dayjs().startOf('day');
    if (goal.status === GoalStatus.archived) return GoalStatus.archived;
    if (goal.progress >= 100) return GoalStatus.completed;
    if (dayjs(goal.endDate).startOf('day').isBefore(today)) return GoalStatus.overdue;
    if (dayjs(goal.startDate).startOf('day').isAfter(today)) return GoalStatus.pending;
    return GoalStatus.active;
}

const handleGetAllGoalByUserIdAPI = async (idUser: number) => {
    const goals = await prisma.goal.findMany({
        where: { idUser },
        include: goalInclude,
        orderBy: { createdAt: 'desc' }
    });

    // The stored status only changes when a task changes, so it goes stale as days pass
    // (e.g. a goal passes its end date). Recompute it and save the ones that changed.
    const stale = new Map<GoalStatus, number[]>();
    const result = goals.map(goal => {
        const status = computeGoalStatus(goal);
        if (status !== goal.status) {
            stale.set(status, [...(stale.get(status) ?? []), goal.idGoal]);
        }
        return { ...goal, status };
    });

    if (stale.size > 0) {
        await prisma.$transaction([...stale.entries()].map(([status, ids]) =>
            prisma.goal.updateMany({ where: { idGoal: { in: ids } }, data: { status } })
        ));
    }
    return result;
}

const handleGetGoalById = async (id: number) => {
    return await prisma.goal.findUnique({
        where: { idGoal: id },
        include: goalInclude
    });
}

const handleDeleteGoal = async (id: number) => {
    const deleted = await prisma.goal.delete({
        where: { idGoal: id },
    });
    await removeUnusedGoalImages([deleted.background, deleted.boardBackground]);
    return deleted;
}

const handleCreateGoal = async (idUser: number, title: string, description: string, isPublic: boolean, startDate: Dayjs, endDate: Dayjs, background: string | null) => {
    const status: GoalStatus = startDate.isAfter(dayjs()) ? GoalStatus.pending : GoalStatus.active;

    return await prisma.goal.create({
        data: {
            idUser,
            title,
            description,
            startDate: startDate.toDate(),
            endDate: endDate.toDate(),
            isPublic,
            progress: 0,
            status,
            background
        }
    });
}

// Bookmark (Saved goals)
const handleSetGoalBookmark = async (idGoal: number, isBookmarked: boolean) => {
    return await prisma.goal.update({
        where: { idGoal },
        data: { isBookmarked },
        include: goalInclude
    });
}

// Appearance of one goal: card (goal list) and board (task page)
type GoalAppearanceInput = {
    cardColor?: string | null;
    background?: string | null;      // card image
    boardColor?: string | null;
    boardBackground?: string | null; // board image
};

const handleUpdateGoalAppearance = async (idGoal: number, input: GoalAppearanceInput) => {
    const data: Prisma.GoalUpdateInput = {};
    if (input.cardColor !== undefined) data.cardColor = input.cardColor;
    if (input.background !== undefined) data.background = input.background;
    if (input.boardColor !== undefined) data.boardColor = input.boardColor;
    if (input.boardBackground !== undefined) data.boardBackground = input.boardBackground;

    const before = await prisma.goal.findUnique({ where: { idGoal }, select: { background: true, boardBackground: true } });
    const updated = await prisma.goal.update({
        where: { idGoal },
        data,
        include: goalInclude
    });

    // images that were replaced or removed
    await removeUnusedGoalImages([
        input.background !== undefined && before?.background !== input.background ? before?.background : null,
        input.boardBackground !== undefined && before?.boardBackground !== input.boardBackground ? before?.boardBackground : null,
    ]);
    return updated;
}

// Use one card color for every goal of the user (card images are removed so the color is visible)
const handleApplyCardColorToAllGoals = async (idUser: number, cardColor: string | null) => {
    const before = await prisma.goal.findMany({ where: { idUser }, select: { background: true } });
    const result = await prisma.goal.updateMany({
        where: { idUser },
        data: { cardColor, background: null }
    });
    await removeUnusedGoalImages(before.map(goal => goal.background));
    return result;
}

// Create a goal with its columns and tasks from a template
type TemplateTaskInput = { title: string; dueInDays: number };
type TemplateColumnInput = { title: string; tasks: TemplateTaskInput[] };
type TemplateGoalInput = {
    title: string;
    description: string;
    startDate: Dayjs;
    endDate: Dayjs;
    cardColor?: string | null;
    label?: { name: string; color: string } | null;
    columns: TemplateColumnInput[];
};

const handleCreateGoalFromTemplate = async (idUser: number, input: TemplateGoalInput) => {
    const status: GoalStatus = input.startDate.isAfter(dayjs()) ? GoalStatus.pending : GoalStatus.active;

    return await prisma.$transaction(async (tx) => {
        const goal = await tx.goal.create({
            data: {
                idUser,
                title: input.title,
                description: input.description,
                startDate: input.startDate.toDate(),
                endDate: input.endDate.toDate(),
                isPublic: false,
                progress: 0,
                status,
                cardColor: input.cardColor ?? null,
                ...(input.label ? {
                    goalTypes: {
                        create: {
                            typeofGoal: {
                                // reuse the user's own label with this name, or create it
                                connectOrCreate: {
                                    where: { idUser_nameType: { idUser, nameType: input.label.name } },
                                    create: { nameType: input.label.name, theme: input.label.color, idUser }
                                }
                            }
                        }
                    }
                } : {})
            }
        });

        for (const [columnIndex, columnInput] of input.columns.entries()) {
            const column = await tx.column.create({
                data: { title: columnInput.title, order: columnIndex + 1, idGoal: goal.idGoal }
            });

            if (columnInput.tasks.length > 0) {
                await tx.task.createMany({
                    data: columnInput.tasks.map((task, taskIndex) => {
                        // Keep every task inside the goal's time range
                        let dueDate = input.startDate.add(Math.max(0, task.dueInDays), 'day');
                        if (dueDate.isAfter(input.endDate)) dueDate = input.endDate;
                        return {
                            title: task.title,
                            isDone: false,
                            startDate: input.startDate.toDate(),
                            dueDate: dueDate.toDate(),
                            priority: taskIndex,
                            idGoal: goal.idGoal,
                            idColumn: column.idColumn
                        };
                    })
                });
            }
        }

        return goal;
    });
}

// Type of Goal
// Labels of one user (labels are private)
const handleGetAllTypeofGoal = async (idUser: number) => {
    return await prisma.typeofGoal.findMany({
        where: { idUser },
        orderBy: { nameType: 'asc' }
    });
}

/**
 * Relation filter:
 * some: at least one child record matches
 * none: no child record matches
 * every: all child records match
 */
const handleGetTypeofGoal = async (idGoal: number) => {
    return await prisma.typeofGoal.findMany({
        where: {
            goalTypes: {
                some: { idGoal }
            }
        }
    });
}

// Idempotent: adding a label the goal already has is not an error (double click, slow reload)
const handleAddTypeofGoalToGoalType = async (idTypeGoal: number, idGoal: number) => {
    return await prisma.goalType.upsert({
        where: { idGoal_idTypeGoal: { idGoal, idTypeGoal } },
        update: {},
        create: { idTypeGoal, idGoal }
    });
}

const handleCreateTypeofGoal = async (idUser: number, nameType: string, theme: string, idGoal: number) => {
    return await prisma.typeofGoal.create({
        data: {
            nameType,
            theme,
            idUser,
            goalTypes: {
                create: { idGoal }
            },
        }
    });
}

const handleUpdateTypeofGoal = async (idTypeGoal: number, nameType: string, theme: string) => {
    return await prisma.typeofGoal.update({
        where: { idTypeGoal: +idTypeGoal },
        data: { nameType, theme }
    });
}

// onDelete: Cascade on GoalType removes the links automatically
const handleDeleteAllTypeofGoal = async (idTypeGoal: number) => {
    return await prisma.typeofGoal.delete({
        where: { idTypeGoal }
    });
}

// Idempotent: removing a label the goal no longer has is not an error
const handleDeleteTypeofGoalOnGoalType = async (idTypeGoal: number, idGoal: number) => {
    return await prisma.goalType.deleteMany({
        where: { idGoal, idTypeGoal }
    });
}

/**
 * Recalculate progress (done tasks / all tasks) and status of a goal from its tasks.
 */
const updateStatusProgressGoal = async (idGoal: number) => {
    const goal = await prisma.goal.findUnique({
        where: { idGoal },
        select: { startDate: true, endDate: true, status: true }
    });
    if (!goal) return;

    const tasks = await prisma.task.findMany({
        where: { idGoal },
        select: { isDone: true }
    });

    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(t => t.isDone).length;
    const progress = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

    const status = computeGoalStatus({ ...goal, progress });

    await prisma.goal.update({
        where: { idGoal },
        data: { progress, status }
    });
}

export {
    handleGetAllGoalAPI, handleGetGoalById, handleUpdateGoal, handleDeleteGoal, handleCreateGoal,
    handleGetTypeofGoal, updateStatusProgressGoal, handleGetAllGoalByUserIdAPI, handleGetAllTypeofGoal,
    handleCreateTypeofGoal, handleUpdateTypeofGoal, handleDeleteTypeofGoalOnGoalType, handleDeleteAllTypeofGoal,
    handleAddTypeofGoalToGoalType, handleSetGoalBookmark, handleUpdateGoalAppearance,
    handleApplyCardColorToAllGoals, handleCreateGoalFromTemplate
}
export type { TemplateColumnInput };
