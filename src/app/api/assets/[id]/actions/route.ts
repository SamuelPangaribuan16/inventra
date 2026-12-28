import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const actionSchema = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("ASSIGN"),
		userId: z.string().min(1),
		notes: z.string().trim().max(500).optional(),
	}),
	z.object({
		action: z.literal("RELEASE"),
		notes: z.string().trim().max(500).optional(),
	}),
	z.object({
		action: z.literal("MARK_AVAILABLE"),
		notes: z.string().trim().max(500).optional(),
	}),
	z.object({
		action: z.literal("SET_STATUS"),
		status: z.enum(["IN_SERVICE", "DAMAGED", "RETIRED"]),
		notes: z.string().trim().max(500).optional(),
	}),
]);

export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
) {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role !== Role.SUPER_ADMIN && user.role !== Role.ADMIN_PT) {
		return NextResponse.json(
			{
				message:
					"Anda tidak memiliki izin mengubah status aset.",
			},
			{ status: 403 },
		);
	}
	const parsed = actionSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{
				message: "Aksi tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	const { id } = await context.params;
	try {
		const asset = await prisma.$transaction(
			async(tx) => {
				await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "id" = ${id} FOR UPDATE`;
				const current = await tx.asset.findUnique({
					where: { id },
					include: { holding: { include: { user: true } } },
				});
				if (!current)
					throw new ActionError("Aset tidak ditemukan.", 404);
				if (
					user.role === Role.ADMIN_PT &&
					current.companyId !== user.companyId
				) {
					throw new ActionError(
						"Admin PT hanya dapat mengelola aset PT-nya.",
						403,
					);
				}

				let nextStatus: AssetStatus;
				let action: AssetAction;
				if (parsed.data.action === "ASSIGN") {
					if (current.status !== AssetStatus.AVAILABLE)
						throw new ActionError(
							"Hanya aset tersedia yang dapat diserahkan.",
							409,
						);
					const reserved = await tx.borrowing.findFirst({
						where: {
							assetId: id,
							status: "OWNER_APPROVED",
						},
					});
					if (reserved)
						throw new ActionError(
							"Aset sudah disetujui untuk dipinjamkan. Batalkan dulu di menu Peminjaman.",
							409,
						);
					const target = await tx.user.findUnique({
						where: { id: parsed.data.userId },
					});
					if (
						!target ||
						target.companyId !== current.companyId ||
						target.role === Role.MANAGEMENT ||
						target.role === Role.SUPER_ADMIN
					) {
						throw new ActionError(
							"Pemegang harus pengguna dari PT pemilik aset.",
							400,
						);
					}
					await tx.assetHolding.create({
						data: { assetId: id, userId: target.id },
					});
					nextStatus = AssetStatus.ASSIGNED;
					action = AssetAction.ASSIGNED;
				} else if (parsed.data.action === "RELEASE") {
					if (
						current.status !== AssetStatus.ASSIGNED ||
						!current.holding
					)
						throw new ActionError(
							"Aset ini tidak sedang diserahkan tetap.",
							409,
						);
					await tx.assetHolding.update({
						where: { assetId: id },
						data: { endedAt: new Date() },
					});
					await tx.assetHolding.delete({
						where: { assetId: id },
					});
					nextStatus = AssetStatus.AVAILABLE;
					action = AssetAction.RETURNED;
				} else if (parsed.data.action === "MARK_AVAILABLE") {
					if (
						current.status !== AssetStatus.IN_SERVICE &&
						current.status !== AssetStatus.DAMAGED
					) {
						throw new ActionError(
							"Hanya aset servis atau rusak yang dapat ditandai tersedia.",
							409,
						);
					}
					nextStatus = AssetStatus.AVAILABLE;
					action = AssetAction.RETURNED;
				} else {
					if (current.status === AssetStatus.BORROWED)
						throw new ActionError(
							"Peminjaman aktif harus diselesaikan melalui alur pengembalian.",
							409,
						);
					if (current.holding) {
						await tx.assetHolding.update({
							where: { assetId: id },
							data: { endedAt: new Date() },
						});
						await tx.assetHolding.delete({
							where: { assetId: id },
						});
					}
					nextStatus = parsed.data.status;
					action =
						nextStatus === AssetStatus.DAMAGED
							? AssetAction.DAMAGED
							: nextStatus === AssetStatus.IN_SERVICE
								? AssetAction.SERVICED
								: AssetAction.RETIRED;
				}
				const updated = await tx.asset.update({
					where: { id },
					data: { status: nextStatus },
				});
				await tx.assetHistory.create({
					data: {
						assetId: id,
						actorId: user.id,
						action,
						oldStatus: current.status,
						newStatus: nextStatus,
						notes:
							parsed.data.notes ||
							(parsed.data.action === "ASSIGN"
								? `Diserahkan kepada ${(await tx.user.findUniqueOrThrow({ where: { id: parsed.data.userId } })).name}`
								: parsed.data.action === "RELEASE"
									? `Dikembalikan oleh ${current.holding?.user.name ?? "pemegang"}`
									: parsed.data.action ===
										  "MARK_AVAILABLE"
										? "Aset selesai diperbaiki dan tersedia kembali"
										: null),
					},
				});
				return updated;
			},
			{
				isolationLevel:
					Prisma.TransactionIsolationLevel.Serializable,
			},
		);
		return NextResponse.json({ asset });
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
				{ message: "Aset sedang diproses. Silakan coba lagi." },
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
