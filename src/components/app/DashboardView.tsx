"use client";

import {
	ArrowDownToLine,
	ArrowUpFromLine,
	PackagePlus,
} from "lucide-react";
import DashboardCharts from "@/components/DashboardCharts";
import AssetFilters from "./AssetFilters";
import { AssetCards, AssetTable, Pagination } from "./AssetList";
import { exportCsv } from "./exportCsv";
import { AttentionPanel, MetricGrid } from "./Overview";
import type { Warnings } from "./summary";
import {
	canSeePrice,
	isAdmin,
	type Asset,
	type Company,
	type SessionUser,
	type View,
} from "./types";
import type { Filters } from "./useFilters";

type Props = {
	user: SessionUser | null;
	assets: Asset[];
	companies: Company[];
	warnings: Warnings;
	filters: Filters;
	onView: (view: View) => void;
	onOpen: (asset: Asset) => void;
	onImport: () => void;
	onAdd: () => void;
};

function AdminButtons({
	onImport,
	onAdd,
}: Pick<Props, "onImport" | "onAdd">) {
	return (
		<>
			<button
				className="secondary-button"
				onClick={onImport}
				aria-label="Impor CSV"
			>
				<ArrowUpFromLine size={17} />
				Impor CSV
			</button>
			<button className="primary-button" onClick={onAdd}>
				<PackagePlus size={17} />
				Tambah aset
			</button>
		</>
	);
}

function ListHeader(props: Props) {
	const { filtered } = props.filters;
	const showPrice = canSeePrice(props.user);
	return (
		<div className="panel-header">
			<div>
				<h2>Daftar aset</h2>
				<p>{filtered.length} aset ditampilkan</p>
			</div>
			<div className="header-actions">
				<button
					className="secondary-button"
					onClick={() => exportCsv(filtered, showPrice)}
					aria-label="Ekspor CSV"
				>
					<ArrowDownToLine size={17} />
					Ekspor CSV
				</button>
				{isAdmin(props.user) && (
					<AdminButtons
						onImport={props.onImport}
						onAdd={props.onAdd}
					/>
				)}
			</div>
		</div>
	);
}

function EmptyState({ total }: { total: number }) {
	return (
		<div className="empty-state">
			{total === 0
				? "Belum ada aset. Tambahkan aset pertama atau " +
					"impor dari CSV."
				: "Tidak ada aset yang cocok dengan filter."}
		</div>
	);
}

function AssetPanel(props: Props) {
	const { filters, onOpen } = props;
	return (
		<section className="panel">
			<ListHeader {...props} />
			<AssetFilters
				filters={filters}
				companies={props.companies}
				showPrice={canSeePrice(props.user)}
			/>
			<AssetTable assets={filters.pageItems} onOpen={onOpen} />
			<AssetCards assets={filters.pageItems} onOpen={onOpen} />
			{filters.filtered.length === 0 && (
				<EmptyState total={props.assets.length} />
			)}
			<Pagination filters={filters} />
		</section>
	);
}

export default function DashboardView(props: Props) {
	const charted = props.assets.map((asset) => ({
		status: asset.status,
		category: asset.category,
		company: asset.company,
		price: asset.purchasePrice,
	}));
	return (
		<>
			<MetricGrid
				assets={props.assets}
				warnings={props.warnings}
			/>
			<AttentionPanel
				warnings={props.warnings}
				filters={props.filters}
				onView={props.onView}
			/>
			<DashboardCharts
				assets={charted}
				showValue={canSeePrice(props.user)}
			/>
			<AssetPanel {...props} />
		</>
	);
}
