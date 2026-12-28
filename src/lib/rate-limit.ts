import { NextResponse } from "next/server";

/**
 * Pembatas percobaan sederhana di memori (per proses).
 * - Cukup untuk satu container; tidak dibagi antar-instance dan
 * reset saat aplikasi restart.
 * - Alamat IP diambil dari entri TERKANAN header X-Forwarded-For
 * (yang ditambahkan proxy tepercaya,
 * mis. Traefik). Entri paling kiri bisa dipalsukan klien, jadi tidak
 * dipakai.
 */
type Entry = { count: number; resetAt: number };

const globalStore = globalThis as unknown as {
	__inventraRateLimit?: Map<string, Entry>;
};
const store = (globalStore.__inventraRateLimit ??= new Map<
	string,
	Entry
>());
const MAX_KEYS = 10_000;

export const MINUTE = 60_000;
export const LIMITS = {
	loginEmail: { max: 5, windowMs: 15 * MINUTE },
	loginIp: { max: 20, windowMs: 15 * MINUTE },
	register: { max: 5, windowMs: 60 * MINUTE },
	password: { max: 5, windowMs: 15 * MINUTE },
} as const;

function prune(now: number) {
	if (store.size < MAX_KEYS) return;
	for (const [key, entry] of store)
		if (entry.resetAt <= now) store.delete(key);
	// Masih penuh: buang entri tertua agar memori tidak tumbuh tanpa
	// batas.
	for (const key of store.keys()) {
		if (store.size < MAX_KEYS) break;
		store.delete(key);
	}
}

/**
 * Mengembalikan sisa detik jika kunci sudah mencapai batas, atau
 * null jika masih boleh.
 */
export function blockedFor(
	key: string,
	max: number,
	now = Date.now(),
): number | null {
	const entry = store.get(key);
	if (!entry || entry.resetAt <= now) return null;
	return entry.count >= max
		? Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
		: null;
}

/** Mencatat satu percobaan pada kunci tersebut. */
export function recordHit(
	key: string,
	windowMs: number,
	now = Date.now(),
) {
	prune(now);
	const entry = store.get(key);
	if (!entry || entry.resetAt <= now)
		store.set(key, { count: 1, resetAt: now + windowMs });
	else entry.count += 1;
}

export function resetKey(key: string) {
	store.delete(key);
}

export function getClientIp(request: Request): string {
	const forwarded = request.headers.get("x-forwarded-for");
	if (forwarded) {
		const parts = forwarded
			.split(",")
			.map((part) => part.trim())
			.filter(Boolean);
		if (parts.length) return parts[parts.length - 1].slice(0, 64);
	}
	return (
		request.headers.get("x-real-ip")?.trim().slice(0, 64) ||
		"unknown"
	);
}

export function tooManyRequests(retryAfterSeconds: number) {
	const minutes = Math.ceil(retryAfterSeconds / 60);
	return NextResponse.json(
		{
			message:
				"Terlalu banyak percobaan. " +
				`Coba lagi dalam ${minutes} menit.`,
		},
		{
			status: 429,
			headers: { "Retry-After": String(retryAfterSeconds) },
		},
	);
}
