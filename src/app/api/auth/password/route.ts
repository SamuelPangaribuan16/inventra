import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	createSessionToken,
	getSession,
	setSessionCookie,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { demoForbidden, isDemoMode } from "@/lib/demo";
import {
	blockedFor,
	LIMITS,
	recordHit,
	resetKey,
	tooManyRequests,
} from "@/lib/rate-limit";

const schema = z
	.object({
		currentPassword: z.string().min(1).max(128),
		newPassword: z
			.string()
			.min(10, "Password baru minimal 10 karakter.")
			.max(128),
		confirmPassword: z.string().max(128),
	})
	.refine((data) => data.newPassword === data.confirmPassword, {
		path: ["confirmPassword"],
		message: "Konfirmasi password tidak sama.",
	});

/**
 * Ganti password sendiri. Sesi di perangkat lain otomatis berakhir;
 * sesi ini diperbarui.
 */
export async function POST(request: Request) {
	const session = await getSession();
	if (!session)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);

	if (isDemoMode()) return demoForbidden();

	const key = `password:user:${session.id}`;
	const blocked = blockedFor(key, LIMITS.password.max);
	if (blocked) return tooManyRequests(blocked);

	const parsed = schema.safeParse(
		await request.json().catch(() => null),
	);
	if (!parsed.success) {
		const message =
			parsed.error.issues[0]?.message || "Data tidak valid.";
		return NextResponse.json({ message }, { status: 400 });
	}

	const user = await prisma.user.findUnique({
		where: { id: session.id },
	});
	if (!user)
		return NextResponse.json(
			{ message: "Belum login." },
			{ status: 401 },
		);
	if (
		!(await bcrypt.compare(
			parsed.data.currentPassword,
			user.passwordHash,
		))
	) {
		recordHit(key, LIMITS.password.windowMs);
		return NextResponse.json(
			{ message: "Password saat ini salah." },
			{ status: 400 },
		);
	}
	if (parsed.data.currentPassword === parsed.data.newPassword) {
		return NextResponse.json(
			{
				message:
					"Password baru harus berbeda " +
					"dari password saat ini.",
			},
			{ status: 400 },
		);
	}

	const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
	await prisma.user.update({
		where: { id: user.id },
		data: { passwordHash },
	});
	resetKey(key);

	const token = await createSessionToken(session, passwordHash);
	const response = NextResponse.json({
		message:
			"Password berhasil diganti. " +
			"Sesi di perangkat lain telah berakhir.",
	});
	setSessionCookie(response, token);
	return response;
}
