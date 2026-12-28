"use client";

import { PasswordModal, ResetModal } from "./AccountModals";
import { AddAssetModal } from "./AssetFormModals";
import { BorrowModal, RequestModal } from "./BorrowModals";
import ImportModal from "./ImportModal";
import { CompanyModal, UserModal } from "./ManagementModals";
import type { ManagedUser, SessionUser } from "./types";
import type { Data } from "./useData";

export type Dialog =
	| { kind: "password" }
	| { kind: "reset"; target: ManagedUser }
	| { kind: "company" }
	| { kind: "user" }
	| { kind: "request" }
	| { kind: "borrow" }
	| { kind: "asset" }
	| { kind: "import" };

type Props = {
	dialog: Dialog;
	user: SessionUser | null;
	data: Data;
	onClose: () => void;
	onNotice: (message: string) => void;
	onExpired: () => void;
};

type Kind = Dialog["kind"];
type Render = (props: Props) => React.ReactNode;

const renderers: Record<Kind, Render> = {
	password: (p) => (
		<PasswordModal onClose={p.onClose} onDone={p.onNotice} />
	),
	reset: (p) =>
		p.dialog.kind === "reset" && (
			<ResetModal
				target={p.dialog.target}
				onClose={p.onClose}
				onDone={p.onNotice}
			/>
		),
	company: (p) => (
		<CompanyModal
			onClose={p.onClose}
			onSaved={p.data.companies.load}
		/>
	),
	user: (p) => (
		<UserModal
			user={p.user}
			companies={p.data.companies.companies}
			onClose={p.onClose}
			onSaved={p.data.users.load}
		/>
	),
	request: (p) => (
		<RequestModal
			onClose={p.onClose}
			onSaved={p.data.borrowing.load}
		/>
	),
	borrow: (p) => (
		<BorrowModal
			onClose={p.onClose}
			onSaved={p.data.borrowing.load}
			onExpired={p.onExpired}
		/>
	),
	asset: (p) => (
		<AddAssetModal
			companies={p.data.companies}
			onClose={p.onClose}
			onSaved={p.data.assets.load}
		/>
	),
	import: (p) => (
		<ImportModal onClose={p.onClose} onSaved={p.data.assets.load} />
	),
};

export default function Dialogs(props: Props) {
	return renderers[props.dialog.kind](props);
}
