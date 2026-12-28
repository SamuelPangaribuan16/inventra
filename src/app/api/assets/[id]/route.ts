import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ASSET_CATEGORIES } from "@/lib/asset-create";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateSchema = z.object({
	name: z.string().trim().min(1).optional(),
	category: z.enum(ASSET_CATEGORIES).optional(),
	serialNumber: z.string().trim().nullable().optional(),
	location: z.string().trim().nullable().optional(),
	purchaseDate: z.union([z.iso.date(), z.null()]).optional(),
	purchasePrice: z
		.union([
			z.string().regex(/^\d+(\.\d{1,2})?$/),
			z.number().nonnegative(),
			z.null(),
		])
		.optional(),
	warrantyUntil: z.union([z.iso.date(), z.null()]).optional(),
	notes: z.string().trim().nullable().optional(),
});

export async function GET(
	_request: Request,
	context: { params: Promise<{ id: string }> },
) {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	const { id } = await context.params;
	const asset = await prisma.asset.findUnique({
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
	if (!asset)
		return NextResponse.json(
			{ message: "Aset tidak ditemukan." },
			{ status: 404 },
		);
	if (
		(user.role === Role.ADMIN_PT || user.role === Role.EMPLOYEE) &&
		asset.companyId !== user.companyId
	) {
		return NextResponse.json(
			{ message: "Tidak memiliki akses ke PT ini." },
			{ status: 403 },
		);
	}
	if (
		user.role === Role.EMPLOYEE &&
		asset.status !== AssetStatus.AVAILABLE &&
		asset.holding?.userId !== user.id &&
		!asset.borrowings.some(
			(borrowing) => borrowing.borrowerId === user.id,
		)
	) {
		return NextResponse.json(
			{ message: "Tidak memiliki akses ke aset ini." },
			{ status: 403 },
		);
	}
	const { purchasePrice, borrowings, ...safeAsset } = asset;
	return NextResponse.json({
		asset: {
			...safeAsset,
			purchasePrice:
				user.role === Role.EMPLOYEE ? null : purchasePrice,
			activeBorrower: borrowings[0]?.borrower ?? null,
		},
	});
}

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
	if (user.role !== Role.SUPER_ADMIN && user.role !== Role.ADMIN_PT) {
		return NextResponse.json(
			{ message: "Anda tidak memiliki izin mengubah aset." },
			{ status: 403 },
		);
	}
	const parsed = updateSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{
				message: "Data aset tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	const { id } = await context.params;
	const asset = await prisma.asset.findUnique({ where: { id } });
	if (!asset)
		return NextResponse.json(
			{ message: "Aset tidak ditemukan." },
			{ status: 404 },
		);
	if (
		user.role === Role.ADMIN_PT &&
		asset.companyId !== user.companyId
	) {
		return NextResponse.json(
			{ message: "Admin PT hanya dapat mengubah aset PT-nya." },
			{ status: 403 },
		);
	}
	if (parsed.data.serialNumber) {
		const duplicate = await prisma.asset.findFirst({
			where: {
				serialNumber: parsed.data.serialNumber,
				NOT: { id },
			},
		});
		if (duplicate)
			return NextResponse.json(
				{ message: "Serial number sudah digunakan aset lain." },
				{ status: 409 },
			);
	}
	try {
		const updated = await prisma.$transaction(async(tx) => {
			const result = await tx.asset.update({
				where: { id },
				data: {
					...parsed.data,
					purchaseDate: parsed.data.purchaseDate
						? new Date(parsed.data.purchaseDate)
						: parsed.data.purchaseDate === null
							? null
							: undefined,
					warrantyUntil: parsed.data.warrantyUntil
						? new Date(parsed.data.warrantyUntil)
						: parsed.data.warrantyUntil === null
							? null
							: undefined,
					purchasePrice:
						parsed.data.purchasePrice === null
							? null
							: parsed.data.purchasePrice === undefined
								? undefined
								: new Prisma.Decimal(
									String(
										parsed.data.purchasePrice,
									),
								),
				},
			});
			await tx.assetHistory.create({
				data: {
					assetId: id,
					actorId: user.id,
					action: AssetAction.UPDATED,
					oldStatus: asset.status,
					newStatus: asset.status,
					notes: "Data aset diperbarui",
				},
			});
			return result;
		});
		return NextResponse.json({ asset: updated });
	} catch (error) {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2002"
		) {
			return NextResponse.json(
				{ message: "Serial number sudah digunakan aset lain." },
				{ status: 409 },
			);
		}
		throw error;
	}
}
