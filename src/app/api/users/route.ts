import bcrypt from "bcryptjs";
import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	ADMIN_ROLES,
	ensure,
	parseBody,
	requireUser,
	route,
} from "@/lib/api";
import { getSession, type SessionUser } from "@/lib/auth";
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

type NewUser = z.infer<typeof userSchema>;

/** Admin PT selalu membuat Karyawan di PT-nya sendiri. */
function companyForNewUser(actor: SessionUser, data: NewUser) {
	const isPtAdmin = actor.role === Role.ADMIN_PT;
	const companyId = isPtAdmin ? actor.companyId : data.companyId;
	ensure(
		!isPtAdmin || data.role === Role.EMPLOYEE,
		403,
		"Admin PT hanya dapat membuat akun karyawan.",
	);
	ensure(
		data.role === Role.SUPER_ADMIN || companyId,
		400,
		"PT wajib dipilih untuk peran ini.",
	);
	return companyId;
}

async function ensureActiveCompany(id: string | null | undefined) {
	if (!id) return;
	const company = await prisma.company.findUnique({ where: { id } });
	ensure(
		company?.active,
		404,
		"PT tidak ditemukan atau tidak aktif.",
	);
}

async function createUser(data: NewUser, companyId?: string | null) {
	return prisma.user.create({
		data: {
			name: data.name,
			email: data.email,
			passwordHash: await bcrypt.hash(data.password, 12),
			role: data.role,
			companyId:
				data.role === Role.SUPER_ADMIN ? null : companyId,
		},
		select: {
			id: true,
			name: true,
			email: true,
			role: true,
			companyId: true,
		},
	});
}

export const POST = route(
	async(request: Request) => {
		const actor = await requireUser();
		ensure(
			ADMIN_ROLES.includes(actor.role),
			403,
			"Tidak memiliki izin membuat pengguna.",
		);
		if (isDemoMode()) return demoForbidden();
		const data = await parseBody(
			request,
			userSchema,
			"Data pengguna tidak valid.",
		);
		const companyId = companyForNewUser(actor, data);
		await ensureActiveCompany(companyId);
		const user = await createUser(data, companyId);
		return NextResponse.json({ user }, { status: 201 });
	},
	{ duplicate: "Email sudah digunakan." },
);
