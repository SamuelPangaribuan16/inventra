"use client";

import { useMemo } from "react";

export type ChartAsset = {
	status: string;
	category: string;
	company: string;
	price: number | null;
};

const STATUS_COLORS: Record<string, string> = {
	Tersedia: "#55a87b",
	Dipakai: "#668bd2",
	Dipinjam: "#947eb4",
	Servis: "#d89a5d",
	Rusak: "#d06b71",
	"Dihapus buku": "#969dab",
};

function tally(
	items: ChartAsset[],
	key: "status" | "category" | "company",
) {
	const map = new Map<string, number>();
	items.forEach((item) =>
		map.set(item[key], (map.get(item[key]) || 0) + 1),
	);
	return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function Donut({ data }: { data: [string, number][] }) {
	const total = data.reduce((sum, [, value]) => sum + value, 0);
	const radius = 52;
	const circumference = 2 * Math.PI * radius;
	let offset = 0;
	return (
		<div className="donut-wrap">
			<svg
				viewBox="0 0 140 140"
				role="img"
				aria-label="Komposisi aset per status"
				className="donut"
			>
				<circle
					cx="70"
					cy="70"
					r={radius}
					fill="none"
					stroke="var(--line)"
					strokeWidth="18"
				/>
				{total > 0 &&
					data.map(([label, value]) => {
						const length = (value / total) * circumference;
						const circle = (
							<circle
								key={label}
								cx="70"
								cy="70"
								r={radius}
								fill="none"
								stroke={STATUS_COLORS[label] || "#999"}
								strokeWidth="18"
								strokeDasharray={[
									length,
									circumference - length,
								].join(" ")}
								strokeDashoffset={-offset}
								transform="rotate(-90 70 70)"
							/>
						);
						offset += length;
						return circle;
					})}
				<text
					x="70"
					y="68"
					textAnchor="middle"
					className="donut-total"
				>
					{total}
				</text>
				<text
					x="70"
					y="84"
					textAnchor="middle"
					className="donut-caption"
				>
					aset
				</text>
			</svg>
			<ul className="legend">
				{data.map(([label, value]) => (
					<li key={label}>
						<i
							style={{
								background:
									STATUS_COLORS[label] || "#999",
							}}
						/>
						{label}
						<b>{value}</b>
					</li>
				))}
				{data.length === 0 && (
					<li className="legend-empty">Belum ada data</li>
				)}
			</ul>
		</div>
	);
}

function Bars({
	data,
	color,
}: {
	data: [string, number][];
	color: string;
}) {
	const max = Math.max(1, ...data.map(([, value]) => value));
	return (
		<ul className="bars">
			{data.slice(0, 8).map(([label, value]) => (
				<li key={label}>
					<span title={label}>
						{label.replace(/^PT /, "")}
					</span>
					<div>
						<em
							style={{
								width: `${(value / max) * 100}%`,
								background: color,
							}}
						/>
					</div>
					<b>{value}</b>
				</li>
			))}
			{data.length === 0 && (
				<li className="legend-empty">Belum ada data</li>
			)}
		</ul>
	);
}

const rupiah = new Intl.NumberFormat("id-ID", {
	style: "currency",
	currency: "IDR",
	maximumFractionDigits: 0,
});

export default function DashboardCharts({
	assets,
	showValue,
}: {
	assets: ChartAsset[];
	showValue: boolean;
}) {
	const byStatus = useMemo(() => tally(assets, "status"), [assets]);
	const byCategory = useMemo(
		() => tally(assets, "category"),
		[assets],
	);
	const byCompany = useMemo(() => tally(assets, "company"), [assets]);
	const totalValue = useMemo(
		() => assets.reduce((sum, item) => sum + (item.price || 0), 0),
		[assets],
	);
	const valuedCount = useMemo(
		() => assets.filter((item) => item.price !== null).length,
		[assets],
	);

	return (
		<section
			className="chart-grid"
			aria-label="Grafik ringkasan aset"
		>
			<article className="chart-card">
				<h3>Aset per status</h3>
				<Donut data={byStatus} />
			</article>
			<article className="chart-card">
				<h3>Aset per kategori</h3>
				<Bars data={byCategory} color="#4e70c4" />
			</article>
			<article className="chart-card">
				<h3>Aset per PT</h3>
				<Bars data={byCompany} color="#3d9c70" />
			</article>
			{showValue && (
				<article className="chart-card value-card">
					<h3>Nilai perolehan</h3>
					<strong>{rupiah.format(totalValue)}</strong>
					<small>
						{valuedCount} dari {assets.length} aset memiliki
						harga perolehan
					</small>
				</article>
			)}
		</section>
	);
}
