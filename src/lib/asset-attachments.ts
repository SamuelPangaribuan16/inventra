import { mkdir } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const attachmentTypes = new Map([
	["image/jpeg", ".jpg"],
	["image/png", ".png"],
	["image/webp", ".webp"],
	["application/pdf", ".pdf"],
]);

export const maxAttachmentSize = 5 * 1024 * 1024;

export async function getAccessibleAsset(assetId: string) {
	const user = await getSession();
	if (!user)
		return {
			error: NextResponse.json(
				{ message: "Belum login." },
				{ status: 401 },
			),
		};

	const asset = await prisma.asset.findUnique({
		where: { id: assetId },
	});
	if (!asset)
		return {
			error: NextResponse.json(
				{ message: "Aset tidak ditemukan." },
				{ status: 404 },
			),
		};

	if (
		(user.role === Role.ADMIN_PT || user.role === Role.EMPLOYEE) &&
		asset.companyId !== user.companyId
	) {
		return {
			error: NextResponse.json(
				{ message: "Tidak memiliki akses ke aset ini." },
				{ status: 403 },
			),
		};
	}
	if (user.role === Role.EMPLOYEE) {
		const holding = await prisma.assetHolding.findUnique({
			where: { assetId },
		});
		if (!holding || holding.userId !== user.id) {
			return {
				error: NextResponse.json(
					{ message: "Lampiran aset tidak dapat diakses." },
					{ status: 403 },
				),
			};
		}
	}
	return { user, asset };
}

export function getAttachmentStorageDirectory() {
	const configuredDirectory =
		process.env.ASSET_UPLOAD_DIR ||
		path.join(process.cwd(), ".data", "uploads");
	const resolvedDirectory = path.resolve(
		/*turbopackIgnore: true*/ configuredDirectory,
	);
	const publicDirectory = path.resolve(process.cwd(), "public");
	const relativePath = path.relative(
		publicDirectory,
		resolvedDirectory,
	);
	if (
		relativePath === "" ||
		(!relativePath.startsWith(`..${path.sep}`) &&
			relativePath !== ".." &&
			!path.isAbsolute(relativePath))
	) {
		throw new Error(
			"ASSET_UPLOAD_DIR must be outside the public directory.",
		);
	}
	return resolvedDirectory;
}

function isStorageName(name: string) {
	const uuid = [8, 4, 4, 4, 12]
		.map((length) => `[0-9a-f]{${length}}`)
		.join("-");
	const pattern = `^${uuid}\\.(jpg|png|webp|pdf)$`;
	return new RegExp(pattern, "i").test(name);
}

export function getAttachmentPath(storageName: string) {
	if (!isStorageName(storageName)) {
		throw new Error("Invalid attachment storage key.");
	}
	return path.join(
		/*turbopackIgnore: true*/ getAttachmentStorageDirectory(),
		storageName,
	);
}

export async function ensureAttachmentStorageDirectory() {
	await mkdir(getAttachmentStorageDirectory(), { recursive: true });
}

export function isAttachmentForbiddenRole(role: Role) {
	return role === Role.EMPLOYEE || role === Role.MANAGEMENT;
}

export function isValidAttachmentContent(
	mimeType: string,
	bytes: Buffer,
) {
	if (mimeType === "image/jpeg") {
		return (
			bytes.length >= 3 &&
			bytes[0] === 0xff &&
			bytes[1] === 0xd8 &&
			bytes[2] === 0xff
		);
	}
	if (mimeType === "image/png") {
		return bytes
			.subarray(0, 8)
			.equals(
				Buffer.from([
					0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
				]),
			);
	}
	if (mimeType === "image/webp") {
		return (
			bytes.length >= 12 &&
			bytes.toString("ascii", 0, 4) === "RIFF" &&
			bytes.toString("ascii", 8, 12) === "WEBP"
		);
	}
	if (mimeType === "application/pdf") {
		return bytes.toString("ascii", 0, 5) === "%PDF-";
	}
	return false;
}
