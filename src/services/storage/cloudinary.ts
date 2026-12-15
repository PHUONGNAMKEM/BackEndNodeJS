import crypto from "crypto";

/**
 * Cloudinary storage for uploaded images (used when the server has no lasting disk, e.g. Render free).
 * Plain REST calls with a signed request: no SDK.
 *
 * Turned on when CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are all set;
 * otherwise images stay on the local disk (uploads/).
 *
 * The database stores the full delivery URL without a version:
 *   https://res.cloudinary.com/<cloud>/image/upload/<public_id>.<format>
 * The public id is "<CLOUDINARY_FOLDER>/<kind>/<idUser>/<sha256 of the content>", so the same image
 * always gets the same URL (stored once, safe to cache forever, easy to check if still used).
 */

const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || "";
const API_KEY = process.env.CLOUDINARY_API_KEY || "";
const API_SECRET = process.env.CLOUDINARY_API_SECRET || "";
export const CLOUDINARY_FOLDER = process.env.CLOUDINARY_FOLDER || "project-goal";

export const cloudinaryEnabled = !!(CLOUD_NAME && API_KEY && API_SECRET);

const API_BASE = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image`;
const DELIVERY_BASE = `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/`;

/**
 * Signature of a request: the signed params sorted by name as "a=1&b=2", then the API secret, SHA-1 in hex.
 * file, cloud_name, resource_type and api_key are never signed.
 */
export const signParams = (params: Record<string, string>, secret: string) => {
    const toSign = Object.keys(params).sort().map(name => `${name}=${params[name]}`).join("&");
    return crypto.createHash("sha1").update(toSign + secret).digest("hex");
};

const signedForm = (params: Record<string, string>) => {
    const all = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
    const form = new FormData();
    Object.entries(all).forEach(([name, value]) => form.append(name, value));
    form.append("api_key", API_KEY);
    form.append("signature", signParams(all, API_SECRET));
    return form;
};

const errorMessage = async (response: Response) => {
    try {
        const body = await response.json() as { error?: { message?: string } };
        return body.error?.message || response.statusText;
    } catch {
        return response.statusText;
    }
};

/** Upload an image and return its delivery URL. */
export const uploadToCloudinary = async (buffer: Buffer, mimetype: string, publicId: string): Promise<string> => {
    // overwrite=false: an image with this public id (same content) is kept as it is
    // asset_folder: the folder shown in the Media Library. New Cloudinary accounts do not read it from the public id
    const form = signedForm({ public_id: publicId, asset_folder: CLOUDINARY_FOLDER, overwrite: "false" });
    form.append("file", new Blob([buffer], { type: mimetype }), "image");

    const response = await fetch(`${API_BASE}/upload`, { method: "POST", body: form });
    if (!response.ok) {
        throw new Error(`Cannot store the image: ${await errorMessage(response)}`);
    }
    const asset = await response.json() as { public_id: string; format: string };
    return `${DELIVERY_BASE}${asset.public_id}.${asset.format}`;
};

/** True when the key is an image of this app stored on Cloudinary. */
export const isCloudinaryUrl = (key: string) =>
    cloudinaryEnabled && key.startsWith(DELIVERY_BASE + CLOUDINARY_FOLDER + "/");

/** Delete an image by its delivery URL. Errors are logged, never thrown. */
export const deleteFromCloudinary = async (url: string) => {
    // "<base>[v123/]<public_id>.<format>" -> "<public_id>"
    const publicId = url.slice(DELIVERY_BASE.length).replace(/^v\d+\//, "").replace(/\.[a-z0-9]+$/i, "");
    try {
        const response = await fetch(`${API_BASE}/destroy`, {
            method: "POST",
            body: signedForm({ public_id: publicId, invalidate: "true" }),
        });
        if (!response.ok) console.error(`Cannot delete image ${url}:`, await errorMessage(response));
    } catch (error) {
        console.error(`Cannot delete image ${url}:`, error);
    }
};
