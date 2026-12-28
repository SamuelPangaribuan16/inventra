import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { demoForbidden, isDemoMode } from "@/lib/demo";
import {
	blockedFor,
	getClientIp,
	LIMITS,
	recordHit,
	tooManyRequests,
} from "@/lib/rate-limit";

const registrationSchema = z
	.object({
		name: z.string().trim().min(2).max(120),
		email: z
			.string()
			.email()
			.transform((email) => email.toLowerCase().trim()),
		password: z.string().min(10).max(128),
		confirmPassword: z.string().min(10).max(128),
		companyId: z.string().min(1),
	})
	.refine((data) => data.password === data.confirmPassword, {
		path: ["confirmPassword"],
		message: "Konfirmasi password tidak sama.",
	});

export async function GET() {
	const companies = await prisma.company.findMany({
		where: { active: true },
		select: { id: true, name: true },
		orderBy: { name: "asc" },
	});
	return NextResponse.json({ companies });
}

export async function POST(request: Request) {
	if (isDemoMode()) return demoForbidden();
	// Setiap percobaan dihitung (berhasil atau tidak) agar
	// pendaftaran massal dari satu IP terbatas.
	const ipKey = `register:ip:${getClientIp(request)}`;
	const blocked = blockedFor(ipKey, LIMITS.register.max);
	if (blocked) return tooManyRequests(blocked);
	recordHit(ipKey, LIMITS.register.windowMs);

	const parsed = registrationSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success) {
		return NextResponse.json(
			{
				message: "Data pendaftaran tidak valid.",
				errors: parsed.error.flatten(),
			},
			{ status: 400 },
		);
	}

	const company = await prisma.company.findFirst({
		where: { id: parsed.data.companyId, active: true },
		select: { id: true },
	});
	if (!company)
		return NextResponse.json(
			{ message: "Perusahaan tidak tersedia untuk pendaftaran." },
			{ status: 400 },
		);

	try {
		const user = await prisma.user.create({
			data: {
				name: parsed.data.name,
				email: parsed.data.email,
				passwordHash: await bcrypt.hash(
					parsed.data.password,
					12,
				),
				role: "EMPLOYEE",
				companyId: company.id,
				active: false,
			},
			select: { id: true },
		});
		return NextResponse.json(
			{
				userId: user.id,
				message:
					"Pendaftaran berhasil. " +
					"Akun menunggu persetujuan Admin PT " +
					"sebelum dapat digunakan.",
			},
			{ status: 201 },
		);
	} catch (error) {
		if (
			error instanceof Prisma.PrismaClientKnownRequestError &&
			error.code === "P2002"
		) {
			return NextResponse.json(
				{ message: "Email sudah terdaftar." },
				{ status: 409 },
			);
		}
		throw error;
	}
}
