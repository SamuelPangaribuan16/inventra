import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ADMIN_ROLES,
	ApiError,
	ensure,
	fail,
	hasPrismaCode,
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

type ImportContext = {
	user: SessionUser;
	byCode: Map<string, { id: string; code: string }>;
	seenSerials: Set<string>;
};

function parseRow(raw: unknown) {
	const parsed = rowSchema.safeParse(raw);
	if (parsed.success) return parsed.data;
	const issue = parsed.error.issues[0];
	const field = issue.path.join(".") || "baris";
	return fail(422, `${field}: ${issue.message}`);
}

function companyFor(code: string, context: ImportContext) {
	const company = context.byCode.get(code.toUpperCase());
	ensure(
		company,
		422,
		`Kode PT "${code}" tidak ditemukan atau tidak aktif.`,
	);
	const { user } = context;
	ensure(
		user.role !== Role.ADMIN_PT || company.id === user.companyId,
		422,
		"Admin PT hanya dapat mengimpor aset untuk PT-nya sendiri.",
	);
	return company;
}

async function claimSerial(serial: string, context: ImportContext) {
	ensure(
		!context.seenSerials.has(serial),
		422,
		`Serial number "${serial}" muncul dua kali dalam file.`,
	);
	const duplicate = await prisma.asset.findFirst({
		where: { serialNumber: serial },
	});
	ensure(
		!duplicate,
		422,
		`Serial number "${serial}" sudah digunakan aset lain.`,
	);
	context.seenSerials.add(serial);
}

/**
 * Membuat satu aset dari satu baris; melempar ApiError bila ditolak.
 */
async function importRow(raw: unknown, context: ImportContext) {
	const data = parseRow(raw);
	const company = companyFor(data.companyCode, context);
	const serialNumber = data.serialNumber || undefined;
	if (serialNumber) await claimSerial(serialNumber, context);
	const input = { ...data, serialNumber };
	const userId = context.user.id;
	const asset = await createAssetForCompany(company, userId, input);
	return asset.code;
}

function rowError(error: unknown) {
	if (error instanceof ApiError) return error.message;
	if (hasPrismaCode(error, "P2002")) {
		return "Kode aset atau serial number sudah digunakan.";
	}
	throw error;
}

async function importRows(rows: unknown[], context: ImportContext) {
	const created: string[] = [];
	const errors: { row: number; message: string }[] = [];
	for (const [index, raw] of rows.entries()) {
		try {
			created.push(await importRow(raw, context));
		} catch (error) {
			errors.push({ row: index + 1, message: rowError(error) });
		}
	}
	return { created, errors };
}

export const POST = route(async(request: Request) => {
	const user = await requireUser();
	ensure(
		ADMIN_ROLES.includes(user.role),
		403,
		"Anda tidak memiliki izin mengimpor aset.",
	);
	const body = await parseBody(
		request,
		bodySchema,
		`Kirim 1 sampai ${MAX_ROWS} baris data.`,
		false,
	);
	const companies = await prisma.company.findMany({
		where: { active: true },
	});
	const byCode = new Map(
		companies.map((item) => [item.code.toUpperCase(), item]),
	);
	const context = { user, byCode, seenSerials: new Set<string>() };
	const { created, errors } = await importRows(body.rows, context);

	return NextResponse.json(
		{ createdCount: created.length, errors },
		{ status: errors.length && !created.length ? 422 : 200 },
	);
});
