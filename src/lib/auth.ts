import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import { Role } from "@prisma/client";
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export type SessionUser = {
	id: string;
	name: string;
	email: string;
	role: Role;
	companyId: string | null;
};

const SESSION_SECONDS = 60 * 60 * 8;

/**
 * Hash bcrypt tetap, dipakai agar waktu respons login sama untuk
 * email yang tidak terdaftar.
 */
export const DUMMY_PASSWORD_HASH =
	"$2b$12$8bO2/JZrmeqGX.HHmTdeYeEUIj4js2ayXd8d73jmj9oUdZ0gTmrfi";

function getSecret() {
	const value = process.env.AUTH_SECRET;
	if (!value || value.length < 32) {
		throw new Error(
			"AUTH_SECRET must be set to at least 32 characters.",
		);
	}
	return new TextEncoder().encode(value);
}

/**
 * Sidik jari hash password: berubah saat password diganti sehingga
 * sesi lama otomatis tidak berlaku.
 */
function passwordFingerprint(passwordHash: string) {
	return createHash("sha256")
		.update(passwordHash)
		.digest("hex")
		.slice(0, 16);
}

export async function createSessionToken(
	user: SessionUser,
	passwordHash: string,
) {
	return new SignJWT({ user, pv: passwordFingerprint(passwordHash) })
		.setProtectedHeader({ alg: "HS256" })
		.setExpirationTime("8h")
		.sign(getSecret());
}

export function setSessionCookie(
	response: NextResponse,
	token: string,
) {
	response.cookies.set("inventra_session", token, {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax",
		path: "/",
		maxAge: SESSION_SECONDS,
	});
}

/**
 * Sesi valid hanya jika tanda tangan benar, akun masih ada dan
 * aktif, dan password belum berubah.
 * Peran dan PT selalu diambil dari database (bukan dari token), jadi
 * perubahan hak akses langsung berlaku.
 */
export async function getSession(): Promise<SessionUser | null> {
	const token = (await cookies()).get("inventra_session")?.value;
	if (!token) return null;
	let claimId: string | undefined;
	let fingerprint: unknown;
	try {
		const { payload } = await jwtVerify(token, getSecret());
		claimId = (payload.user as { id?: string } | undefined)?.id;
		fingerprint = payload.pv;
	} catch {
		return null;
	}
	if (!claimId || typeof fingerprint !== "string") return null;
	const user = await prisma.user.findUnique({
		where: { id: claimId },
		select: {
			id: true,
			name: true,
			email: true,
			role: true,
			companyId: true,
			active: true,
			passwordHash: true,
		},
	});
	if (
		!user ||
		!user.active ||
		passwordFingerprint(user.passwordHash) !== fingerprint
	)
		return null;
	return {
		id: user.id,
		name: user.name,
		email: user.email,
		role: user.role,
		companyId: user.companyId,
	};
}
