"use client";

import { StatusBadge } from "./ui";
import type { Asset } from "./types";
import type { Filters } from "./useFilters";

type Props = { assets: Asset[]; onOpen: (asset: Asset) => void };

function short(company: string) {
	return company.replace("PT ", "");
}

function Row({
	asset,
	onOpen,
}: {
	asset: Asset;
	onOpen: Props["onOpen"];
}) {
	return (
		<tr onClick={() => onOpen(asset)}>
			<td>
				<strong className="asset-code">{asset.code}</strong>
				<small>{asset.category}</small>
			</td>
			<td>
				<strong>{asset.name}</strong>
				<small>{asset.serial}</small>
			</td>
			<td>{short(asset.company)}</td>
			<td>{asset.holder}</td>
			<td>{asset.location}</td>
			<td>
				<StatusBadge status={asset.status} />
			</td>
			<td>
				<button className="row-action" aria-label="Detail">
					•••
				</button>
			</td>
		</tr>
	);
}

export function AssetTable({ assets, onOpen }: Props) {
	const headings = [
		"Kode aset",
		"Nama aset",
		"Perusahaan",
		"Pemegang",
		"Lokasi",
		"Status",
	];
	return (
		<div className="table-wrap">
			<table>
				<thead>
					<tr>
						{headings.map((heading) => (
							<th key={heading}>{heading}</th>
						))}
						<th />
					</tr>
				</thead>
				<tbody>
					{assets.map((asset) => (
						<Row
							key={asset.id}
							asset={asset}
							onOpen={onOpen}
						/>
					))}
				</tbody>
			</table>
		</div>
	);
}

export function AssetCards({ assets, onOpen }: Props) {
	return (
		<div className="asset-cards">
			{assets.map((asset) => (
				<button
					type="button"
					className="asset-card"
					key={asset.id}
					onClick={() => onOpen(asset)}
				>
					<div>
						<strong>{asset.name}</strong>
						<span>
							{asset.code} · {asset.category}
						</span>
					</div>
					<StatusBadge status={asset.status} />
					<small>
						{short(asset.company)} · {asset.location} ·{" "}
						{asset.holder}
					</small>
				</button>
			))}
		</div>
	);
}

export function Pagination({ filters }: { filters: Filters }) {
	const { page, pageCount, setPage } = filters;
	if (pageCount <= 1) return null;
	return (
		<div className="pagination">
			<button
				type="button"
				className="secondary-button"
				disabled={page <= 1}
				onClick={() => setPage(page - 1)}
			>
				Sebelumnya
			</button>
			<span>
				Halaman {page} dari {pageCount}
			</span>
			<button
				type="button"
				className="secondary-button"
				disabled={page >= pageCount}
				onClick={() => setPage(page + 1)}
			>
				Berikutnya
			</button>
		</div>
	);
}
