import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ensure,
	isAdminOf,
	parseBody,
	requireUser,
	route,
} from "@/lib/api";
import { ASSET_CATEGORIES } from "@/lib/asset-create";
import type { SessionUser } from "@/lib/auth";
import { ACTIVE_REQUEST_STATUSES } from "@/lib/borrowing";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
	category: z.enum(ASSET_CATEGORIES),
	purpose: z.string().trim().min(1).max(500),
	dueAt: z.string().datetime(),
});

function visibleTo(user: SessionUser): Prisma.AssetRequestWhereInput {
	if (user.role === Role.EMPLOYEE) return { requesterId: user.id };
	if (user.role !== Role.ADMIN_PT) return {};
	return { requester: { companyId: user.companyId ?? "__none__" } };
}

function findRequests(user: SessionUser) {
	return prisma.assetRequest.findMany({
		where: visibleTo(user),
		include: {
			requester: {
				select: {
					name: true,
					companyId: true,
					company: { select: { name: true } },
				},
			},
			borrowings: {
				orderBy: { createdAt: "desc" },
				take: 1,
				select: {
					status: true,
					asset: {
						select: {
							code: true,
							name: true,
							company: { select: { name: true } },
						},
					},
				},
			},
		},
		orderBy: { createdAt: "desc" },
	});
}

type Row = Awaited<ReturnType<typeof findRequests>>[number];

/** Terbuka = belum ada aset diproses (termasuk bila pernah ditolak). */
function present(user: SessionUser, { borrowings, ...item }: Row) {
	const latest = borrowings[0] ?? null;
	const active =
		latest !== null &&
		ACTIVE_REQUEST_STATUSES.includes(latest.status);
	const open = !item.closedAt && !active;
	const admin = isAdminOf(user, item.requester.companyId);
	const own = item.requesterId === user.id;
	return {
		...item,
		latest,
		open,
		canSource: open && admin,
		canClose: open && (own || admin),
	};
}

export const GET = route(async() => {
	const user = await requireUser();
	const rows = await findRequests(user);
	return NextResponse.json({
		requests: rows.map((row) => present(user, row)),
	});
});

export const POST = route(async(request: Request) => {
	const user = await requireUser();
	ensure(
		user.role === Role.EMPLOYEE && user.companyId,
		403,
		"Permintaan barang hanya untuk Karyawan.",
	);
	const data = await parseBody(
		request,
		createSchema,
		"Data permintaan tidak valid.",
		false,
	);
	const dueAt = new Date(data.dueAt);
	ensure(
		dueAt > new Date(),
		400,
		"Tanggal kembali harus di masa mendatang.",
	);
	const created = await prisma.assetRequest.create({
		data: {
			requesterId: user.id,
			category: data.category,
			purpose: data.purpose,
			dueAt,
		},
	});
	return NextResponse.json({ request: created }, { status: 201 });
});
