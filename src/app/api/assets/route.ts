import { AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ADMIN_ROLES,
	canReachCompany,
	ensure,
	fail,
	parseBody,
	requireUser,
	route,
} from "@/lib/api";
import {
	ASSET_CATEGORIES,
	createAssetForCompany,
} from "@/lib/asset-create";
import type { SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const priceSchema = z.union([
	z.string().regex(/^\d+(\.\d{1,2})?$/),
	z.number().nonnegative(),
]);

const createAssetSchema = z
	.object({
		companyId: z.string().optional(),
		companyName: z.string().optional(),
		name: z.string().trim().min(1),
		category: z.enum(ASSET_CATEGORIES),
		serialNumber: z.string().trim().optional(),
		location: z.string().trim().optional(),
		purchaseDate: z.iso.date().optional(),
		purchasePrice: priceSchema.optional(),
		warrantyUntil: z.iso.date().optional(),
		notes: z.string().trim().optional(),
	})
	.refine(
		(data) => data.companyId || data.companyName,
		"Perusahaan wajib dipilih.",
	);

type NewAsset = z.infer<typeof createAssetSchema>;

const PRICE_ROLES: Role[] = [
	Role.SUPER_ADMIN,
	Role.MANAGEMENT,
	Role.ADMIN_PT,
];

function parseStatus(value: string | null) {
	if (!value) return undefined;
	const parsed = z.nativeEnum(AssetStatus).safeParse(value);
	ensure(parsed.success, 400, "Filter status tidak valid.");
	return parsed.data;
}

/** PT yang boleh dilihat; Admin PT dan Karyawan selalu PT sendiri. */
function companyScope(user: SessionUser, requested: string | null) {
	ensure(
		!requested || canReachCompany(user, requested),
		403,
		"Tidak memiliki akses ke PT ini.",
	);
	const scoped =
		user.role === Role.ADMIN_PT || user.role === Role.EMPLOYEE;
	return scoped ? user.companyId : requested;
}

function employeeFilter(userId: string): Prisma.AssetWhereInput {
	return {
		OR: [
			{ status: AssetStatus.AVAILABLE },
			{ holding: { userId } },
			{
				borrowings: {
					some: {
						borrowerId: userId,
						status: { in: ["APPROVED", "OVERDUE"] },
					},
				},
			},
		],
	};
}

function searchFilter(search: string): Prisma.AssetWhereInput {
	const match = { contains: search, mode: "insensitive" as const };
	return {
		OR: [{ code: match }, { name: match }, { serialNumber: match }],
	};
}

function assetWhere(user: SessionUser, params: URLSearchParams) {
	const status = parseStatus(params.get("status"));
	const companyId = companyScope(user, params.get("companyId"));
	const search = params.get("search")?.trim();
	const and: Prisma.AssetWhereInput[] = [];
	if (user.role === Role.EMPLOYEE) and.push(employeeFilter(user.id));
	if (search) and.push(searchFilter(search));
	const where: Prisma.AssetWhereInput = { AND: and };
	if (companyId) where.companyId = companyId;
	if (status) where.status = status;
	return where;
}

export const GET = route(async(request: Request) => {
	const user = await requireUser();
	const assets = await prisma.asset.findMany({
		where: assetWhere(user, new URL(request.url).searchParams),
		include: {
			company: true,
			holding: { include: { user: true } },
		},
		orderBy: { createdAt: "desc" },
	});
	const showPrice = PRICE_ROLES.includes(user.role);

	return NextResponse.json({
		assets: assets.map((asset) => ({
			...asset,
			purchasePrice: showPrice ? asset.purchasePrice : null,
			holder: asset.holding?.user.name ?? null,
			holding: undefined,
		})),
	});
});

async function targetCompany(user: SessionUser, data: NewAsset) {
	const company = data.companyId
		? await prisma.company.findUnique({
			where: { id: data.companyId },
		})
		: await prisma.company.findFirst({
			where: { name: data.companyName },
		});
	if (!company?.active) {
		fail(404, "Perusahaan tidak ditemukan atau tidak aktif.");
	}
	ensure(
		user.role !== Role.ADMIN_PT || company.id === user.companyId,
		403,
		"Admin PT hanya dapat menambah aset untuk PT-nya sendiri.",
	);
	return company;
}

async function ensureSerialFree(serialNumber: string | undefined) {
	if (!serialNumber) return;
	const duplicate = await prisma.asset.findFirst({
		where: { serialNumber },
	});
	ensure(!duplicate, 409, "Serial number sudah digunakan aset lain.");
}

export const POST = route(
	async(request: Request) => {
		const user = await requireUser();
		ensure(
			ADMIN_ROLES.includes(user.role),
			403,
			"Anda tidak memiliki izin menambah aset.",
		);
		const data = await parseBody(
			request,
			createAssetSchema,
			"Data aset tidak valid.",
		);
		const company = await targetCompany(user, data);
		await ensureSerialFree(data.serialNumber);
		const asset = await createAssetForCompany(
			company,
			user.id,
			data,
		);
		return NextResponse.json({ asset }, { status: 201 });
	},
	{ duplicate: "Kode aset atau serial number sudah digunakan." },
);
