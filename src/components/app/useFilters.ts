"use client";

import { useEffect, useState } from "react";
import type { Asset } from "./types";

const PAGE_SIZE = 15;

export type QuickFilter = "none" | "problem" | "warranty";

const initial = {
	search: "",
	company: "Semua PT",
	status: "Semua status",
	category: "Semua kategori",
	warrantyBefore: "",
	sortBy: "newest",
	quick: "none" as QuickFilter,
};

export type Criteria = typeof initial;

/** Waktu dibaca di klien saja agar hasil prerender tetap sama. */
export function useNow() {
	const [now, setNow] = useState<Date | null>(null);
	useEffect(() => {
		const timer = window.setTimeout(() => setNow(new Date()));
		return () => window.clearTimeout(timer);
	}, []);
	return now;
}

export function expiresSoon(asset: Asset, now: Date) {
	if (asset.warranty === "-") return false;
	const limit = new Date(now);
	limit.setDate(limit.getDate() + 90);
	const warranty = new Date(`${asset.warranty}T23:59:59`);
	return warranty >= now && warranty <= limit;
}

function matchesText(asset: Asset, search: string) {
	const { code, name, serial, holder, location } = asset;
	const text = [code, name, serial, holder, location].join(" ");
	return text.toLowerCase().includes(search.toLowerCase());
}

function matchesChoice(value: string, choice: string, all: string) {
	return choice === all || value === choice;
}

function matchesSelects(asset: Asset, by: Criteria) {
	return (
		matchesChoice(asset.company, by.company, "Semua PT") &&
		matchesChoice(asset.status, by.status, "Semua status") &&
		matchesChoice(asset.category, by.category, "Semua kategori")
	);
}

function matchesWarranty(asset: Asset, before: string) {
	if (!before) return true;
	return asset.warranty !== "-" && asset.warranty <= before;
}

function matchesQuick(
	asset: Asset,
	quick: QuickFilter,
	now: Date | null,
) {
	if (quick === "problem") {
		return asset.status === "Servis" || asset.status === "Rusak";
	}
	if (quick !== "warranty" || !now) return true;
	return expiresSoon(asset, now);
}

function lastIfEmpty(value: string) {
	return value === "-" ? "9999" : value;
}

const sorters: Record<string, (a: Asset, b: Asset) => number> = {
	name: (a, b) => a.name.localeCompare(b.name, "id"),
	code: (a, b) => a.code.localeCompare(b.code),
	warranty: (a, b) =>
		lastIfEmpty(a.warranty).localeCompare(lastIfEmpty(b.warranty)),
	price: (a, b) => (b.purchasePrice ?? -1) - (a.purchasePrice ?? -1),
};

function apply(assets: Asset[], by: Criteria, now: Date | null) {
	const result = assets.filter(
		(asset) =>
			matchesText(asset, by.search) &&
			matchesSelects(asset, by) &&
			matchesWarranty(asset, by.warrantyBefore) &&
			matchesQuick(asset, by.quick, now),
	);
	const sorter = sorters[by.sortBy];
	return sorter ? result.sort(sorter) : result;
}

export function useFilters(assets: Asset[], now: Date | null) {
	const [criteria, setCriteria] = useState(initial);
	const [pageState, setPageState] = useState({ key: "", page: 1 });

	const filtered = apply(assets, criteria, now);
	const pageCount = Math.max(
		1,
		Math.ceil(filtered.length / PAGE_SIZE),
	);
	// Halaman kembali ke 1 begitu kriteria berubah.
	const key = Object.values(criteria).join("|");
	const page =
		pageState.key === key ? Math.min(pageState.page, pageCount) : 1;
	const start = (page - 1) * PAGE_SIZE;

	return {
		criteria,
		update: (patch: Partial<Criteria>) =>
			setCriteria((current) => ({ ...current, ...patch })),
		filtered,
		pageItems: filtered.slice(start, start + PAGE_SIZE),
		page,
		pageCount,
		setPage: (next: number) => setPageState({ key, page: next }),
	};
}

export type Filters = ReturnType<typeof useFilters>;
