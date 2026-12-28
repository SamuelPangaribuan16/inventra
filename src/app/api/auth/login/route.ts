import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isDemoMode } from "@/lib/demo";
import {
	createSessionToken,
	DUMMY_PASSWORD_HASH,
	setSessionCookie,
} from "@/lib/auth";
import {
	blockedFor,
	getClientIp,
	LIMITS,
	recordHit,
	resetKey,
	tooManyRequests,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
	const body = (await request.json().catch(() => null)) as {
		email?: unknown;
		password?: unknown;
	} | null;
	if (
		typeof body?.email !== "string" ||
		typeof body.password !== "string" ||
		!body.email ||
		!body.password
	) {
		return NextResponse.json(
			{ message: "Email dan password wajib diisi." },
			{ status: 400 },
		);
	}
	if (body.email.length > 254 || body.password.length > 128) {
		return NextResponse.json(
			{ message: "Email atau password salah." },
			{ status: 401 },
		);
	}

	const email = body.email.toLowerCase().trim();
	const emailKey = `login:email:${email}`;
	const ipKey = `login:ip:${getClientIp(request)}`;
	// Di mode demo akun dipakai bersama: batas per email akan membuat satu pengunjung bisa mengunci semua orang.
	const emailBlocked = isDemoMode()
		? null
		: blockedFor(emailKey, LIMITS.loginEmail.max);
	const blocked =
		emailBlocked ?? blockedFor(ipKey, LIMITS.loginIp.max);
	if (blocked) return tooManyRequests(blocked);

	const user = await prisma.user.findUnique({ where: { email } });
	// Selalu jalankan bcrypt agar waktu respons tidak membocorkan apakah email terdaftar.
	const passwordOk = await bcrypt.compare(
		body.password,
		user?.passwordHash ?? DUMMY_PASSWORD_HASH,
	);
	if (!user || !passwordOk) {
		recordHit(emailKey, LIMITS.loginEmail.windowMs);
		recordHit(ipKey, LIMITS.loginIp.windowMs);
		return NextResponse.json(
			{ message: "Email atau password salah." },
			{ status: 401 },
		);
	}
	resetKey(emailKey);
	if (!user.active) {
		return NextResponse.json(
			{ message: "Akun menunggu persetujuan Admin PT." },
			{ status: 403 },
		);
	}

	const token = await createSessionToken(
		{
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			companyId: user.companyId,
		},
		user.passwordHash,
	);

	const response = NextResponse.json({
		user: {
			id: user.id,
			name: user.name,
			email: user.email,
			role: user.role,
			companyId: user.companyId,
		},
	});
	setSessionCookie(response, token);
	return response;
}
