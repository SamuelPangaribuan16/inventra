import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const companySchema = z.object({
	name: z.string().trim().min(2).max(120),
	code: z
		.string()
		.trim()
		.toUpperCase()
		.regex(/^[A-Z0-9]{2,8}$/),
	city: z.string().trim().max(80).optional(),
});

export async function GET() {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	const companies = await prisma.company.findMany({
		where:
			user.role === Role.SUPER_ADMIN ||
			user.role === Role.MANAGEMENT
				? { active: true }
				: { id: user.companyId ?? "__none__", active: true },
		select: { id: true, name: true, code: true, city: true },
		orderBy: { name: "asc" },
	});
	return NextResponse.json({ companies });
}

export async function POST(request: Request) {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role !== Role.SUPER_ADMIN)
		return NextResponse.json(
			{ message: "Hanya Super Admin dapat menambah PT." },
			{ status: 403 },
		);
	const parsed = companySchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{
				message: "Data perusahaan tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	try {
		const company = await prisma.company.create({
			data: parsed.data,
		});
		return NextResponse.json({ company }, { status: 201 });
	} catch (error) {
		if (
			error instanceof Error &&
			"code" in error &&
			error.code === "P2002"
		) {
			return NextResponse.json(
				{ message: "Kode PT sudah digunakan." },
				{ status: 409 },
			);
		}
		throw error;
	}
}
