import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { ensure, fail, route } from "@/lib/api";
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

async function readCredentials(request: Request) {
	const body = (await request.json().catch(() => null)) as {
		email?: unknown;
		password?: unknown;
	} | null;
	const { email, password } = body ?? {};
	const filled =
		typeof email === "string" &&
		typeof password === "string" &&
		email !== "" &&
		password !== "";
	ensure(filled, 400, "Email dan password wajib diisi.");
	ensure(
		email.length <= 254 && password.length <= 128,
		401,
		"Email atau password salah.",
	);
	return { email: email.toLowerCase().trim(), password };
}

/**
 * Di mode demo akun dipakai bersama: batas per email akan membuat satu
 * pengunjung bisa mengunci semua orang.
 */
function blockedSeconds(emailKey: string, ipKey: string) {
	const emailBlocked = isDemoMode()
		? null
		: blockedFor(emailKey, LIMITS.loginEmail.max);
	return emailBlocked ?? blockedFor(ipKey, LIMITS.loginIp.max);
}

/** bcrypt selalu jalan agar waktu respons tidak membocorkan email. */
async function authenticate(email: string, password: string) {
	const user = await prisma.user.findUnique({ where: { email } });
	const hash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
	const passwordOk = await bcrypt.compare(password, hash);
	return passwordOk ? user : null;
}

type Account = NonNullable<Awaited<ReturnType<typeof authenticate>>>;

async function signIn(account: Account) {
	const user = {
		id: account.id,
		name: account.name,
		email: account.email,
		role: account.role,
		companyId: account.companyId,
	};
	const token = await createSessionToken(user, account.passwordHash);
	const response = NextResponse.json({ user });
	setSessionCookie(response, token);
	return response;
}

export const POST = route(async(request: Request) => {
	const { email, password } = await readCredentials(request);
	const emailKey = `login:email:${email}`;
	const ipKey = `login:ip:${getClientIp(request)}`;
	const blocked = blockedSeconds(emailKey, ipKey);
	if (blocked) return tooManyRequests(blocked);

	const user = await authenticate(email, password);
	if (!user) {
		recordHit(emailKey, LIMITS.loginEmail.windowMs);
		recordHit(ipKey, LIMITS.loginIp.windowMs);
		fail(401, "Email atau password salah.");
	}
	resetKey(emailKey);
	ensure(user.active, 403, "Akun menunggu persetujuan Admin PT.");
	return signIn(user);
});
