"use client";

import { useState } from "react";
import type { AssetRequestItem } from "@/components/AssetRequests";
import type {
	Borrowing,
	Company,
	ManagedUser,
	SessionUser,
} from "./types";

/** Isi respons API; field yang ada tergantung endpoint. */
type Payload = {
	message: string;
	user: SessionUser;
	users: ManagedUser[];
	companies: Company[];
	assets: unknown[];
	borrowings: Borrowing[];
	requests: AssetRequestItem[];
	attachments: unknown[];
	history: unknown[];
	errors: { row: number; message: string }[];
	createdCount: number;
};

export type ApiResult = {
	ok: boolean;
	/** 0 = server tidak dapat dihubungi. */
	status: number;
	data: Payload;
};

export async function call(
	url: string,
	init?: RequestInit,
): Promise<ApiResult> {
	try {
		const response = await fetch(url, init);
		const data = (await response.json().catch(() => null)) ?? {};
		const { ok, status } = response;
		return { ok, status, data };
	} catch {
		return { ok: false, status: 0, data: {} as Payload };
	}
}

export function send(url: string, method: string, body?: unknown) {
	return call(url, {
		method,
		headers: { "Content-Type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

export function errorText(result: ApiResult, fallback: string) {
	if (result.status === 0) {
		return "Tidak dapat menghubungi server. Coba lagi.";
	}
	return result.data.message || fallback;
}

/** Status sibuk dan pesan error untuk satu aksi ke server. */
export function useAction() {
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);

	async function run(
		request: () => Promise<ApiResult>,
		fallback: string,
	) {
		setError("");
		setBusy(true);
		const result = await request();
		setBusy(false);
		if (result.ok) return result;
		setError(errorText(result, fallback));
		return null;
	}

	return { error, busy, run, setError };
}
