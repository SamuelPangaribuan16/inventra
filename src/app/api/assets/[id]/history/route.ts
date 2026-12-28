import { AssetStatus, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
			holding: true,
			borrowings: {
				where: {
					borrowerId: user.id,
					status: { in: ["APPROVED", "OVERDUE"] },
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
		asset.holding?.userId !== user.id &&
		asset.borrowings.length === 0
	) {
		return NextResponse.json(
			{ message: "Tidak memiliki akses ke riwayat aset ini." },
			{ status: 403 },
		);
	}
	const history = await prisma.assetHistory.findMany({
		where: { assetId: id },
		include: { actor: { select: { name: true } } },
		orderBy: { createdAt: "desc" },
		take: 100,
	});
	return NextResponse.json({ history });
}
