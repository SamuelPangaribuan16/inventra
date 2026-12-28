import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import {
	ACTIVE_REQUEST_STATUSES,
	OPEN_BORROW_STATUSES,
} from "@/lib/borrowing";
import { prisma } from "@/lib/prisma";

const actionSchema = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("SOURCE"),
		assetId: z.string().min(1),
	}),
	z.object({
		action: z.literal("CLOSE"),
		reason: z.string().trim().max(500).optional(),
	}),
]);

export async function PATCH(
	request: Request,
	context: { params: Promise<{ id: string }> },
) {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role === Role.MANAGEMENT)
		return NextResponse.json(
			{ message: "Manajemen hanya memiliki akses baca." },
			{ status: 403 },
		);
	const parsed = actionSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{ message: "Aksi tidak valid." },
			{ status: 400 },
		);
	const { id } = await context.params;

	try {
		await prisma.$transaction(
			async(tx) => {
				await tx.$queryRaw`SELECT "id" FROM "AssetRequest" WHERE "id" = ${id} FOR UPDATE`;
				const item = await tx.assetRequest.findUnique({
					where: { id },
					include: {
						requester: true,
						borrowings: {
							where: {
								status: { in: ACTIVE_REQUEST_STATUSES },
							},
						},
					},
				});
				if (!item)
					throw new RequestError(
						"Permintaan tidak ditemukan.",
						404,
					);
				const isAdmin =
					user.role === Role.SUPER_ADMIN ||
					(user.role === Role.ADMIN_PT &&
						item.requester.companyId === user.companyId);
				const isOwn =
					parsed.data.action === "CLOSE" &&
					item.requesterId === user.id;
				if (!isAdmin && !isOwn)
					throw new RequestError(
						"Anda tidak berwenang atas permintaan ini.",
						403,
					);
				if (item.closedAt || item.borrowings.length > 0)
					throw new RequestError(
						"Permintaan ini sudah diproses.",
						409,
					);

				if (parsed.data.action === "CLOSE") {
					await tx.assetRequest.update({
						where: { id },
						data: {
							closedAt: new Date(),
							closeReason:
								parsed.data.reason ||
								(isOwn
									? "Dibatalkan pemohon"
									: "Ditolak Admin PT"),
						},
					});
					return;
				}

				if (!item.requester.active)
					throw new RequestError(
						"Akun pemohon sudah tidak aktif.",
						409,
					);
				if (item.dueAt <= new Date())
					throw new RequestError(
						"Tenggat permintaan sudah lewat.",
						409,
					);
				await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "id" = ${parsed.data.assetId} FOR UPDATE`;
				const asset = await tx.asset.findUnique({
					where: { id: parsed.data.assetId },
					include: {
						company: true,
						borrowings: {
							where: {
								status: { in: OPEN_BORROW_STATUSES },
							},
						},
					},
				});
				if (!asset)
					throw new RequestError(
						"Aset tidak ditemukan.",
						404,
					);
				if (!asset.company.active)
					throw new RequestError(
						"PT pemilik aset tidak aktif.",
						409,
					);
				if (
					asset.status !== AssetStatus.AVAILABLE ||
					asset.borrowings.length > 0
				) {
					throw new RequestError("Aset tidak tersedia.", 409);
				}
				// Aset PT sendiri tidak perlu persetujuan PT lain, langsung menunggu ACC.
				const ownAsset =
					asset.companyId === item.requester.companyId;
				await tx.borrowing.create({
					data: {
						assetId: asset.id,
						borrowerId: item.requesterId,
						requestId: item.id,
						dueAt: item.dueAt,
						purpose: item.purpose,
						status: ownAsset ? "OWNER_APPROVED" : "PENDING",
					},
				});
				await tx.assetHistory.create({
					data: {
						assetId: asset.id,
						actorId: user.id,
						action: AssetAction.BORROW_REQUESTED,
						oldStatus: asset.status,
						newStatus: asset.status,
						notes: `Diajukan untuk ${item.requester.name}: ${item.purpose}`,
					},
				});
			},
			{
				isolationLevel:
					Prisma.TransactionIsolationLevel.Serializable,
			},
		);
		return NextResponse.json({ ok: true });
	} catch (error) {
		if (error instanceof RequestError)
			return NextResponse.json(
				{ message: error.message },
				{ status: error.status },
			);
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2034"
		) {
			return NextResponse.json(
				{ message: "Data sedang diproses. Silakan coba lagi." },
				{ status: 409 },
			);
		}
		throw error;
	}
}

class RequestError extends Error {
	constructor(
		message: string,
		public readonly status: number,
	) {
		super(message);
	}
}
