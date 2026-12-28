import {
	AssetAction,
	AssetStatus,
	BorrowStatus,
	Prisma,
} from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ADMIN_ROLES,
	ensure,
	isAdminOf,
	lockAsset,
	parseBody,
	requireUser,
	route,
	serializable,
} from "@/lib/api";
import type { SessionUser } from "@/lib/auth";

const notes = z.string().trim().max(500).optional();

const decisionSchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("APPROVE") }),
	z.object({ action: z.literal("CONFIRM") }),
	z.object({ action: z.literal("REJECT"), notes }),
	z.object({
		action: z.literal("RETURN"),
		condition: z.enum(["AVAILABLE", "IN_SERVICE", "DAMAGED"]),
		notes,
	}),
]);

type Decision = z.infer<typeof decisionSchema>;
type Tx = Prisma.TransactionClient;

async function findBorrowing(tx: Tx, id: string) {
	const borrowing = await tx.borrowing.findUnique({
		where: { id },
		include: { asset: true, borrower: true },
	});
	ensure(borrowing, 404, "Pengajuan tidak ditemukan.");
	return borrowing;
}

type Borrowing = Awaited<ReturnType<typeof findBorrowing>>;

/**
 * Pemilik aset menyetujui dan menerima pengembalian; Admin PT peminjam
 * memberi ACC akhir. Pembatalan boleh oleh keduanya (Admin peminjam
 * hanya
 * untuk permintaan karyawannya).
 */
function isAllowed(
	user: SessionUser,
	action: Decision["action"],
	borrowing: Borrowing,
) {
	const owner = isAdminOf(user, borrowing.asset.companyId);
	const borrower = isAdminOf(user, borrowing.borrower.companyId);
	if (action === "CONFIRM") return borrower;
	if (action !== "REJECT" || owner) return owner;
	const cancellable =
		borrowing.requestId !== null ||
		borrowing.status === BorrowStatus.OWNER_APPROVED;
	return borrower && cancellable;
}

function record(
	tx: Tx,
	user: SessionUser,
	borrowing: Borrowing,
	entry: {
		action: AssetAction;
		newStatus: AssetStatus;
		notes: string;
	},
) {
	return tx.assetHistory.create({
		data: {
			assetId: borrowing.assetId,
			actorId: user.id,
			oldStatus: borrowing.asset.status,
			...entry,
		},
	});
}

/** Pemilik setuju, tetapi PT peminjam belum memberi ACC. */
async function reserve(tx: Tx, user: SessionUser, item: Borrowing) {
	const reserved = await tx.borrowing.update({
		where: { id: item.id },
		data: {
			status: BorrowStatus.OWNER_APPROVED,
			approverId: user.id,
		},
	});
	await record(tx, user, item, {
		action: AssetAction.BORROW_APPROVED,
		newStatus: AssetStatus.AVAILABLE,
		notes: "Disetujui pemilik aset, menunggu ACC PT peminjam",
	});
	return reserved;
}

async function lend(tx: Tx, user: SessionUser, item: Borrowing) {
	ensure(
		item.borrower.active,
		409,
		"Akun peminjam sudah tidak aktif.",
	);
	const updated = await tx.borrowing.update({
		where: { id: item.id },
		data: {
			status: BorrowStatus.APPROVED,
			approverId: user.id,
			approvedAt: new Date(),
		},
	});
	await tx.asset.update({
		where: { id: item.assetId },
		data: { status: AssetStatus.BORROWED },
	});
	const due = item.dueAt.toLocaleDateString("id-ID");
	await record(tx, user, item, {
		action: AssetAction.BORROW_APPROVED,
		newStatus: AssetStatus.BORROWED,
		notes: `Dipinjamkan kepada ${item.borrower.name} sampai ${due}`,
	});
	return updated;
}

function approve(
	tx: Tx,
	user: SessionUser,
	item: Borrowing,
	action: "APPROVE" | "CONFIRM",
) {
	const approving = action === "APPROVE";
	const expected = approving
		? BorrowStatus.PENDING
		: BorrowStatus.OWNER_APPROVED;
	ensure(
		item.status === expected,
		409,
		"Pengajuan ini sudah diproses.",
	);
	ensure(
		item.asset.status === AssetStatus.AVAILABLE,
		409,
		"Aset tidak lagi tersedia.",
	);
	const needsConfirm =
		approving &&
		item.requestId &&
		item.borrower.companyId !== item.asset.companyId;
	return needsConfirm
		? reserve(tx, user, item)
		: lend(tx, user, item);
}

async function reject(
	tx: Tx,
	user: SessionUser,
	item: Borrowing,
	reason: string | undefined,
) {
	const waiting: BorrowStatus[] = [
		BorrowStatus.PENDING,
		BorrowStatus.OWNER_APPROVED,
	];
	ensure(
		waiting.includes(item.status),
		409,
		"Hanya pengajuan yang menunggu dapat ditolak.",
	);
	const updated = await tx.borrowing.update({
		where: { id: item.id },
		data: {
			status: BorrowStatus.REJECTED,
			approverId: user.id,
			approvedAt: new Date(),
		},
	});
	await record(tx, user, item, {
		action: AssetAction.BORROW_REJECTED,
		newStatus: item.asset.status,
		notes: reason || "Pengajuan ditolak",
	});
	return updated;
}

async function giveBack(
	tx: Tx,
	user: SessionUser,
	item: Borrowing,
	input: Extract<Decision, { action: "RETURN" }>,
) {
	const running: BorrowStatus[] = [
		BorrowStatus.APPROVED,
		BorrowStatus.OVERDUE,
	];
	ensure(
		running.includes(item.status),
		409,
		"Peminjaman ini tidak dalam status aktif.",
	);
	const updated = await tx.borrowing.update({
		where: { id: item.id },
		data: {
			status: BorrowStatus.RETURNED,
			returnedAt: new Date(),
			returnNotes: input.notes || null,
		},
	});
	await tx.asset.update({
		where: { id: item.assetId },
		data: { status: input.condition },
	});
	await record(tx, user, item, {
		action: AssetAction.BORROW_RETURNED,
		newStatus: input.condition,
		notes: input.notes || `Dikembalikan: ${input.condition}`,
	});
	return updated;
}

function applyDecision(
	tx: Tx,
	user: SessionUser,
	item: Borrowing,
	input: Decision,
) {
	if (input.action === "REJECT") {
		return reject(tx, user, item, input.notes);
	}
	if (input.action === "RETURN") {
		return giveBack(tx, user, item, input);
	}
	return approve(tx, user, item, input.action);
}

function decide(user: SessionUser, id: string, input: Decision) {
	return serializable(async(tx) => {
		const borrowing = await findBorrowing(tx, id);
		ensure(
			isAllowed(user, input.action, borrowing),
			403,
			"Anda tidak berwenang atas tindakan ini.",
		);
		await lockAsset(tx, borrowing.assetId);
		const fresh = await findBorrowing(tx, id);
		return applyDecision(tx, user, fresh, input);
	});
}

export const PATCH = route(
	async(
		request: Request,
		context: { params: Promise<{ id: string }> },
	) => {
		const user = await requireUser();
		const input = await parseBody(
			request,
			decisionSchema,
			"Aksi peminjaman tidak valid.",
		);
		ensure(
			ADMIN_ROLES.includes(user.role),
			403,
			"Anda tidak memiliki izin memutuskan peminjaman.",
		);
		const { id } = await context.params;
		const borrowing = await decide(user, id, input);
		return NextResponse.json({ borrowing });
	},
	{ busy: "Data sedang diproses. Silakan coba lagi." },
);
