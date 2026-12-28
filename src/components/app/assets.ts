import type { Asset, Status } from "./types";

const STATUS_LABELS: Record<string, Status> = {
	AVAILABLE: "Tersedia",
	ASSIGNED: "Dipakai",
	BORROWED: "Dipinjam",
	IN_SERVICE: "Servis",
	DAMAGED: "Rusak",
	RETIRED: "Dihapus buku",
};

export type ApiAsset = {
	id: string;
	code: string;
	name: string;
	category: string;
	company: { name: string };
	companyId: string;
	holder: string | null;
	location: string | null;
	status: string;
	serialNumber: string | null;
	warrantyUntil: string | null;
	purchaseDate: string | null;
	purchasePrice: string | number | null;
	notes: string | null;
};

function day(value: string | null, empty: string) {
	return value ? value.slice(0, 10) : empty;
}

function dash(value: string | null) {
	return value || "-";
}

export function toAsset(raw: ApiAsset): Asset {
	const price = raw.purchasePrice;
	return {
		id: raw.id,
		code: raw.code,
		name: raw.name,
		category: raw.category,
		company: raw.company.name,
		companyId: raw.companyId,
		holder: dash(raw.holder),
		location: dash(raw.location),
		serial: dash(raw.serialNumber),
		status: STATUS_LABELS[raw.status] || "Tersedia",
		warranty: day(raw.warrantyUntil, "-"),
		purchaseDate: day(raw.purchaseDate, ""),
		purchasePrice: price == null ? null : Number(price),
		notes: raw.notes || "",
	};
}
