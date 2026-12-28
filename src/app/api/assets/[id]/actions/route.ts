import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ADMIN_ROLES,
	canReachCompany,
	ensure,
	lockAsset,
	parseBody,
	requireUser,
	route,
	serializable,
} from "@/lib/api";
import type { SessionUser } from "@/lib/auth";

const notes = z.string().trim().max(500).optional();

const actionSchema = z.discriminatedUnion("action", [
	z.object({
		action: z.literal("ASSIGN"),
		userId: z.string().min(1),
		notes,
	}),
	z.object({ action: z.literal("RELEASE"), notes }),
	z.object({ action: z.literal("MARK_AVAILABLE"), notes }),
	z.object({
		action: z.literal("SET_STATUS"),
		status: z.enum(["IN_SERVICE", "DAMAGED", "RETIRED"]),
		notes,
	}),
]);

type Input = z.infer<typeof actionSchema>;
type Tx = Prisma.TransactionClient;
type Step = {
	status: AssetStatus;
	action: AssetAction;
	note: string | null;
};

function findAsset(tx: Tx, id: string) {
	return tx.asset.findUnique({
		where: { id },
		include: { holding: { include: { user: true } } },
	});
}

type Current = NonNullable<Awaited<ReturnType<typeof findAsset>>>;

async function endHolding(tx: Tx, assetId: string) {
	await tx.assetHolding.update({
		where: { assetId },
		data: { endedAt: new Date() },
	});
	await tx.assetHolding.delete({ where: { assetId } });
}

async function findHolder(tx: Tx, userId: string, companyId: string) {
	const target = await tx.user.findUnique({ where: { id: userId } });
	const outsiders: Role[] = [Role.MANAGEMENT, Role.SUPER_ADMIN];
	ensure(
		target &&
			target.companyId === companyId &&
			!outsiders.includes(target.role),
		400,
		"Pemegang harus pengguna dari PT pemilik aset.",
	);
	return target;
}

async function assign(
	tx: Tx,
	current: Current,
	userId: string,
): Promise<Step> {
	ensure(
		current.status === AssetStatus.AVAILABLE,
		409,
		"Hanya aset tersedia yang dapat diserahkan.",
	);
	const reserved = await tx.borrowing.findFirst({
		where: { assetId: current.id, status: "OWNER_APPROVED" },
	});
	ensure(
		!reserved,
		409,
		"Aset sudah disetujui untuk dipinjamkan. " +
			"Batalkan dulu di menu Peminjaman.",
	);
	const target = await findHolder(tx, userId, current.companyId);
	await tx.assetHolding.create({
		data: { assetId: current.id, userId: target.id },
	});
	return {
		status: AssetStatus.ASSIGNED,
		action: AssetAction.ASSIGNED,
		note: `Diserahkan kepada ${target.name}`,
	};
}

async function release(tx: Tx, current: Current): Promise<Step> {
	ensure(
		current.status === AssetStatus.ASSIGNED && current.holding,
		409,
		"Aset ini tidak sedang diserahkan tetap.",
	);
	await endHolding(tx, current.id);
	const holder = current.holding.user.name;
	return {
		status: AssetStatus.AVAILABLE,
		action: AssetAction.RETURNED,
		note: `Dikembalikan oleh ${holder}`,
	};
}

function markAvailable(current: Current): Step {
	const repairable: AssetStatus[] = [
		AssetStatus.IN_SERVICE,
		AssetStatus.DAMAGED,
	];
	ensure(
		repairable.includes(current.status),
		409,
		"Hanya aset servis atau rusak yang dapat ditandai tersedia.",
	);
	return {
		status: AssetStatus.AVAILABLE,
		action: AssetAction.RETURNED,
		note: "Aset selesai diperbaiki dan tersedia kembali",
	};
}

const STATUS_ACTIONS = {
	DAMAGED: AssetAction.DAMAGED,
	IN_SERVICE: AssetAction.SERVICED,
	RETIRED: AssetAction.RETIRED,
};

async function setStatus(
	tx: Tx,
	current: Current,
	status: keyof typeof STATUS_ACTIONS,
): Promise<Step> {
	ensure(
		current.status !== AssetStatus.BORROWED,
		409,
		"Peminjaman aktif harus diselesaikan " +
			"melalui alur pengembalian.",
	);
	if (current.holding) await endHolding(tx, current.id);
	return { status, action: STATUS_ACTIONS[status], note: null };
}

async function applyAction(tx: Tx, current: Current, input: Input) {
	switch (input.action) {
	case "ASSIGN":
		return assign(tx, current, input.userId);
	case "RELEASE":
		return release(tx, current);
	case "MARK_AVAILABLE":
		return markAvailable(current);
	default:
		return setStatus(tx, current, input.status);
	}
}

async function runAction(user: SessionUser, id: string, input: Input) {
	return serializable(async(tx) => {
		await lockAsset(tx, id);
		const current = await findAsset(tx, id);
		ensure(current, 404, "Aset tidak ditemukan.");
		ensure(
			canReachCompany(user, current.companyId),
			403,
			"Admin PT hanya dapat mengelola aset PT-nya.",
		);
		const step = await applyAction(tx, current, input);
		const updated = await tx.asset.update({
			where: { id },
			data: { status: step.status },
		});
		await tx.assetHistory.create({
			data: {
				assetId: id,
				actorId: user.id,
				action: step.action,
				oldStatus: current.status,
				newStatus: step.status,
				notes: input.notes || step.note,
			},
		});
		return updated;
	});
}

export const POST = route(
	async(
		request: Request,
		context: { params: Promise<{ id: string }> },
	) => {
		const user = await requireUser();
		ensure(
			ADMIN_ROLES.includes(user.role),
			403,
			"Anda tidak memiliki izin mengubah status aset.",
		);
		const input = await parseBody(
			request,
			actionSchema,
			"Aksi tidak valid.",
		);
		const { id } = await context.params;
		const asset = await runAction(user, id, input);
		return NextResponse.json({ asset });
	},
	{ busy: "Aset sedang diproses. Silakan coba lagi." },
);
