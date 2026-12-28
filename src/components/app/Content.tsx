"use client";

import BorrowingsView from "./BorrowingsView";
import CompaniesView from "./CompaniesView";
import DashboardView from "./DashboardView";
import type { Dialog } from "./Dialogs";
import type { Warnings } from "./summary";
import type { SessionUser, View } from "./types";
import type { Data } from "./useData";
import type { Filters } from "./useFilters";
import UsersView from "./UsersView";

type Props = {
	view: View;
	user: SessionUser | null;
	data: Data;
	filters: Filters;
	warnings: Warnings;
	onView: (view: View) => void;
	onDialog: (dialog: Dialog) => void;
	onNotice: (message: string) => void;
};

type Render = (props: Props) => React.ReactNode;

const views: Record<View, Render> = {
	dashboard: (p) => (
		<DashboardView
			user={p.user}
			assets={p.data.assets.assets}
			companies={p.data.companies.companies}
			warnings={p.warnings}
			filters={p.filters}
			onView={p.onView}
			onOpen={p.data.assets.setSelected}
			onImport={() => p.onDialog({ kind: "import" })}
			onAdd={() => p.onDialog({ kind: "asset" })}
		/>
	),
	borrowings: (p) => (
		<BorrowingsView
			user={p.user}
			borrowings={p.data.borrowing.borrowings}
			requests={p.data.borrowing.requests}
			onRequest={() => p.onDialog({ kind: "request" })}
			onBorrow={() => p.onDialog({ kind: "borrow" })}
			onReload={p.data.borrowing.load}
			onChanged={async() => {
				await p.data.borrowing.load();
				await p.data.assets.load();
			}}
			onError={p.onNotice}
		/>
	),
	companies: (p) => (
		<CompaniesView
			companies={p.data.companies.companies}
			canAdd={p.user?.role === "SUPER_ADMIN"}
			onAdd={() => p.onDialog({ kind: "company" })}
		/>
	),
	users: (p) => (
		<UsersView
			user={p.user}
			users={p.data.users.users}
			onAdd={() => p.onDialog({ kind: "user" })}
			onReset={(target) => p.onDialog({ kind: "reset", target })}
			onChanged={p.data.users.load}
		/>
	),
};

export default function Content(props: Props) {
	return views[props.view](props);
}
