import type { AssetRequestItem } from "@/components/AssetRequests";
import type { Asset, Borrowing, View } from "./types";
import { expiresSoon, type QuickFilter } from "./useFilters";

export function countByStatus(assets: Asset[]) {
	const result: Record<string, number> = { all: assets.length };
	for (const asset of assets) {
		result[asset.status] = (result[asset.status] || 0) + 1;
	}
	return result;
}

function isLate(borrowing: Borrowing, now: Date) {
	if (borrowing.status === "OVERDUE") return true;
	if (borrowing.status !== "APPROVED") return false;
	return new Date(borrowing.dueAt) < now;
}

export function getWarnings(
	assets: Asset[],
	borrowings: Borrowing[],
	now: Date | null,
) {
	const counts = countByStatus(assets);
	const needsAttention = (counts.Servis || 0) + (counts.Rusak || 0);
	if (!now) {
		return {
			warrantySoon: 0,
			overdueBorrowings: 0,
			needsAttention,
		};
	}
	return {
		warrantySoon: assets.filter((asset) => expiresSoon(asset, now))
			.length,
		overdueBorrowings: borrowings.filter((item) =>
			isLate(item, now),
		).length,
		needsAttention,
	};
}

export type Warnings = ReturnType<typeof getWarnings>;

export type Notification = {
	key: string;
	text: string;
	run: () => void;
};

type Go = {
	view: (view: View) => void;
	quick: (quick: QuickFilter) => void;
};

function needText(item: AssetRequestItem) {
	const again = item.latest ? " (pengajuan sebelumnya ditolak)" : "";
	return `${item.requester.name} butuh ${item.category}${again}`;
}

function confirmText({ asset, borrower }: Borrowing) {
	return `${asset.name} untuk ${borrower.name} menunggu ACC Anda`;
}

function incomingText({ asset, borrower }: Borrowing) {
	const from = borrower.company?.name ?? borrower.name;
	return `${from} mengajukan pinjam ${asset.name} (${asset.code})`;
}

/** Permintaan barang dan pengajuan yang menunggu tindakan pengguna. */
function workItems(
	requests: AssetRequestItem[],
	borrowings: Borrowing[],
	go: Go,
): Notification[] {
	const run = () => go.view("borrowings");
	const needs = requests
		.filter((item) => item.canSource)
		.map((item) => ({
			key: `need-${item.id}`,
			text: needText(item),
			run,
		}));
	const confirms = borrowings
		.filter((item) => item.canConfirm)
		.map((item) => ({
			key: `confirm-${item.id}`,
			text: confirmText(item),
			run,
		}));
	const incoming = borrowings
		.filter((item) => item.canDecide && item.crossCompany)
		.map((item) => ({
			key: `request-${item.id}`,
			text: incomingText(item),
			run,
		}));
	return [...needs, ...confirms, ...incoming];
}

function warningItems(warnings: Warnings, go: Go): Notification[] {
	const show = (quick: QuickFilter) => () => {
		go.view("dashboard");
		go.quick(quick);
	};
	const { needsAttention, overdueBorrowings, warrantySoon } =
		warnings;
	const items = [
		{
			count: needsAttention,
			key: "problem",
			text: "aset rusak atau servis",
			run: show("problem"),
		},
		{
			count: overdueBorrowings,
			key: "overdue",
			text: "peminjaman terlambat",
			run: () => go.view("borrowings"),
		},
		{
			count: warrantySoon,
			key: "warranty",
			text: "garansi habis dalam 90 hari",
			run: show("warranty"),
		},
	];
	return items
		.filter((item) => item.count > 0)
		.map(({ count, key, text, run }) => ({
			key,
			text: `${count} ${text}`,
			run,
		}));
}

export function getNotifications(
	requests: AssetRequestItem[],
	borrowings: Borrowing[],
	warnings: Warnings,
	go: Go,
) {
	return [
		...workItems(requests, borrowings, go),
		...warningItems(warnings, go),
	];
}
