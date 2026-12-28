import { AssetAction, AssetStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const ASSET_CATEGORIES = [
	"Laptop",
	"HP",
	"PC Desktop",
	"Monitor",
	"Printer",
	"Jaringan",
	"Furnitur",
	"Aksesoris",
	"Lainnya",
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

const categoryCodes: Record<AssetCategory, string> = {
	Laptop: "LPT",
	HP: "HPN",
	"PC Desktop": "PCD",
	Monitor: "MON",
	Printer: "PRN",
	Jaringan: "NTW",
	Furnitur: "FUR",
	Aksesoris: "ACS",
	Lainnya: "OTH",
};

export type NewAssetInput = {
	name: string;
	category: AssetCategory;
	serialNumber?: string | null;
	location?: string | null;
	purchaseDate?: string | null;
	purchasePrice?: string | number | null;
	warrantyUntil?: string | null;
	notes?: string | null;
};

/**
 * Membuat satu aset dengan kode otomatis dan mencatat riwayat
 * CREATED.
 */
export async function createAssetForCompany(
	company: { id: string; code: string },
	actorId: string,
	input: NewAssetInput,
) {
	const categoryCode = categoryCodes[input.category] || "OTH";
	return prisma.$transaction(async(tx) => {
		await tx.$queryRaw`
			SELECT "id" FROM "Company"
			WHERE "id" = ${company.id} FOR UPDATE`;
		const count = await tx.asset.count({
			where: {
				companyId: company.id,
				code: {
					startsWith: `${company.code}-${categoryCode}-`,
				},
			},
		});
		const sequence = String(count + 1).padStart(3, "0");
		const code = [company.code, categoryCode, sequence].join("-");
		const created = await tx.asset.create({
			data: {
				code,
				name: input.name,
				category: input.category,
				companyId: company.id,
				serialNumber: input.serialNumber || null,
				location: input.location || null,
				purchaseDate: input.purchaseDate
					? new Date(input.purchaseDate)
					: null,
				purchasePrice:
					input.purchasePrice !== undefined &&
					input.purchasePrice !== null &&
					input.purchasePrice !== ""
						? new Prisma.Decimal(
							String(input.purchasePrice),
						)
						: null,
				warrantyUntil: input.warrantyUntil
					? new Date(input.warrantyUntil)
					: null,
				notes: input.notes || null,
			},
		});
		await tx.assetHistory.create({
			data: {
				assetId: created.id,
				actorId,
				action: AssetAction.CREATED,
				newStatus: AssetStatus.AVAILABLE,
				notes: "Aset ditambahkan",
			},
		});
		return created;
	});
}
