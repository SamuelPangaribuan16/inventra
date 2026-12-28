"use client";

import { useState } from "react";

export type AssetRequestItem = {
	id: string;
	category: string;
	purpose: string;
	dueAt: string;
	closeReason: string | null;
	requester: { name: string; company: { name: string } | null };
	latest: {
		status: string;
		asset: {
			code: string;
			name: string;
			company: { name: string };
		};
	} | null;
	open: boolean;
	canSource: boolean;
	canClose: boolean;
};

type Option = {
	id: string;
	code: string;
	name: string;
	category: string;
	company: { name: string };
};

function optionLabel({ company, code, name }: Option) {
	return `${company.name}: ${code} - ${name}`;
}

function statusText(item: AssetRequestItem): [string, string] {
	if (item.closeReason) return [item.closeReason, "rejected"];
	if (item.open)
		return [
			item.latest
				? "Ditolak, perlu dicarikan lagi"
				: "Menunggu dicarikan",
			"pending",
		];
	if (item.latest?.status === "PENDING")
		return ["Menunggu PT pemilik", "pending"];
	if (item.latest?.status === "OWNER_APPROVED")
		return ["Menunggu ACC Admin PT", "owner_approved"];
	if (item.latest?.status === "RETURNED")
		return ["Selesai", "returned"];
	return ["Dipinjamkan", "approved"];
}

/**
 * Daftar permintaan barang karyawan, beserta tombol Admin PT untuk
 * mencarikan asetnya.
 */
export default function AssetRequests({
	requests,
	onChanged,
}: {
	requests: AssetRequestItem[];
	onChanged: () => Promise<void>;
}) {
	const [sourcing, setSourcing] = useState<AssetRequestItem | null>(
		null,
	);
	const [options, setOptions] = useState<Option[]>([]);
	const [assetId, setAssetId] = useState("");
	const [error, setError] = useState("");

	async function startSourcing(item: AssetRequestItem) {
		setSourcing(item);
		setAssetId("");
		setOptions([]);
		setError("");
		const response = await fetch("/api/assets/borrowable");
		if (!response.ok) {
			setError("Daftar aset gagal dimuat.");
			return;
		}
		const data = await response.json();
		setOptions(
			(data.assets as Option[]).filter(
				(asset) => asset.category === item.category,
			),
		);
	}

	async function send(
		id: string,
		body:
			{ action: "SOURCE"; assetId: string } | { action: "CLOSE" },
	) {
		setError("");
		const response = await fetch(`/api/requests/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		if (!response.ok) {
			setError(
				(await response.json().catch(() => null))?.message ||
					"Permintaan gagal diproses.",
			);
		} else {
			setSourcing(null);
		}
		await onChanged();
	}

	if (requests.length === 0) return null;

	return (
		<div className="borrowing-list">
			<h3>Permintaan barang</h3>
			{error && (
				<div className="login-error" role="alert">
					{error}
				</div>
			)}
			{requests.map((item) => {
				const [label, tone] = statusText(item);
				const prefix = options.length ? "Pilih" : "Tidak ada";
				const placeholder = [
					prefix,
					item.category,
					"tersedia",
				].join(" ");
				const { company } = item.requester;
				const from = company ? ` (${company.name})` : "";
				return (
					<article className="borrowing-card" key={item.id}>
						<div className="borrowing-main">
							<strong>Butuh {item.category}</strong>
							{item.latest && !item.open && (
								<span>
									{item.latest.asset.code} -{" "}
									{item.latest.asset.name}, milik{" "}
									{item.latest.asset.company.name}
								</span>
							)}
							<p>{item.purpose}</p>
							{sourcing?.id === item.id && (
								<form
									className="header-actions"
									onSubmit={(event) => {
										event.preventDefault();
										void send(item.id, {
											action: "SOURCE",
											assetId,
										});
									}}
								>
									<select
										aria-label="Pilih aset"
										value={assetId}
										onChange={(event) =>
											setAssetId(
												event.target.value,
											)
										}
										required
									>
										<option value="">
											{placeholder}
										</option>
										{options.map((asset) => (
											<option
												key={asset.id}
												value={asset.id}
											>
												{optionLabel(asset)}
											</option>
										))}
									</select>
									<button
										type="submit"
										className="primary-button"
										disabled={!assetId}
									>
										Ajukan
									</button>
									<button
										type="button"
										className="secondary-button"
										onClick={() =>
											setSourcing(null)
										}
									>
										Batal
									</button>
								</form>
							)}
						</div>
						<div className="borrowing-meta">
							<span>Pemohon</span>
							<strong>
								{item.requester.name}
								{from}
							</strong>
							<span>Dipakai sampai</span>
							<strong>
								{new Date(
									item.dueAt,
								).toLocaleDateString("id-ID", {
									day: "numeric",
									month: "short",
									year: "numeric",
								})}
							</strong>
						</div>
						<div className="borrowing-actions">
							<span className={`borrow-status ${tone}`}>
								{label}
							</span>
							{item.canClose && (
								<button
									type="button"
									className="secondary-button"
									onClick={() =>
										send(item.id, {
											action: "CLOSE",
										})
									}
								>
									{item.canSource
										? "Tolak"
										: "Batalkan"}
								</button>
							)}
							{item.canSource && (
								<button
									type="button"
									className="primary-button"
									onClick={() => startSourcing(item)}
								>
									Carikan aset
								</button>
							)}
						</div>
					</article>
				);
			})}
		</div>
	);
}
