import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ASSET_CATEGORIES,
	createAssetForCompany,
} from "@/lib/asset-create";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const MAX_ROWS = 500;

const rowSchema = z.object({
	companyCode: z.string().trim().min(1),
	name: z.string().trim().min(1).max(200),
	category: z.enum(ASSET_CATEGORIES),
	serialNumber: z.string().trim().max(120).optional(),
	location: z.string().trim().max(200).optional(),
	purchaseDate: z.iso.date().optional(),
	purchasePrice: z
		.union([
			z.string().regex(/^\d+(\.\d{1,2})?$/),
			z.number().nonnegative(),
		])
		.optional(),
	warrantyUntil: z.iso.date().optional(),
	notes: z.string().trim().max(1000).optional(),
});

const bodySchema = z.object({
	rows: z.array(z.unknown()).min(1).max(MAX_ROWS),
});

export async function POST(request: Request) {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role !== Role.SUPER_ADMIN && user.role !== Role.ADMIN_PT) {
		return NextResponse.json(
			{ message: "Anda tidak memiliki izin mengimpor aset." },
			{ status: 403 },
		);
	}
	const body = bodySchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!body.success) {
		return NextResponse.json(
			{ message: `Kirim 1 sampai ${MAX_ROWS} baris data.` },
			{ status: 400 },
		);
	}

	const companies = await prisma.company.findMany({
		where: { active: true },
	});
	const byCode = new Map(
		companies.map((company) => [
			company.code.toUpperCase(),
			company,
		]),
	);
	const seenSerials = new Set<string>();

	const created: string[] = [];
	const errors: { row: number; message: string }[] = [];

	for (const [index, raw] of body.data.rows.entries()) {
		const rowNumber = index + 1;
		const parsed = rowSchema.safeParse(raw);
		if (!parsed.success) {
			const issue = parsed.error.issues[0];
			errors.push({
				row: rowNumber,
				message: `${issue.path.join(".") || "baris"}: ${issue.message}`,
			});
			continue;
		}
		const company = byCode.get(
			parsed.data.companyCode.toUpperCase(),
		);
		if (!company) {
			errors.push({
				row: rowNumber,
				message: `Kode PT "${parsed.data.companyCode}" tidak ditemukan atau tidak aktif.`,
			});
			continue;
		}
		if (
			user.role === Role.ADMIN_PT &&
			company.id !== user.companyId
		) {
			errors.push({
				row: rowNumber,
				message:
					"Admin PT hanya dapat mengimpor aset untuk PT-nya sendiri.",
			});
			continue;
		}
		const serial = parsed.data.serialNumber || undefined;
		if (serial) {
			if (seenSerials.has(serial)) {
				errors.push({
					row: rowNumber,
					message: `Serial number "${serial}" muncul dua kali dalam file.`,
				});
				continue;
			}
			const duplicate = await prisma.asset.findFirst({
				where: { serialNumber: serial },
			});
			if (duplicate) {
				errors.push({
					row: rowNumber,
					message: `Serial number "${serial}" sudah digunakan aset lain.`,
				});
				continue;
			}
			seenSerials.add(serial);
		}
		try {
			const asset = await createAssetForCompany(
				company,
				user.id,
				{
					name: parsed.data.name,
					category: parsed.data.category,
					serialNumber: serial,
					location: parsed.data.location,
					purchaseDate: parsed.data.purchaseDate,
					purchasePrice: parsed.data.purchasePrice,
					warrantyUntil: parsed.data.warrantyUntil,
					notes: parsed.data.notes,
				},
			);
			created.push(asset.code);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2002"
			) {
				errors.push({
					row: rowNumber,
					message:
						"Kode aset atau serial number sudah digunakan.",
				});
			} else {
				throw error;
			}
		}
	}

	return NextResponse.json(
		{ createdCount: created.length, errors },
		{ status: errors.length && !created.length ? 422 : 200 },
	);
}
