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
import { OPEN_BORROW_STATUSES } from "@/lib/borrowing";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
	assetId: z.string().min(1),
	dueAt: z.string().datetime(),
	purpose: z.string().trim().max(500).optional(),
});

export async function GET() {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);

	const where: Prisma.BorrowingWhereInput =
		user.role === Role.SUPER_ADMIN || user.role === Role.MANAGEMENT
			? {}
			: user.role === Role.EMPLOYEE
				? { borrowerId: user.id }
				: {
					// Admin PT melihat pinjaman atas aset PT-nya dan pinjaman yang diajukan orang PT-nya ke PT lain.
					OR: [
						{
							asset: {
								companyId:
										user.companyId ?? "__none__",
							},
						},
						{
							borrower: {
								companyId:
										user.companyId ?? "__none__",
							},
						},
					],
				};

	const borrowings = await prisma.borrowing.findMany({
		where,
		include: {
			// Hanya data pengenal: peminjam dari PT lain tidak boleh melihat harga, serial, atau catatan aset.
			asset: {
				select: {
					id: true,
					code: true,
					name: true,
					companyId: true,
					company: { select: { name: true } },
				},
			},
			borrower: {
				select: {
					id: true,
					name: true,
					email: true,
					companyId: true,
					company: { select: { name: true } },
				},
			},
			approver: { select: { name: true } },
		},
		orderBy: [{ status: "asc" }, { dueAt: "asc" }],
	});
	const now = new Date();
	return NextResponse.json({
		borrowings: borrowings.map((borrowing) => {
			const status =
				borrowing.status === BorrowStatus.APPROVED &&
				borrowing.dueAt < now
					? BorrowStatus.OVERDUE
					: borrowing.status;
			const isSuper = user.role === Role.SUPER_ADMIN;
			const isOwnerAdmin =
				isSuper ||
				(user.role === Role.ADMIN_PT &&
					borrowing.asset.companyId === user.companyId);
			const isBorrowerAdmin =
				isSuper ||
				(user.role === Role.ADMIN_PT &&
					borrowing.borrower.companyId === user.companyId);
			const fromRequest = borrowing.requestId !== null;
			return {
				...borrowing,
				status,
				crossCompany:
					borrowing.borrower.companyId !==
					borrowing.asset.companyId,
				// Persetujuan dan pengembalian oleh pemilik aset; ACC akhir oleh Admin PT peminjam.
				canDecide:
					status === BorrowStatus.PENDING && isOwnerAdmin,
				canConfirm:
					status === BorrowStatus.OWNER_APPROVED &&
					isBorrowerAdmin,
				canCancel:
					(status === BorrowStatus.OWNER_APPROVED &&
						(isOwnerAdmin || isBorrowerAdmin)) ||
					(status === BorrowStatus.PENDING &&
						fromRequest &&
						isBorrowerAdmin &&
						!isOwnerAdmin),
				canReturn:
					(status === BorrowStatus.APPROVED ||
						status === BorrowStatus.OVERDUE) &&
					isOwnerAdmin,
			};
		}),
	});
}

export async function POST(request: Request) {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role === Role.MANAGEMENT) {
		return NextResponse.json(
			{ message: "Manajemen hanya memiliki akses baca." },
			{ status: 403 },
		);
	}

	const parsed = requestSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success) {
		return NextResponse.json(
			{
				message: "Data peminjaman tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	}
	const dueAt = new Date(parsed.data.dueAt);
	if (dueAt <= new Date()) {
		return NextResponse.json(
			{ message: "Tanggal kembali harus di masa mendatang." },
			{ status: 400 },
		);
	}

	try {
		const borrowing = await prisma.$transaction(
			async(tx) => {
				await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "id" = ${parsed.data.assetId} FOR UPDATE`;
				const asset = await tx.asset.findUnique({
					where: { id: parsed.data.assetId },
					include: { company: true },
				});
				if (!asset)
					throw new RequestError(
						"Aset tidak ditemukan.",
						404,
					);
				if (user.role !== Role.SUPER_ADMIN && !user.companyId) {
					throw new RequestError(
						"Akun Anda belum terhubung ke PT.",
						403,
					);
				}
				if (
					user.role === Role.EMPLOYEE &&
					asset.companyId !== user.companyId
				) {
					throw new RequestError(
						"Peminjaman ke PT lain hanya dapat diajukan Admin PT.",
						403,
					);
				}
				if (!asset.company.active)
					throw new RequestError(
						"PT pemilik aset tidak aktif.",
						409,
					);
				if (asset.status !== AssetStatus.AVAILABLE) {
					throw new RequestError(
						"Hanya aset tersedia yang dapat dipinjam.",
						409,
					);
				}
				const pending = await tx.borrowing.findFirst({
					where: {
						assetId: asset.id,
						status: { in: OPEN_BORROW_STATUSES },
					},
				});
				if (pending)
					throw new RequestError(
						"Aset sudah memiliki pengajuan yang menunggu keputusan.",
						409,
					);

				const created = await tx.borrowing.create({
					data: {
						assetId: asset.id,
						borrowerId: user.id,
						dueAt,
						purpose: parsed.data.purpose || null,
					},
				});
				await tx.assetHistory.create({
					data: {
						assetId: asset.id,
						actorId: user.id,
						action: AssetAction.BORROW_REQUESTED,
						oldStatus: asset.status,
						newStatus: asset.status,
						notes:
							parsed.data.purpose ||
							"Pengajuan peminjaman dibuat",
					},
				});
				return created;
			},
			{
				isolationLevel:
					Prisma.TransactionIsolationLevel.Serializable,
			},
		);
		return NextResponse.json({ borrowing }, { status: 201 });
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
				{ message: "Aset sedang diproses. Silakan coba lagi." },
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
