import bcrypt from "bcryptjs";
import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { demoForbidden, isDemoMode } from "@/lib/demo";

const userSchema = z.object({
	name: z.string().trim().min(2).max(120),
	email: z
		.string()
		.email()
		.transform((email) => email.toLowerCase().trim()),
	password: z.string().min(10).max(128),
	role: z.nativeEnum(Role),
	companyId: z.string().optional(),
});

export async function GET() {
	const user = await getSession();
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (user.role !== Role.SUPER_ADMIN && user.role !== Role.ADMIN_PT) {
		return NextResponse.json(
			{ message: "Tidak memiliki akses mengelola pengguna." },
			{ status: 403 },
		);
	}
	const users = await prisma.user.findMany({
		where:
			user.role === Role.SUPER_ADMIN
				? {}
				: { companyId: user.companyId ?? "__none__" },
		select: {
			id: true,
			name: true,
			email: true,
			role: true,
			active: true,
			companyId: true,
			company: { select: { name: true } },
		},
		orderBy: { name: "asc" },
	});
	return NextResponse.json({ users });
}

export async function POST(request: Request) {
	const actor = await getSession();
	if (!actor)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (
		actor.role !== Role.SUPER_ADMIN &&
		actor.role !== Role.ADMIN_PT
	) {
		return NextResponse.json(
			{ message: "Tidak memiliki izin membuat pengguna." },
			{ status: 403 },
		);
	}
	if (isDemoMode()) return demoForbidden();
	const parsed = userSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success)
		return NextResponse.json(
			{
				message: "Data pengguna tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);

	const companyId =
		actor.role === Role.ADMIN_PT
			? actor.companyId
			: parsed.data.companyId;
	if (
		actor.role === Role.ADMIN_PT &&
		parsed.data.role !== Role.EMPLOYEE
	) {
		return NextResponse.json(
			{ message: "Admin PT hanya dapat membuat akun karyawan." },
			{ status: 403 },
		);
	}
	if (parsed.data.role !== Role.SUPER_ADMIN && !companyId) {
		return NextResponse.json(
			{ message: "PT wajib dipilih untuk peran ini." },
			{ status: 400 },
		);
	}
	if (companyId) {
		const company = await prisma.company.findUnique({
			where: { id: companyId },
		});
		if (!company?.active)
			return NextResponse.json(
				{ message: "PT tidak ditemukan atau tidak aktif." },
				{ status: 404 },
			);
	}

	try {
		const created = await prisma.user.create({
			data: {
				name: parsed.data.name,
				email: parsed.data.email,
				passwordHash: await bcrypt.hash(
					parsed.data.password,
					12,
				),
				role: parsed.data.role,
				companyId:
					parsed.data.role === Role.SUPER_ADMIN
						? null
						: companyId,
			},
			select: {
				id: true,
				name: true,
				email: true,
				role: true,
				companyId: true,
			},
		});
		return NextResponse.json({ user: created }, { status: 201 });
	} catch (error) {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2002"
		) {
			return NextResponse.json(
				{ message: "Email sudah digunakan." },
				{ status: 409 },
			);
		}
		throw error;
	}
}
