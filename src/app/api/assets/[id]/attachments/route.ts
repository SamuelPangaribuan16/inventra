import { randomUUID } from "crypto";
import { unlink, writeFile } from "fs/promises";
import { NextResponse } from "next/server";
import { ensure, route } from "@/lib/api";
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
			downloadUrl: [
				`/api/assets/${id}/attachments`,
				attachment.id,
			].join("/"),
		})),
	});
}

function checkFile(file: FormDataEntryValue | null) {
	ensure(file instanceof File, 400, "File lampiran wajib dipilih.");
	const extension = attachmentTypes.get(file.type);
	ensure(
		extension,
		415,
		"Format lampiran harus JPG, PNG, WebP, atau PDF.",
	);
	ensure(
		file.size <= maxAttachmentSize,
		413,
		"Ukuran lampiran maksimal 5 MB.",
	);
	return { file, extension };
}

async function readUpload(request: Request) {
	const formData = await request.formData().catch(() => null);
	ensure(formData, 400, "Lampiran tidak valid.");
	const { file, extension } = checkFile(formData.get("file"));
	const bytes = Buffer.from(await file.arrayBuffer());
	ensure(
		isValidAttachmentContent(file.type, bytes),
		415,
		"Isi file tidak sesuai dengan format yang dipilih.",
	);
	const label = String(formData.get("name") || file.name);
	return { file, extension, bytes, name: label.trim().slice(0, 120) };
}

type Upload = Awaited<ReturnType<typeof readUpload>>;

/** Tulis file lalu catat; file dihapus lagi bila pencatatan gagal. */
async function storeUpload(assetId: string, upload: Upload) {
	const fileName = `${randomUUID()}${upload.extension}`;
	await ensureAttachmentStorageDirectory();
	const uploadPath = getAttachmentPath(fileName);
	await writeFile(uploadPath, upload.bytes, { flag: "wx" });
	try {
		return await prisma.assetAttachment.create({
			data: {
				assetId,
				name: upload.name,
				fileName,
				mimeType: upload.file.type,
				size: upload.file.size,
			},
		});
	} catch (error) {
		await unlink(uploadPath);
		throw error;
	}
}

export const POST = route(
	async(
		request: Request,
		context: { params: Promise<{ id: string }> },
	) => {
		const { id } = await context.params;
		const access = await getAccessibleAsset(id);
		if ("error" in access) return access.error as Response;
		ensure(
			!isAttachmentForbiddenRole(access.user.role),
			403,
			"Anda tidak memiliki izin mengunggah lampiran.",
		);
		if (isDemoMode()) return demoForbidden();

		const upload = await readUpload(request);
		const attachment = await storeUpload(id, upload);
		const base = `/api/assets/${id}/attachments`;
		return NextResponse.json(
			{
				attachment: {
					id: attachment.id,
					name: attachment.name,
					mimeType: attachment.mimeType,
					size: attachment.size,
					createdAt: attachment.createdAt,
					downloadUrl: `${base}/${attachment.id}`,
				},
			},
			{ status: 201 },
		);
	},
);
