import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ASSET_CATEGORIES } from "@/lib/asset-create";
import { getSession } from "@/lib/auth";
import { ACTIVE_REQUEST_STATUSES } from "@/lib/borrowing";
import { prisma } from "@/lib/prisma";

const createSchema = z.object({
	category: z.enum(ASSET_CATEGORIES),
	purpose: z.string().trim().min(1).max(500),
	dueAt: z.string().datetime(),
});

export async function GET() {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);

	const where: Prisma.AssetRequestWhereInput =
		user.role === Role.SUPER_ADMIN || user.role === Role.MANAGEMENT
			? {}
			: user.role === Role.EMPLOYEE
				? { requesterId: user.id }
				: {
					requester: {
						companyId: user.companyId ?? "__none__",
					},
				};

	const requests = await prisma.assetRequest.findMany({
		where,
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

	return NextResponse.json({
		requests: requests.map(({ borrowings, ...item }) => {
			const latest = borrowings[0] ?? null;
			const active =
				latest !== null &&
				ACTIVE_REQUEST_STATUSES.includes(latest.status);
			const open = !item.closedAt && !active;
			return {
				...item,
				latest,
				// Terbuka = belum ada aset yang diproses (termasuk bila pengajuan sebelumnya ditolak).
				open,
				canSource:
					open &&
					(user.role === Role.SUPER_ADMIN ||
						(user.role === Role.ADMIN_PT &&
							item.requester.companyId ===
								user.companyId)),
				canClose:
					open &&
					(item.requesterId === user.id ||
						user.role === Role.SUPER_ADMIN ||
						(user.role === Role.ADMIN_PT &&
							item.requester.companyId ===
								user.companyId)),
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
	if (user.role !== Role.EMPLOYEE || !user.companyId) {
		return NextResponse.json(
			{ message: "Permintaan barang hanya untuk Karyawan." },
			{ status: 403 },
		);
	}
	const parsed = createSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{ message: "Data permintaan tidak valid." },
			{ status: 400 },
		);
	const dueAt = new Date(parsed.data.dueAt);
	if (dueAt <= new Date())
		return NextResponse.json(
			{ message: "Tanggal kembali harus di masa mendatang." },
			{ status: 400 },
		);

	const created = await prisma.assetRequest.create({
		data: {
			requesterId: user.id,
			category: parsed.data.category,
			purpose: parsed.data.purpose,
			dueAt,
		},
	});
	return NextResponse.json({ request: created }, { status: 201 });
}
