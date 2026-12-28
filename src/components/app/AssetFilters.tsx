"use client";

import { Search } from "lucide-react";
import { ALL_STATUSES, CATEGORIES, type Company } from "./types";
import type { Criteria, Filters } from "./useFilters";
import { Options } from "./ui";

type Props = {
	filters: Filters;
	companies: Company[];
	showPrice: boolean;
};

type SelectProps = {
	filters: Filters;
	field: keyof Criteria;
	label?: string;
	children: React.ReactNode;
};

function FilterSelect(props: SelectProps) {
	const { filters, field } = props;
	return (
		<select
			value={filters.criteria[field]}
			onChange={(event) =>
				filters.update({ [field]: event.target.value })
			}
			aria-label={props.label}
		>
			{props.children}
		</select>
	);
}

function ChoiceFilters({
	filters,
	companies,
}: Omit<Props, "showPrice">) {
	return (
		<>
			<FilterSelect filters={filters} field="company">
				<option>Semua PT</option>
				<Options values={companies.map((item) => item.name)} />
			</FilterSelect>
			<FilterSelect
				filters={filters}
				field="status"
				label="Filter status"
			>
				<option>Semua status</option>
				<Options values={ALL_STATUSES} />
			</FilterSelect>
			<FilterSelect
				filters={filters}
				field="category"
				label="Filter kategori"
			>
				<option>Semua kategori</option>
				<Options values={CATEGORIES} />
			</FilterSelect>
		</>
	);
}

function QuickNotice({ filters }: { filters: Filters }) {
	const { quick } = filters.criteria;
	if (quick === "none") return null;
	return (
		<div className="quick-filter">
			Filter cepat:{" "}
			<b>
				{quick === "problem"
					? "Aset servis atau rusak"
					: "Garansi habis dalam 90 hari"}
			</b>
			<button
				type="button"
				onClick={() => filters.update({ quick: "none" })}
			>
				Hapus filter
			</button>
		</div>
	);
}

export default function AssetFilters(props: Props) {
	const { filters } = props;
	const { search, warrantyBefore } = filters.criteria;
	return (
		<>
			<div className="filters">
				<label className="search-box">
					<Search size={18} />
					<input
						value={search}
						onChange={(event) =>
							filters.update({
								search: event.target.value,
							})
						}
						placeholder="Cari aset, kode, atau serial..."
					/>
				</label>
				<ChoiceFilters
					filters={filters}
					companies={props.companies}
				/>
				<label className="date-filter">
					Garansi s.d.
					<input
						type="date"
						value={warrantyBefore}
						onChange={(event) =>
							filters.update({
								warrantyBefore: event.target.value,
							})
						}
					/>
				</label>
				<FilterSelect
					filters={filters}
					field="sortBy"
					label="Urutkan"
				>
					<option value="newest">Terbaru</option>
					<option value="name">Nama A–Z</option>
					<option value="code">Kode aset</option>
					<option value="warranty">Garansi terdekat</option>
					{props.showPrice && (
						<option value="price">Harga tertinggi</option>
					)}
				</FilterSelect>
			</div>
			<QuickNotice filters={filters} />
		</>
	);
}
