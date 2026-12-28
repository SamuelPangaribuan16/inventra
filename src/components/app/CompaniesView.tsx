"use client";

import { Building2 } from "lucide-react";
import type { Company } from "./types";

type Props = {
	companies: Company[];
	canAdd: boolean;
	onAdd: () => void;
};

function Card({ company }: { company: Company }) {
	return (
		<article className="management-card">
			<div className="management-icon">
				<Building2 size={19} />
			</div>
			<div>
				<strong>{company.name}</strong>
				<span>{company.city || "Kota belum diisi"}</span>
			</div>
			<b>{company.code}</b>
		</article>
	);
}

export default function CompaniesView(props: Props) {
	const { companies } = props;
	return (
		<section className="panel">
			<div className="panel-header">
				<div>
					<h2>Daftar perusahaan</h2>
					<p>{companies.length} perusahaan terdaftar</p>
				</div>
				{props.canAdd && (
					<div className="header-actions">
						<button
							className="primary-button"
							onClick={props.onAdd}
						>
							<Building2 size={17} />
							Tambah PT
						</button>
					</div>
				)}
			</div>
			<div className="management-grid">
				{companies.map((company) => (
					<Card key={company.id} company={company} />
				))}
				{companies.length === 0 && (
					<div className="empty-state">
						Belum ada perusahaan yang dapat diakses.
					</div>
				)}
			</div>
		</section>
	);
}
