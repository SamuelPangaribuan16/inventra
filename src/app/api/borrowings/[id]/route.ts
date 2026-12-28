import {
	AssetAction,
	AssetStatus,
	BorrowStatus,
	Prisma,
	Role,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const decisionSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("APPROVE") }),
	z.object({ action: z.literal("CONFIRM") }),
	z.object({
		action: z.literal("REJECT"),
		notes: z.string().trim().max(500).optional(),
	}),
	z.object({
		action: z.literal("RETURN"),
		condition: z.enum(["AVAILABLE", "IN_SERVICE", "DAMAGED"]),
		notes: z.string().trim().max(500).optional(),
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
	const parsed = decisionSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success) {
		return NextResponse.json(
			{
				message: "Aksi peminjaman tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	}
	if (user.role === Role.EMPLOYEE || user.role === Role.MANAGEMENT) {
		return NextResponse.json(
			{
				message:
					"Anda tidak memiliki izin memutuskan peminjaman.",
			},
			{ status: 403 },
		);
	}

	const { id } = await context.params;
	try {
		const result = await prisma.$transaction(
			async(tx) => {
				const borrowing = await tx.borrowing.findUnique({
					where: { id },
					include: { asset: true, borrower: true },
				});
				if (!borrowing)
					throw new ActionError(
						"Pengajuan tidak ditemukan.",
						404,
					);
				const isSuper = user.role === Role.SUPER_ADMIN;
				const isOwnerAdmin =
					isSuper ||
					borrowing.asset.companyId === user.companyId;
				const isBorrowerAdmin =
					isSuper ||
					borrowing.borrower.companyId === user.companyId;
				// Pemilik aset menyetujui dan menerima pengembalian; Admin PT peminjam memberi ACC akhir.
				// Pembatalan boleh oleh keduanya (Admin peminjam hanya untuk permintaan karyawannya).
				const allowed =
					parsed.data.action === "CONFIRM"
						? isBorrowerAdmin
						: parsed.data.action === "REJECT"
							? isOwnerAdmin ||
								(isBorrowerAdmin &&
									(borrowing.requestId !== null ||
										borrowing.status ===
											BorrowStatus.OWNER_APPROVED))
							: isOwnerAdmin;
				if (!allowed)
					throw new ActionError(
						"Anda tidak berwenang atas tindakan ini.",
						403,
					);

				await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "id" = ${borrowing.assetId} FOR UPDATE`;
				const fresh = await tx.borrowing.findUniqueOrThrow({
					where: { id },
					include: { asset: true, borrower: true },
				});
				if (
					parsed.data.action === "APPROVE" ||
					parsed.data.action === "CONFIRM"
				) {
					const expected =
						parsed.data.action === "APPROVE"
							? BorrowStatus.PENDING
							: BorrowStatus.OWNER_APPROVED;
					if (fresh.status !== expected)
						throw new ActionError(
							"Pengajuan ini sudah diproses.",
							409,
						);
					if (fresh.asset.status !== AssetStatus.AVAILABLE)
						throw new ActionError(
							"Aset tidak lagi tersedia.",
							409,
						);

					// Permintaan karyawan untuk aset PT lain: setelah pemilik setuju, masih menunggu ACC PT peminjam.
					if (
						parsed.data.action === "APPROVE" &&
						fresh.requestId &&
						fresh.borrower.companyId !==
							fresh.asset.companyId
					) {
						const reserved = await tx.borrowing.update({
							where: { id },
							data: {
								status: BorrowStatus.OWNER_APPROVED,
								approverId: user.id,
							},
						});
						await tx.assetHistory.create({
							data: {
								assetId: fresh.assetId,
								actorId: user.id,
								action: AssetAction.BORROW_APPROVED,
								oldStatus: AssetStatus.AVAILABLE,
								newStatus: AssetStatus.AVAILABLE,
								notes: "Disetujui pemilik aset, menunggu ACC PT peminjam",
							},
						});
						return reserved;
					}
					if (!fresh.borrower.active)
						throw new ActionError(
							"Akun peminjam sudah tidak aktif.",
							409,
						);

					const updated = await tx.borrowing.update({
						where: { id },
						data: {
							status: BorrowStatus.APPROVED,
							approverId: user.id,
							approvedAt: new Date(),
						},
					});
					await tx.asset.update({
						where: { id: fresh.assetId },
						data: { status: AssetStatus.BORROWED },
					});
					await tx.assetHistory.create({
						data: {
							assetId: fresh.assetId,
							actorId: user.id,
							action: AssetAction.BORROW_APPROVED,
							oldStatus: AssetStatus.AVAILABLE,
							newStatus: AssetStatus.BORROWED,
							notes: `Dipinjamkan kepada ${fresh.borrower.name} sampai ${fresh.dueAt.toLocaleDateString("id-ID")}`,
						},
					});
					return updated;
				}

				if (parsed.data.action === "REJECT") {
					if (
						fresh.status !== BorrowStatus.PENDING &&
						fresh.status !== BorrowStatus.OWNER_APPROVED
					) {
						throw new ActionError(
							"Hanya pengajuan yang menunggu dapat ditolak.",
							409,
						);
					}
					const updated = await tx.borrowing.update({
						where: { id },
						data: {
							status: BorrowStatus.REJECTED,
							approverId: user.id,
							approvedAt: new Date(),
						},
					});
					await tx.assetHistory.create({
						data: {
							assetId: fresh.assetId,
							actorId: user.id,
							action: AssetAction.BORROW_REJECTED,
							oldStatus: fresh.asset.status,
							newStatus: fresh.asset.status,
							notes:
								parsed.data.notes ||
								"Pengajuan ditolak",
						},
					});
					return updated;
				}

				if (
					fresh.status !== BorrowStatus.APPROVED &&
					fresh.status !== BorrowStatus.OVERDUE
				) {
					throw new ActionError(
						"Peminjaman ini tidak dalam status aktif.",
						409,
					);
				}
				const newStatus =
					parsed.data.condition === "AVAILABLE"
						? AssetStatus.AVAILABLE
						: parsed.data.condition === "IN_SERVICE"
							? AssetStatus.IN_SERVICE
							: AssetStatus.DAMAGED;
				const updated = await tx.borrowing.update({
					where: { id },
					data: {
						status: BorrowStatus.RETURNED,
						returnedAt: new Date(),
						returnNotes: parsed.data.notes || null,
					},
				});
				await tx.asset.update({
					where: { id: fresh.assetId },
					data: { status: newStatus },
				});
				await tx.assetHistory.create({
					data: {
						assetId: fresh.assetId,
						actorId: user.id,
						action: AssetAction.BORROW_RETURNED,
						oldStatus: fresh.asset.status,
						newStatus,
						notes:
							parsed.data.notes ||
							`Dikembalikan: ${parsed.data.condition}`,
					},
				});
				return updated;
			},
			{
				isolationLevel:
					Prisma.TransactionIsolationLevel.Serializable,
			},
		);
		return NextResponse.json({ borrowing: result });
	} catch (error) {
		if (error instanceof ActionError)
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

class ActionError extends Error {
	constructor(
		message: string,
		public readonly status: number,
	) {
		super(message);
	}
}
