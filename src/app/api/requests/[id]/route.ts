import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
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
import {
	ACTIVE_REQUEST_STATUSES,
	OPEN_BORROW_STATUSES,
} from "@/lib/borrowing";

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

type Input = z.infer<typeof actionSchema>;
type Tx = Prisma.TransactionClient;

async function findRequest(tx: Tx, id: string) {
	await tx.$queryRaw`
		SELECT "id" FROM "AssetRequest" WHERE "id" = ${id} FOR UPDATE`;
	const item = await tx.assetRequest.findUnique({
		where: { id },
		include: {
			requester: true,
			borrowings: {
				where: { status: { in: ACTIVE_REQUEST_STATUSES } },
			},
		},
	});
	ensure(item, 404, "Permintaan tidak ditemukan.");
	return item;
}

type Item = Awaited<ReturnType<typeof findRequest>>;

async function close(
	tx: Tx,
	user: SessionUser,
	item: Item,
	reason: string | undefined,
) {
	const own = item.requesterId === user.id;
	const fallback = own ? "Dibatalkan pemohon" : "Ditolak Admin PT";
	await tx.assetRequest.update({
		where: { id: item.id },
		data: { closedAt: new Date(), closeReason: reason || fallback },
	});
}

async function findAvailable(tx: Tx, assetId: string) {
	await lockAsset(tx, assetId);
	const asset = await tx.asset.findUnique({
		where: { id: assetId },
		include: {
			company: true,
			borrowings: {
				where: { status: { in: OPEN_BORROW_STATUSES } },
			},
		},
	});
	ensure(asset, 404, "Aset tidak ditemukan.");
	ensure(asset.company.active, 409, "PT pemilik aset tidak aktif.");
	const free =
		asset.status === AssetStatus.AVAILABLE &&
		asset.borrowings.length === 0;
	ensure(free, 409, "Aset tidak tersedia.");
	return asset;
}

async function source(
	tx: Tx,
	user: SessionUser,
	item: Item,
	assetId: string,
) {
	ensure(
		item.requester.active,
		409,
		"Akun pemohon sudah tidak aktif.",
	);
	ensure(
		item.dueAt > new Date(),
		409,
		"Tenggat permintaan sudah lewat.",
	);
	const asset = await findAvailable(tx, assetId);
	// Aset PT sendiri tidak perlu persetujuan PT lain.
	const ownAsset = asset.companyId === item.requester.companyId;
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
	const who = item.requester.name;
	await tx.assetHistory.create({
		data: {
			assetId: asset.id,
			actorId: user.id,
			action: AssetAction.BORROW_REQUESTED,
			oldStatus: asset.status,
			newStatus: asset.status,
			notes: `Diajukan untuk ${who}: ${item.purpose}`,
		},
	});
}

function ensureMayAct(user: SessionUser, item: Item, input: Input) {
	const own =
		input.action === "CLOSE" && item.requesterId === user.id;
	ensure(
		own || isAdminOf(user, item.requester.companyId),
		403,
		"Anda tidak berwenang atas permintaan ini.",
	);
	ensure(
		!item.closedAt && item.borrowings.length === 0,
		409,
		"Permintaan ini sudah diproses.",
	);
}

function handle(user: SessionUser, id: string, input: Input) {
	return serializable(async(tx) => {
		const item = await findRequest(tx, id);
		ensureMayAct(user, item, input);
		if (input.action === "CLOSE") {
			return close(tx, user, item, input.reason);
		}
		return source(tx, user, item, input.assetId);
	});
}

export const PATCH = route(
	async(
		request: Request,
		context: { params: Promise<{ id: string }> },
	) => {
		const user = await requireUser();
		ensure(
			user.role !== Role.MANAGEMENT,
			403,
			"Manajemen hanya memiliki akses baca.",
		);
		const input = await parseBody(
			request,
			actionSchema,
			"Aksi tidak valid.",
			false,
		);
		const { id } = await context.params;
		await handle(user, id, input);
		return NextResponse.json({ ok: true });
	},
	{ busy: "Data sedang diproses. Silakan coba lagi." },
);
