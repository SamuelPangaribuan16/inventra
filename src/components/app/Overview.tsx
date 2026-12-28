"use client";

import { Bell, Laptop, SlidersHorizontal, Users } from "lucide-react";
import { countByStatus, type Warnings } from "./summary";
import type { Asset, View } from "./types";
import type { Filters } from "./useFilters";

type CardProps = {
	tone: string;
	icon: typeof Bell;
	label: string;
	value: number;
	hint: string;
	warning?: boolean;
};

function MetricCard(props: CardProps) {
	const Icon = props.icon;
	const extra = props.warning ? " warning-card" : "";
	return (
		<article className={`metric-card${extra}`}>
			<div className={`metric-icon ${props.tone}`}>
				<Icon size={21} />
			</div>
			<div>
				<span>{props.label}</span>
				<strong>{props.value}</strong>
				<small>{props.hint}</small>
			</div>
		</article>
	);
}

function metrics(assets: Asset[], warnings: Warnings): CardProps[] {
	const counts = countByStatus(assets);
	return [
		{
			tone: "navy",
			icon: Laptop,
			label: "Total aset",
			value: counts.all,
			hint: "Semua perusahaan",
		},
		{
			tone: "green",
			icon: Laptop,
			label: "Tersedia",
			value: counts.Tersedia || 0,
			hint: "Siap dipakai",
		},
		{
			tone: "blue",
			icon: Laptop,
			label: "Dipakai",
			value: counts.Dipakai || 0,
			hint: "Memiliki pemegang",
		},
		{
			tone: "orange",
			icon: SlidersHorizontal,
			label: "Perlu perhatian",
			value: warnings.needsAttention,
			hint: "Servis & rusak",
		},
		{
			tone: "purple",
			icon: Bell,
			label: "Peringatan garansi",
			value: warnings.warrantySoon,
			hint: "Habis dalam 90 hari",
			warning: true,
		},
		{
			tone: "red",
			icon: Users,
			label: "Peminjaman terlambat",
			value: warnings.overdueBorrowings,
			hint: "Sudah melewati tenggat",
			warning: true,
		},
	];
}

export function MetricGrid({
	assets,
	warnings,
}: {
	assets: Asset[];
	warnings: Warnings;
}) {
	return (
		<div className="metric-grid">
			{metrics(assets, warnings).map((card) => (
				<MetricCard key={card.label} {...card} />
			))}
		</div>
	);
}

type AlertProps = {
	tone: string;
	count: number;
	title: string;
	hint: string;
	onClick: () => void;
};

function Alert(props: AlertProps) {
	if (props.count <= 0) return null;
	return (
		<button onClick={props.onClick}>
			<i className={`attention-dot ${props.tone}`} />
			<div>
				<strong>
					{props.count} {props.title}
				</strong>
				<span>{props.hint}</span>
			</div>
		</button>
	);
}

type PanelProps = {
	warnings: Warnings;
	filters: Filters;
	onView: (view: View) => void;
};

export function AttentionPanel(props: PanelProps) {
	const { warnings, filters } = props;
	const total =
		warnings.warrantySoon +
		warnings.needsAttention +
		warnings.overdueBorrowings;
	if (total === 0) return null;
	const show = (quick: "problem" | "warranty") => () =>
		filters.update({ quick, status: "Semua status" });
	return (
		<section className="attention-panel">
			<div className="attention-title">
				<div>
					<Bell size={18} />
					<strong>Perlu perhatian</strong>
				</div>
				<span>{total} indikator</span>
			</div>
			<div className="attention-list">
				<Alert
					tone="red-dot"
					count={warnings.needsAttention}
					title="aset rusak atau servis"
					hint="Butuh tindak lanjut dari tim IT"
					onClick={show("problem")}
				/>
				<Alert
					tone="purple-dot"
					count={warnings.overdueBorrowings}
					title="peminjaman terlambat"
					hint="Lihat daftar dan proses pengembalian"
					onClick={() => props.onView("borrowings")}
				/>
				<Alert
					tone="orange-dot"
					count={warnings.warrantySoon}
					title="garansi akan habis"
					hint="Dalam rentang 90 hari ke depan"
					onClick={show("warranty")}
				/>
			</div>
		</section>
	);
}
