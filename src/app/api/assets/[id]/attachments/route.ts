import { randomUUID } from "crypto";
import { unlink, writeFile } from "fs/promises";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { demoForbidden, isDemoMode } from "@/lib/demo";
import {
	attachmentTypes,
	ensureAttachmentStorageDirectory,
	getAccessibleAsset,
	getAttachmentPath,
	isAttachmentForbiddenRole,
	isValidAttachmentContent,
	maxAttachmentSize,
} from "@/lib/asset-attachments";

export async function GET(
	_request: Request,
	context: { params: Promise<{ id: string }> },
) {
	const { id } = await context.params;
	const access = await getAccessibleAsset(id);
	if ("error" in access) return access.error;

	const attachments = await prisma.assetAttachment.findMany({
		where: { assetId: id },
		orderBy: { createdAt: "desc" },
		select: {
			id: true,
			name: true,
			mimeType: true,
			size: true,
			createdAt: true,
		},
	});
	return NextResponse.json({
		attachments: attachments.map((attachment) => ({
			...attachment,
			downloadUrl: `/api/assets/${id}/attachments/${attachment.id}`,
		})),
	});
}

export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
) {
	const { id } = await context.params;
	const access = await getAccessibleAsset(id);
	if ("error" in access) return access.error;
	if (isAttachmentForbiddenRole(access.user.role)) {
		return NextResponse.json(
			{
				message:
					"Anda tidak memiliki izin mengunggah lampiran.",
			},
			{ status: 403 },
		);
	}

	if (isDemoMode()) return demoForbidden();
	const formData = await request.formData().catch(() => null);
	if (!formData) {
		return NextResponse.json(
			{ message: "Lampiran tidak valid." },
			{ status: 400 },
		);
	}
	const file = formData?.get("file");
	if (!(file instanceof File)) {
		return NextResponse.json(
			{ message: "File lampiran wajib dipilih." },
			{ status: 400 },
		);
	}
	const extension = attachmentTypes.get(file.type);
	if (!extension) {
		return NextResponse.json(
			{
				message:
					"Format lampiran harus JPG, PNG, WebP, atau PDF.",
			},
			{ status: 415 },
		);
	}
	if (file.size > maxAttachmentSize) {
		return NextResponse.json(
			{ message: "Ukuran lampiran maksimal 5 MB." },
			{ status: 413 },
		);
	}

	const bytes = Buffer.from(await file.arrayBuffer());
	if (!isValidAttachmentContent(file.type, bytes)) {
		return NextResponse.json(
			{
				message:
					"Isi file tidak sesuai dengan format yang dipilih.",
			},
			{ status: 415 },
		);
	}
	const uploadName = `${randomUUID()}${extension}`;
	await ensureAttachmentStorageDirectory();
	const uploadPath = getAttachmentPath(uploadName);
	await writeFile(uploadPath, bytes, { flag: "wx" });

	try {
		const attachment = await prisma.assetAttachment.create({
			data: {
				assetId: id,
				name: String(formData.get("name") || file.name)
					.trim()
					.slice(0, 120),
				fileName: uploadName,
				mimeType: file.type,
				size: file.size,
			},
		});
		return NextResponse.json(
			{
				attachment: {
					id: attachment.id,
					name: attachment.name,
					mimeType: attachment.mimeType,
					size: attachment.size,
					createdAt: attachment.createdAt,
					downloadUrl: `/api/assets/${id}/attachments/${attachment.id}`,
				},
			},
			{ status: 201 },
		);
	} catch (error) {
		await unlink(uploadPath);
		throw error;
	}
}
