import { prisma } from "config/client";
import dayjs from "dayjs";
import { handleCreateGoalFromTemplate, updateStatusProgressGoal } from "src/services/client/api/goalServiceApi";
import { hashPassword } from "src/utils/hash";

/**
 * One shared account that visitors use to try the app. Set DEMO_USERNAME and DEMO_PASSWORD to turn it on.
 * Visitors can change goals, lists and tasks, but not the account, and cannot upload pictures (see demo.middleware).
 * The sample data comes back when nobody has used the account for a while.
 */
const USERNAME = process.env.DEMO_USERNAME?.trim() || '';
const PASSWORD = process.env.DEMO_PASSWORD || '';
// Marks the account as ours: an account of a real user with the same name is never touched
const EMAIL = 'demo@goal-track.example';

const CHECK_EVERY = 10 * 60 * 1000;
const IDLE_FOR = 30 * 60 * 1000;
const FRESH_FOR = 24 * 60 * 60 * 1000; // the sample dates are counted from today

const DONE = 'Done';
const tasks = (...items: [title: string, dueInDays: number][]) => items.map(([title, dueInDays]) => ({ title, dueInDays }));

// from, to = days from today. dueInDays = days after the start of the goal
const SAMPLES = [
    {
        title: 'Reach IELTS 7.0',
        description: 'Study a little every day and take one practice test each week.',
        from: -20, to: 40, cardColor: '#0958d9', label: { name: 'Study', color: '#0958d9' }, isBookmarked: true,
        columns: [
            { title: 'To do', tasks: tasks(['Take a full practice test', 35], ['Learn 100 academic words', 45], ['Book the exam', 50]) },
            { title: 'Doing', tasks: tasks(['Write two essays a week', 30], ['Listen to one podcast a day', 25]) },
            { title: DONE, tasks: tasks(['Find a study plan', 3], ['Take a placement test', 7], ['Review basic grammar', 15]) },
        ],
    },
    {
        title: 'Launch my portfolio website',
        description: 'A small website that shows my projects.',
        from: -12, to: 16, cardColor: '#d4380d', label: { name: 'Work', color: '#d4380d' }, isBookmarked: false,
        columns: [
            { title: 'To do', tasks: tasks(['Connect the domain', 24], ['Ask two friends to test it', 26]) },
            { title: 'Doing', tasks: tasks(['Write the project pages', 18]) },
            { title: DONE, tasks: tasks(['Draw the first design', 3], ['Build the home page', 8], ['Add dark mode', 10]) },
        ],
    },
    {
        title: 'Run 5 km without stopping',
        description: 'Three runs a week, a bit longer each time.',
        from: -30, to: 10, cardColor: '#389e0d', label: { name: 'Health', color: '#389e0d' }, isBookmarked: false,
        columns: [
            { title: 'To do', tasks: tasks(['Run 5 km', 38]) },
            { title: 'Doing', tasks: tasks(['Run 4 km', 32]) },
            { title: DONE, tasks: tasks(['Buy running shoes', 2], ['Run 1 km', 7], ['Run 2 km', 15], ['Run 3 km', 24]) },
        ],
    },
];

let demoUserId: number | null = null;
let resetAt = 0;
let usedAt = 0;
let changed = false;

const isDemoUser = (id: unknown) => demoUserId !== null && Number(id) === demoUserId;

const noteDemoUse = (isChange: boolean) => {
    usedAt = Date.now();
    if (isChange) changed = true;
};

const resetDemo = async () => {
    const existing = await prisma.user.findUnique({ where: { username: USERNAME } });
    if (existing && existing.email !== EMAIL) {
        throw new Error(`"${USERNAME}" is the account of a real user. Choose another DEMO_USERNAME`);
    }
    const account = { username: USERNAME, password: await hashPassword(PASSWORD), avatar: null, role: 'USER' as const };
    const { idUser } = await prisma.user.upsert({
        where: { email: EMAIL },
        update: account,
        create: { ...account, email: EMAIL, point: 0, rank: 'bronze' },
    });
    demoUserId = idUser;

    await prisma.$transaction([
        prisma.goal.deleteMany({ where: { idUser } }),
        prisma.typeofGoal.deleteMany({ where: { idUser } }),
    ]);
    const today = dayjs().startOf('day');
    for (const { from, to, isBookmarked, ...sample } of SAMPLES) {
        const { idGoal } = await handleCreateGoalFromTemplate(idUser, { ...sample, startDate: today.add(from, 'day'), endDate: today.add(to, 'day') });
        await prisma.goal.update({ where: { idGoal }, data: { isBookmarked } });
        await prisma.task.updateMany({ where: { idGoal, column: { title: DONE } }, data: { isDone: true } });
        await updateStatusProgressGoal(idGoal);
    }
    changed = false;
    resetAt = Date.now();
};

const startDemo = () => {
    if (!USERNAME || !PASSWORD) return;

    const check = async () => {
        const now = Date.now();
        const isIdle = now - usedAt >= IDLE_FOR;
        if (resetAt !== 0 && !(isIdle && (changed || now - resetAt >= FRESH_FOR))) return;
        try {
            await resetDemo();
            console.log('Demo account: sample data is ready');
        } catch (error) {
            console.error('Demo account:', (error as Error).message);
        }
    };
    void check();
    setInterval(check, CHECK_EVERY).unref();
};

export { isDemoUser, noteDemoUse, startDemo };
