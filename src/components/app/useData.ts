"use client";

import { useEffect, useRef, useState } from "react";
import type { AssetRequestItem } from "@/components/AssetRequests";
import { toAsset, type ApiAsset } from "./assets";
import { call, errorText } from "./client";
import type { Asset, Borrowing, Company, ManagedUser } from "./types";

function useCompanies() {
	const [companies, setCompanies] = useState<Company[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");

	async function load() {
		setLoading(true);
		setError("");
		const result = await call("/api/companies");
		setLoading(false);
		const list = result.data?.companies;
		if (result.ok && Array.isArray(list)) {
			setCompanies(list);
			return;
		}
		setError(errorText(result, "Daftar PT gagal dimuat."));
	}

	const clear = () => setCompanies([]);
	return { companies, loading, error, load, clear };
}

function useBorrowingData() {
	const [borrowings, setBorrowings] = useState<Borrowing[]>([]);
	const [requests, setRequests] = useState<AssetRequestItem[]>([]);

	async function load() {
		const result = await call("/api/borrowings");
		if (!result.ok) return;
		setBorrowings(result.data.borrowings);
		const next = await call("/api/requests");
		if (next.ok) setRequests(next.data.requests);
	}

	function clear() {
		setBorrowings([]);
		setRequests([]);
	}

	return { borrowings, requests, load, clear };
}

function useUsers() {
	const [users, setUsers] = useState<ManagedUser[]>([]);

	async function load() {
		const result = await call("/api/users");
		if (result.ok) setUsers(result.data.users);
	}

	const clear = () => setUsers([]);
	return { users, load, clear };
}

/** Daftar aset, detail yang dibuka, dan tautan QR (?asset=ID). */
function useAssets(onExpired: () => void) {
	const [assets, setAssets] = useState<Asset[]>([]);
	const [selected, setSelected] = useState<Asset | null>(null);
	const pending = useRef<string | null>(null);

	useEffect(() => {
		const query = new URLSearchParams(window.location.search);
		pending.current = query.get("asset");
	}, []);

	function openLinked(list: Asset[]) {
		const id = pending.current;
		if (!id) return;
		pending.current = null;
		const target = list.find((item) => item.id === id);
		if (target) setSelected(target);
		window.history.replaceState(null, "", window.location.pathname);
	}

	async function load() {
		const result = await call("/api/assets");
		if (result.status === 401) {
			setSelected(null);
			return onExpired();
		}
		if (!result.ok) return;
		const list = (result.data.assets as ApiAsset[]).map(toAsset);
		setAssets(list);
		// Perbarui detail yang sedang dibuka.
		setSelected(
			(current) =>
				list.find((item) => item.id === current?.id) ?? current,
		);
		openLinked(list);
	}

	function clear() {
		setAssets([]);
		setSelected(null);
	}

	return { assets, selected, setSelected, load, clear };
}

export function useData(onExpired: () => void) {
	const assets = useAssets(onExpired);
	const borrowing = useBorrowingData();
	const companies = useCompanies();
	const users = useUsers();

	function loadAll() {
		void assets.load();
		void borrowing.load();
		void companies.load();
		void users.load();
	}

	function clearAll() {
		assets.clear();
		borrowing.clear();
		companies.clear();
		users.clear();
	}

	return { assets, borrowing, companies, users, loadAll, clearAll };
}

export type Data = ReturnType<typeof useData>;
