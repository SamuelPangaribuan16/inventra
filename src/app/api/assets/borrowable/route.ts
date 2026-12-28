import { AssetStatus, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { OPEN_BORROW_STATUSES } from "@/lib/borrowing";
import { prisma } from "@/lib/prisma";

/**
 * Aset yang bisa diajukan untuk dipinjam: semua PT aktif untuk Admin
 * PT dan Super Admin,
 * hanya PT sendiri untuk Karyawan.
 * Sengaja hanya memuat data pengenal: harga, serial, catatan, dan
 * pemegang tidak boleh bocor antar-PT.
 */
export async function GET() {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role === Role.MANAGEMENT) {
		return NextResponse.json(
			{ message: "Manajemen hanya memiliki akses baca." },
			{ status: 403 },
		);
	}

	const assets = await prisma.asset.findMany({
		where: {
			...(user.role === Role.EMPLOYEE
				? { companyId: user.companyId ?? "__none__" }
				: {}),
			status: AssetStatus.AVAILABLE,
			company: { active: true },
			borrowings: {
				none: { status: { in: OPEN_BORROW_STATUSES } },
			},
		},
		select: {
			id: true,
			code: true,
			name: true,
			category: true,
			companyId: true,
			company: { select: { name: true } },
		},
		orderBy: [{ company: { name: "asc" } }, { code: "asc" }],
	});
	return NextResponse.json({ assets });
}
