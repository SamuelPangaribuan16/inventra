import { NextResponse } from "next/server";

/**
 * Mode demo publik (DEMO_MODE=true): akun dipakai bersama, jadi aksi
 * yang bisa merusak demo ditolak.
 */
export function isDemoMode() {
	return process.env.DEMO_MODE === "true";
}

export function demoForbidden() {
	return NextResponse.json(
		{ message: "Fitur ini dimatikan pada mode demo." },
		{ status: 403 },
	);
}
