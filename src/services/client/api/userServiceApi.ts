import { prisma } from "config/client"
import bcrypt from 'bcrypt';
import { comparePassword, hashPassword } from "src/utils/hash";
import { removeUnusedAvatar } from "src/services/storage/imageStorage";

const saltRounds = 10;

// Never send the password hash to the client
const publicUserSelect = {
    idUser: true,
    username: true,
    email: true,
    point: true,
    rank: true,
    role: true,
    avatar: true,
    createdAt: true,
    updatedAt: true,
};

const handleRegister = async (username: string, email: string, password: string) => {
    // Login uses the username, so it must be unique
    const existed = await prisma.user.findFirst({ where: { username } });
    if (existed) {
        throw new Error("This username is already taken");
    }

    const hashedPassword = await bcrypt.hash(password, saltRounds);

    return await prisma.user.create({
        data: {
            username: username,
            email: email,
            password: hashedPassword,
            point: 0,
            rank: 'bronze'
        },
        select: publicUserSelect
    });
}

const handleGetAllUserAPI = async () => {
    return await prisma.user.findMany({ select: publicUserSelect });
}

const handleGetUserById = async (id: number) => {
    return await prisma.user.findUnique({
        where: { idUser: id },
        select: publicUserSelect
    });
}

const handleUpdateUser = async (id: number, username: string, email: string) => {
    return await prisma.user.update({
        where: { idUser: id },
        data: { username, email },
        select: publicUserSelect
    });
}

const handleDeleteUser = async (id: number) => {
    return await prisma.user.delete({
        where: { idUser: id },
        select: publicUserSelect
    });
}

// Account (the logged-in user)
const handleGetAccount = async (idUser: number) => {
    const user = await prisma.user.findUnique({
        where: { idUser },
        select: publicUserSelect
    });
    if (!user) return null;
    // keep "id" for older code that read it from the token payload
    return { ...user, id: user.idUser };
}

const handleUpdateAccount = async (idUser: number, username: string, email: string) => {
    const sameUsername = await prisma.user.findFirst({
        where: { username, NOT: { idUser } },
        select: { idUser: true }
    });
    if (sameUsername) {
        throw new Error("This username is already taken");
    }

    const user = await prisma.user.update({
        where: { idUser },
        data: { username, email },
        select: publicUserSelect
    });
    return { ...user, id: user.idUser };
}

// avatarKey: key returned by imageStorage, or null to go back to the initial letter
const handleSetAvatar = async (idUser: number, avatarKey: string | null) => {
    const before = await prisma.user.findUnique({ where: { idUser }, select: { avatar: true } });
    const user = await prisma.user.update({
        where: { idUser },
        data: { avatar: avatarKey },
        select: publicUserSelect
    });
    if (before?.avatar !== avatarKey) await removeUnusedAvatar(before?.avatar);
    return { ...user, id: user.idUser };
}

const handleChangePassword = async (idUser: number, currentPassword: string, newPassword: string) => {
    const user = await prisma.user.findUnique({ where: { idUser }, select: { password: true } });
    if (!user) {
        throw new Error("User not found");
    }

    const isMatch = await comparePassword(currentPassword, user.password);
    if (!isMatch) {
        throw new Error("Current password is incorrect");
    }

    await prisma.user.update({
        where: { idUser },
        data: { password: await hashPassword(newPassword) }
    });
}

export {
    handleGetAllUserAPI, handleGetUserById, handleRegister, handleUpdateUser, handleDeleteUser,
    handleGetAccount, handleUpdateAccount, handleChangePassword, handleSetAvatar
}
