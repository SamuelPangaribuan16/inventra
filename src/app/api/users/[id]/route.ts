import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { z } from "zod";
import {
	ADMIN_ROLES,
	ensure,
	fail,
	isAdminOf,
	requireUser,
	route,
} from "@/lib/api";
import type { SessionUser } from "@/lib/auth";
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

type Target = {
	id: string;
	role: Role;
	companyId: string | null;
	active: boolean;
};

async function resetPassword(
	actor: SessionUser,
	target: Target,
	newPassword: string,
) {
	ensure(
		target.id !== actor.id,
		400,
		"Gunakan menu Ganti password untuk akun Anda sendiri.",
	);
	const ownEmployee =
		target.role === Role.EMPLOYEE &&
		target.companyId === actor.companyId;
	ensure(
		actor.role !== Role.ADMIN_PT || ownEmployee,
		403,
		"Admin PT hanya dapat mereset password " +
			"karyawan PT-nya sendiri.",
	);
	await prisma.user.update({
		where: { id: target.id },
		data: { passwordHash: await bcrypt.hash(newPassword, 12) },
	});
	return NextResponse.json({
		message:
			"Password direset. " +
			"Sesi aktif pengguna tersebut telah berakhir.",
	});
}

async function approve(actor: SessionUser, target: Target) {
	ensure(
		target.role === Role.EMPLOYEE,
		400,
		"Hanya akun Karyawan yang dapat disetujui melalui alur ini.",
	);
	ensure(
		isAdminOf(actor, target.companyId),
		403,
		"Admin PT hanya dapat menyetujui karyawan PT-nya sendiri.",
	);
	ensure(!target.active, 409, "Akun pengguna sudah aktif.");
	const user = await prisma.user.update({
		where: { id: target.id },
		data: { active: true },
		select: { id: true, name: true, email: true, active: true },
	});
	return NextResponse.json({ user });
}

async function readAction(request: Request) {
	const parsed = bodySchema.safeParse(
		await request.json().catch(() => null),
	);
	if (parsed.success) return parsed.data;
	const issue = parsed.error.issues[0];
	const message = issue?.path.length
		? issue.message
		: "Aksi pengguna tidak valid.";
	return fail(400, message);
}

export const PATCH = route(
	async(
		request: Request,
		context: { params: Promise<{ id: string }> },
	) => {
		const actor = await requireUser();
		ensure(
			ADMIN_ROLES.includes(actor.role),
			403,
			"Tidak memiliki izin mengelola pengguna.",
		);
		if (isDemoMode()) return demoForbidden();
		const input = await readAction(request);

		const { id } = await context.params;
		const target = await prisma.user.findUnique({
			where: { id },
			select: {
				id: true,
				role: true,
				companyId: true,
				active: true,
			},
		});
		ensure(target, 404, "Pengguna tidak ditemukan.");

		if (input.action === "RESET_PASSWORD") {
			return resetPassword(actor, target, input.newPassword);
		}
		return approve(actor, target);
	},
);
