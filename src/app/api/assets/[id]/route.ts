import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ADMIN_ROLES,
	canReachCompany,
	ensure,
	parseBody,
	requireUser,
	route,
} from "@/lib/api";
import { ASSET_CATEGORIES } from "@/lib/asset-create";
import type { SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };

const priceSchema = z.union([
	z.string().regex(/^\d+(\.\d{1,2})?$/),
	z.number().nonnegative(),
	z.null(),
]);
const dateSchema = z.union([z.iso.date(), z.null()]);

const updateSchema = z.object({
	name: z.string().trim().min(1).optional(),
	category: z.enum(ASSET_CATEGORIES).optional(),
	serialNumber: z.string().trim().nullable().optional(),
	location: z.string().trim().nullable().optional(),
	purchaseDate: dateSchema.optional(),
	purchasePrice: priceSchema.optional(),
	warrantyUntil: dateSchema.optional(),
	notes: z.string().trim().nullable().optional(),
});

type Update = z.infer<typeof updateSchema>;

function findDetail(id: string) {
	return prisma.asset.findUnique({
		where: { id },
		include: {
			company: true,
			holding: {
				include: {
					user: {
						select: { id: true, name: true, email: true },
					},
				},
			},
			borrowings: {
				where: { status: { in: ["APPROVED", "OVERDUE"] } },
				include: {
					borrower: { select: { id: true, name: true } },
				},
			},
		},
	});
}

type Detail = NonNullable<Awaited<ReturnType<typeof findDetail>>>;

function employeeCanSee(userId: string, asset: Detail) {
	if (asset.status === AssetStatus.AVAILABLE) return true;
	if (asset.holding?.userId === userId) return true;
	return asset.borrowings.some((item) => item.borrowerId === userId);
}

export const GET = route(
	async(_request: Request, context: Context) => {
		const user = await requireUser();
		const { id } = await context.params;
		const asset = await findDetail(id);
		ensure(asset, 404, "Aset tidak ditemukan.");
		ensure(
			canReachCompany(user, asset.companyId),
			403,
			"Tidak memiliki akses ke PT ini.",
		);
		const isEmployee = user.role === Role.EMPLOYEE;
		ensure(
			!isEmployee || employeeCanSee(user.id, asset),
			403,
			"Tidak memiliki akses ke aset ini.",
		);
		const { purchasePrice, borrowings, ...safeAsset } = asset;
		return NextResponse.json({
			asset: {
				...safeAsset,
				purchasePrice: isEmployee ? null : purchasePrice,
				activeBorrower: borrowings[0]?.borrower ?? null,
			},
		});
	},
);

/** undefined = tidak diubah, null = dikosongkan. */
function toDate(value: string | null | undefined) {
	if (value) return new Date(value);
	return value === null ? null : undefined;
}

function toPrice(value: Update["purchasePrice"]) {
	if (value === null || value === undefined) return value;
	return new Prisma.Decimal(String(value));
}

async function saveAsset(
	user: SessionUser,
	current: { id: string; status: AssetStatus },
	data: Update,
) {
	const { id, status } = current;
	return prisma.$transaction(async(tx) => {
		const result = await tx.asset.update({
			where: { id },
			data: {
				...data,
				purchaseDate: toDate(data.purchaseDate),
				warrantyUntil: toDate(data.warrantyUntil),
				purchasePrice: toPrice(data.purchasePrice),
			},
		});
		await tx.assetHistory.create({
			data: {
				assetId: id,
				actorId: user.id,
				action: AssetAction.UPDATED,
				oldStatus: status,
				newStatus: status,
				notes: "Data aset diperbarui",
			},
		});
		return result;
	});
}

const SERIAL_TAKEN = "Serial number sudah digunakan aset lain.";

async function ensureSerialFree(id: string, data: Update) {
	if (!data.serialNumber) return;
	const duplicate = await prisma.asset.findFirst({
		where: { serialNumber: data.serialNumber, NOT: { id } },
	});
	ensure(!duplicate, 409, SERIAL_TAKEN);
}

export const PATCH = route(
	async(request: Request, context: Context) => {
		const user = await requireUser();
		ensure(
			ADMIN_ROLES.includes(user.role),
			403,
			"Anda tidak memiliki izin mengubah aset.",
		);
		const data = await parseBody(
			request,
			updateSchema,
			"Data aset tidak valid.",
		);
		const { id } = await context.params;
		const asset = await prisma.asset.findUnique({ where: { id } });
		ensure(asset, 404, "Aset tidak ditemukan.");
		ensure(
			canReachCompany(user, asset.companyId),
			403,
			"Admin PT hanya dapat mengubah aset PT-nya.",
		);
		await ensureSerialFree(id, data);
		const updated = await saveAsset(user, asset, data);
		return NextResponse.json({ asset: updated });
	},
	{ duplicate: SERIAL_TAKEN },
);
