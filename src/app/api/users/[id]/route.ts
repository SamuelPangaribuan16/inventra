import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { demoForbidden, isDemoMode } from "@/lib/demo";

const bodySchema = z.discriminatedUnion("action", [
	z.object({ action: z.literal("APPROVE") }),
	z.object({
		action: z.literal("RESET_PASSWORD"),
		newPassword: z
			.string()
			.min(10, "Password baru minimal 10 karakter.")
			.max(128),
	}),
]);

export async function PATCH(
	request: Request,
	context: { params: Promise<{ id: string }> },
) {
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
			{ message: "Tidak memiliki izin mengelola pengguna." },
			{ status: 403 },
		);
	}

	if (isDemoMode()) return demoForbidden();
	const parsed = bodySchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success) {
		const issue = parsed.error.issues[0];
		return NextResponse.json(
			{
				message: issue?.path.length
					? issue.message
					: "Aksi pengguna tidak valid.",
			},
			{ status: 400 },
		);
	}

	const { id } = await context.params;
	const target = await prisma.user.findUnique({
		where: { id },
		select: { id: true, role: true, companyId: true, active: true },
	});
	if (!target)
		return NextResponse.json(
			{ message: "Pengguna tidak ditemukan." },
			{ status: 404 },
		);

	if (parsed.data.action === "RESET_PASSWORD") {
		if (target.id === actor.id) {
			return NextResponse.json(
				{
					message:
						"Gunakan menu Ganti password untuk akun Anda sendiri.",
				},
				{ status: 400 },
			);
		}
		if (
			actor.role === Role.ADMIN_PT &&
			(target.role !== Role.EMPLOYEE ||
				target.companyId !== actor.companyId)
		) {
			return NextResponse.json(
				{
					message:
						"Admin PT hanya dapat mereset password karyawan PT-nya sendiri.",
				},
				{ status: 403 },
			);
		}
		await prisma.user.update({
			where: { id },
			data: {
				passwordHash: await bcrypt.hash(
					parsed.data.newPassword,
					12,
				),
			},
		});
		return NextResponse.json({
			message:
				"Password direset. Sesi aktif pengguna tersebut telah berakhir.",
		});
	}

	if (target.role !== Role.EMPLOYEE) {
		return NextResponse.json(
			{
				message:
					"Hanya akun Karyawan yang dapat disetujui melalui alur ini.",
			},
			{ status: 400 },
		);
	}
	if (
		actor.role === Role.ADMIN_PT &&
		target.companyId !== actor.companyId
	) {
		return NextResponse.json(
			{
				message:
					"Admin PT hanya dapat menyetujui karyawan PT-nya sendiri.",
			},
			{ status: 403 },
		);
	}
	if (target.active) {
		return NextResponse.json(
			{ message: "Akun pengguna sudah aktif." },
			{ status: 409 },
		);
	}

	const user = await prisma.user.update({
		where: { id },
		data: { active: true },
		select: { id: true, name: true, email: true, active: true },
	});
	return NextResponse.json({ user });
}
