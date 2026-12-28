"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import QrLabel from "@/components/QrLabel";
import AssetActions from "./AssetActions";
import { Attachments, History } from "./AssetExtras";
import { EditAssetModal } from "./AssetFormModals";
import {
	canSeePrice,
	DEMO_MODE,
	formatDate,
	isAdmin,
	type Asset,
	type ManagedUser,
	type SessionUser,
} from "./types";
import { Modal, StatusBadge } from "./ui";

const rupiah = new Intl.NumberFormat("id-ID", {
	style: "currency",
	currency: "IDR",
	maximumFractionDigits: 0,
});

function longDate(value: string) {
	if (!value || value === "-") return "-";
	return formatDate(`${value}T00:00:00`, "long");
}

function price(value: number | null) {
	return value === null ? "-" : rupiah.format(value);
}

function Facts({
	asset,
	showPrice,
}: {
	asset: Asset;
	showPrice: boolean;
}) {
	const facts = [
		["Perusahaan", asset.company],
		["Kategori", asset.category],
		["Pemegang", asset.holder],
		["Lokasi", asset.location],
		["Serial number", asset.serial],
		["Garansi sampai", longDate(asset.warranty)],
		["Tanggal perolehan", longDate(asset.purchaseDate)],
	];
	if (showPrice) {
		facts.push(["Harga perolehan", price(asset.purchasePrice)]);
	}
	return (
		<dl>
			{facts.map(([label, value]) => (
				<div key={label}>
					<dt>{label}</dt>
					<dd>{value}</dd>
				</div>
			))}
			{asset.notes && (
				<div className="dl-wide">
					<dt>Catatan</dt>
					<dd>{asset.notes}</dd>
				</div>
			)}
		</dl>
	);
}

type Props = {
	asset: Asset;
	user: SessionUser | null;
	users: ManagedUser[];
	onClose: () => void;
	onChanged: () => Promise<void>;
	onExpired: () => void;
};

function DetailStatus({
	asset,
	admin,
	onEdit,
}: {
	asset: Asset;
	admin: boolean;
	onEdit: () => void;
}) {
	return (
		<div className="detail-status">
			<StatusBadge status={asset.status} />
			{admin && (
				<button
					type="button"
					className="secondary-button small"
					onClick={onEdit}
				>
					<Pencil size={13} /> Ubah data
				</button>
			)}
		</div>
	);
}

export default function AssetDetail(props: Props) {
	const { asset, user } = props;
	const [editing, setEditing] = useState(false);
	const admin = isAdmin(user);
	return (
		<>
			<Modal
				title={asset.name}
				subtitle={asset.code}
				className="detail-modal"
				onClose={props.onClose}
			>
				<DetailStatus
					asset={asset}
					admin={admin}
					onEdit={() => setEditing(true)}
				/>
				<Facts asset={asset} showPrice={canSeePrice(user)} />
				<QrLabel
					assetId={asset.id}
					code={asset.code}
					name={asset.name}
					company={asset.company}
				/>
				{admin && (
					<AssetActions
						asset={asset}
						users={props.users}
						onChanged={props.onChanged}
					/>
				)}
				<Attachments
					asset={asset}
					canEdit={!DEMO_MODE && admin}
				/>
				<History asset={asset} onExpired={props.onExpired} />
			</Modal>
			{editing && (
				<EditAssetModal
					asset={asset}
					onClose={() => setEditing(false)}
					onSaved={props.onChanged}
				/>
			)}
		</>
	);
}
