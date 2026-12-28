import {
	AssetAction,
	AssetStatus,
	BorrowStatus,
	Prisma,
	Role,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ensure,
	isAdminOf,
	lockAsset,
	parseBody,
	requireUser,
	route,
	serializable,
} from "@/lib/api";
import type { SessionUser } from "@/lib/auth";
import { OPEN_BORROW_STATUSES } from "@/lib/borrowing";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
	assetId: z.string().min(1),
	dueAt: z.string().datetime(),
	purpose: z.string().trim().max(500).optional(),
});

type NewBorrowing = z.infer<typeof requestSchema>;

/**
 * Admin PT melihat pinjaman atas aset PT-nya dan pinjaman yang diajukan
 * orang PT-nya ke PT lain.
 */
function visibleTo(user: SessionUser): Prisma.BorrowingWhereInput {
	if (user.role === Role.EMPLOYEE) return { borrowerId: user.id };
	if (user.role !== Role.ADMIN_PT) return {};
	const companyId = user.companyId ?? "__none__";
	return {
		OR: [{ asset: { companyId } }, { borrower: { companyId } }],
	};
}

function findBorrowings(user: SessionUser) {
	return prisma.borrowing.findMany({
		where: visibleTo(user),
		include: {
			// Hanya data pengenal: peminjam dari PT lain tidak boleh
			// melihat harga, serial, atau catatan aset.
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
}

type Row = Awaited<ReturnType<typeof findBorrowings>>[number];
type Sides = { owner: boolean; borrower: boolean };

const RUNNING: BorrowStatus[] = [
	BorrowStatus.APPROVED,
	BorrowStatus.OVERDUE,
];

function currentStatus(row: Row, now: Date) {
	const late =
		row.status === BorrowStatus.APPROVED && row.dueAt < now;
	return late ? BorrowStatus.OVERDUE : row.status;
}

function canCancel(row: Row, status: BorrowStatus, sides: Sides) {
	if (status === BorrowStatus.OWNER_APPROVED) {
		return sides.owner || sides.borrower;
	}
	if (status !== BorrowStatus.PENDING || !row.requestId) return false;
	return sides.borrower && !sides.owner;
}

/** Pemilik aset menyetujui dan menerima; Admin peminjam memberi ACC. */
function present(user: SessionUser, row: Row, now: Date) {
	const status = currentStatus(row, now);
	const sides = {
		owner: isAdminOf(user, row.asset.companyId),
		borrower: isAdminOf(user, row.borrower.companyId),
	};
	return {
		...row,
		status,
		crossCompany: row.borrower.companyId !== row.asset.companyId,
		canDecide: status === BorrowStatus.PENDING && sides.owner,
		canConfirm:
			status === BorrowStatus.OWNER_APPROVED && sides.borrower,
		canCancel: canCancel(row, status, sides),
		canReturn: RUNNING.includes(status) && sides.owner,
	};
}

export const GET = route(async() => {
	const user = await requireUser();
	const rows = await findBorrowings(user);
	const now = new Date();
	return NextResponse.json({
		borrowings: rows.map((row) => present(user, row, now)),
	});
});

async function findBorrowable(
	tx: Prisma.TransactionClient,
	user: SessionUser,
	assetId: string,
) {
	await lockAsset(tx, assetId);
	const asset = await tx.asset.findUnique({
		where: { id: assetId },
		include: { company: true },
	});
	ensure(asset, 404, "Aset tidak ditemukan.");
	ensure(
		user.role === Role.SUPER_ADMIN || user.companyId,
		403,
		"Akun Anda belum terhubung ke PT.",
	);
	ensure(
		user.role !== Role.EMPLOYEE ||
			asset.companyId === user.companyId,
		403,
		"Peminjaman ke PT lain hanya dapat diajukan Admin PT.",
	);
	ensure(asset.company.active, 409, "PT pemilik aset tidak aktif.");
	ensure(
		asset.status === AssetStatus.AVAILABLE,
		409,
		"Hanya aset tersedia yang dapat dipinjam.",
	);
	const pending = await tx.borrowing.findFirst({
		where: { assetId, status: { in: OPEN_BORROW_STATUSES } },
	});
	ensure(
		!pending,
		409,
		"Aset sudah memiliki pengajuan yang menunggu keputusan.",
	);
	return asset;
}

function createBorrowing(user: SessionUser, data: NewBorrowing) {
	return serializable(async(tx) => {
		const asset = await findBorrowable(tx, user, data.assetId);
		const created = await tx.borrowing.create({
			data: {
				assetId: asset.id,
				borrowerId: user.id,
				dueAt: new Date(data.dueAt),
				purpose: data.purpose || null,
			},
		});
		await tx.assetHistory.create({
			data: {
				assetId: asset.id,
				actorId: user.id,
				action: AssetAction.BORROW_REQUESTED,
				oldStatus: asset.status,
				newStatus: asset.status,
				notes: data.purpose || "Pengajuan peminjaman dibuat",
			},
		});
		return created;
	});
}

export const POST = route(
	async(request: Request) => {
		const user = await requireUser();
		ensure(
			user.role !== Role.MANAGEMENT,
			403,
			"Manajemen hanya memiliki akses baca.",
		);
		const data = await parseBody(
			request,
			requestSchema,
			"Data peminjaman tidak valid.",
		);
		ensure(
			new Date(data.dueAt) > new Date(),
			400,
			"Tanggal kembali harus di masa mendatang.",
		);
		const borrowing = await createBorrowing(user, data);
		return NextResponse.json({ borrowing }, { status: 201 });
	},
	{ busy: "Aset sedang diproses. Silakan coba lagi." },
);
