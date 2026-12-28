"use client";

import { useState } from "react";
import { send, useAction } from "./client";
import type { Asset, ManagedUser, Status } from "./types";
import { ErrorText } from "./ui";

type Body =
	| { action: "ASSIGN"; userId: string }
	| { action: "RELEASE" }
	| { action: "MARK_AVAILABLE" }
	| {
			action: "SET_STATUS";
			status: "IN_SERVICE" | "DAMAGED" | "RETIRED";
	  };

type Run = (body: Body, confirmText?: string) => Promise<void>;

function AssignControl({
	asset,
	users,
	busy,
	run,
}: {
	asset: Asset;
	users: ManagedUser[];
	busy: boolean;
	run: Run;
}) {
	const [userId, setUserId] = useState("");
	const holders = ["EMPLOYEE", "ADMIN_PT"];
	const eligible = users.filter(
		(item) =>
			item.active &&
			item.companyId === asset.companyId &&
			holders.includes(item.role),
	);
	return (
		<>
			<select
				value={userId}
				onChange={(event) => setUserId(event.target.value)}
				aria-label="Pilih pemegang"
			>
				<option value="">Pilih pemegang…</option>
				{eligible.map((item) => (
					<option key={item.id} value={item.id}>
						{item.name}
					</option>
				))}
			</select>
			<button
				type="button"
				className="primary-button small"
				disabled={!userId || busy}
				onClick={() => run({ action: "ASSIGN", userId })}
			>
				Serahkan
			</button>
		</>
	);
}

type Choice = {
	label: string;
	kind: string;
	show: (status: Status) => boolean;
	body: Body;
	confirm?: (asset: Asset) => string;
};

/** Aset dipinjam atau dihapus buku tidak bisa diubah statusnya. */
function changeable(status: Status) {
	return status !== "Dipinjam" && status !== "Dihapus buku";
}

const CHOICES: Choice[] = [
	{
		label: "Lepas dari pemegang",
		kind: "secondary-button",
		show: (status) => status === "Dipakai",
		body: { action: "RELEASE" },
		confirm: (asset) => `Lepas aset dari ${asset.holder}?`,
	},
	{
		label: "Tandai tersedia",
		kind: "primary-button",
		show: (status) => status === "Servis" || status === "Rusak",
		body: { action: "MARK_AVAILABLE" },
	},
	{
		label: "Kirim servis",
		kind: "secondary-button",
		show: (status) => changeable(status) && status !== "Servis",
		body: { action: "SET_STATUS", status: "IN_SERVICE" },
	},
	{
		label: "Laporkan rusak",
		kind: "secondary-button",
		show: (status) => changeable(status) && status !== "Rusak",
		body: { action: "SET_STATUS", status: "DAMAGED" },
	},
	{
		label: "Hapus buku",
		kind: "danger-button",
		show: changeable,
		body: { action: "SET_STATUS", status: "RETIRED" },
		confirm: () =>
			"Hapus buku aset ini? Aset tidak akan dapat dipinjam lagi.",
	},
];

function useAssetAction(asset: Asset, onChanged: () => Promise<void>) {
	const action = useAction();

	async function run(body: Body, confirmText?: string) {
		if (confirmText && !window.confirm(confirmText)) return;
		const url = `/api/assets/${asset.id}/actions`;
		const done = await action.run(
			() => send(url, "POST", body),
			"Aksi gagal dijalankan.",
		);
		if (done) await onChanged();
	}

	return { error: action.error, busy: action.busy, run };
}

export default function AssetActions({
	asset,
	users,
	onChanged,
}: {
	asset: Asset;
	users: ManagedUser[];
	onChanged: () => Promise<void>;
}) {
	const { error, busy, run } = useAssetAction(asset, onChanged);
	return (
		<div className="action-panel">
			<strong>Tindakan aset</strong>
			<ErrorText message={error} />
			<div className="action-row">
				{asset.status === "Tersedia" && (
					<AssignControl
						asset={asset}
						users={users}
						busy={busy}
						run={run}
					/>
				)}
				{CHOICES.filter((item) => item.show(asset.status)).map(
					(item) => (
						<button
							key={item.label}
							type="button"
							className={`${item.kind} small`}
							disabled={busy}
							onClick={() =>
								run(item.body, item.confirm?.(asset))
							}
						>
							{item.label}
						</button>
					),
				)}
			</div>
		</div>
	);
}
