import { unlink, readFile } from "fs/promises";
import { basename } from "path";
import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { demoForbidden, isDemoMode } from "@/lib/demo";
import {
	getAccessibleAsset,
	getAttachmentPath,
} from "@/lib/asset-attachments";

type Context = {
	params: Promise<{ id: string; attachmentId: string }>;
};

export async function GET(_request: Request, context: Context) {
	const { id, attachmentId } = await context.params;
	const access = await getAccessibleAsset(id);
	if ("error" in access) return access.error;

	const attachment = await prisma.assetAttachment.findFirst({
		where: { id: attachmentId, assetId: id },
		select: { name: true, fileName: true, mimeType: true },
	});
	if (!attachment)
		return NextResponse.json(
			{ message: "Lampiran tidak ditemukan." },
			{ status: 404 },
		);

	const storagePath = getAttachmentPath(attachment.fileName);
	let bytes: Buffer;
	try {
		bytes = await readFile(storagePath);
	} catch (error) {
		if (
			error instanceof Error &&
			"code" in error &&
			error.code === "ENOENT"
		) {
			return NextResponse.json(
				{
					message:
						"File lampiran tidak ditemukan di penyimpanan.",
				},
				{ status: 404 },
			);
		}
		throw error;
	}

	const safeName = basename(attachment.name).replace(/[\r\n"]/g, "_");
	return new Response(new Uint8Array(bytes), {
		headers: {
			"Content-Type": attachment.mimeType,
			"Content-Disposition": `attachment; filename="${safeName}"`,
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "private, no-store",
			"Content-Security-Policy": "sandbox",
		},
	});
}

export async function DELETE(_request: Request, context: Context) {
	const { id, attachmentId } = await context.params;
	const access = await getAccessibleAsset(id);
	if ("error" in access) return access.error;
	if (
		access.user.role !== Role.SUPER_ADMIN &&
		access.user.role !== Role.ADMIN_PT
	) {
		return NextResponse.json(
			{ message: "Anda tidak memiliki izin menghapus lampiran." },
			{ status: 403 },
		);
	}

	if (isDemoMode()) return demoForbidden();
	const attachment = await prisma.assetAttachment.findFirst({
		where: { id: attachmentId, assetId: id },
		select: { id: true, fileName: true },
	});
	if (!attachment)
		return NextResponse.json(
			{ message: "Lampiran tidak ditemukan." },
			{ status: 404 },
		);

	const storagePath = getAttachmentPath(attachment.fileName);
	try {
		await unlink(storagePath);
	} catch (error) {
		if (!(
			error instanceof Error &&
			"code" in error &&
			error.code === "ENOENT"
		))
			throw error;
	}
	await prisma.assetAttachment.delete({
		where: { id: attachmentId },
	});
	return NextResponse.json({ deleted: true });
}
