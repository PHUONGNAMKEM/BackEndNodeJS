import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { handleUserLogin } from "services/client/api/loginServiceApi";
import { handleChangePassword, handleGetAccount, handleSetAvatar, handleUpdateAccount } from "services/client/api/userServiceApi";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const loginAPI = async (req: Request, res: Response) => {
    const { username, password } = req.body;

    try {
        const { access_token, user } = await handleUserLogin(username, password);
        res.status(201).json({
            statusCode: 201,
            message: "",
            data: {
                access_token,
                user
            }
        })
    } catch (error) {
        res.status(401).json({
            statusCode: 401,
            data: null,
            message: (error as Error).message
        })
    }
}

const logoutAPI = async (req: Request, res: Response) => {
    return res.status(200).json({
        statusCode: 200,
        message: "Logout successful",
        data: null
    });
}

// Read the user from the database so changes made in Settings are visible right away
const getAccountAPI = async (req: Request, res: Response) => {
    try {
        if (!req.user) {
            return res.status(401).json({
                data: null,
                message: "Unauthorized, user not existed"
            });
        }

        const user = await handleGetAccount(Number(req.user.id));
        if (!user) {
            return res.status(401).json({ data: null, message: "Unauthorized, user not existed" });
        }

        return res.status(200).json({
            data: { user },
            message: "Get account successfully"
        });
    } catch (err) {
        return res.status(500).json({
            data: null,
            message: "Server error"
        });
    }
}

const updateAccountAPI = async (req: Request, res: Response) => {
    try {
        const username = String(req.body?.username ?? '').trim();
        const email = String(req.body?.email ?? '').trim();

        if (!username || username.length > 200) {
            return res.status(400).json({ data: null, message: "Username is required (max 200 characters)" });
        }
        if (!EMAIL_PATTERN.test(email)) {
            return res.status(400).json({ data: null, message: "Please enter a valid email address" });
        }

        const user = await handleUpdateAccount(Number(req.user!.id), username, email);
        return res.status(200).json({ data: { user }, message: "Account updated" });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            return res.status(400).json({ data: null, message: "This email is already used by another account" });
        }
        return res.status(400).json({ data: null, message: (error as Error).message });
    }
}

const changePasswordAPI = async (req: Request, res: Response) => {
    try {
        const { currentPassword, newPassword } = req.body ?? {};
        if (!currentPassword || !newPassword) {
            return res.status(400).json({ data: null, message: "Current and new password are required" });
        }
        if (String(newPassword).length < 6) {
            return res.status(400).json({ data: null, message: "New password must be at least 6 characters" });
        }

        await handleChangePassword(Number(req.user!.id), String(currentPassword), String(newPassword));
        return res.status(200).json({ data: { changed: true }, message: "Password changed" });
    } catch (error) {
        return res.status(400).json({ data: null, message: (error as Error).message });
    }
}

// PUT /account/avatar (multipart, field "avatar"): the upload middleware already stored the file
const updateAvatarAPI = async (req: Request, res: Response) => {
    try {
        const key = req.file?.filename;
        if (!key) {
            return res.status(400).json({ data: null, message: "Please choose an image", success: false, statusCode: 400 });
        }
        const user = await handleSetAvatar(Number(req.user!.id), key);
        return res.status(200).json({ data: { user }, message: "Profile picture updated", success: true, statusCode: 200 });
    } catch (error) {
        return res.status(500).json({ data: null, message: "Cannot update the profile picture", success: false, statusCode: 500 });
    }
}

// DELETE /account/avatar: back to the initial letter
const removeAvatarAPI = async (req: Request, res: Response) => {
    try {
        const user = await handleSetAvatar(Number(req.user!.id), null);
        return res.status(200).json({ data: { user }, message: "Profile picture removed", success: true, statusCode: 200 });
    } catch (error) {
        return res.status(500).json({ data: null, message: "Cannot remove the profile picture", success: false, statusCode: 500 });
    }
}

export {
    loginAPI, logoutAPI, getAccountAPI, updateAccountAPI, changePasswordAPI, updateAvatarAPI, removeAvatarAPI
}
