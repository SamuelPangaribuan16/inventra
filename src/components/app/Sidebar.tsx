"use client";

import {
	Building2,
	CircleHelp,
	Laptop,
	LayoutDashboard,
	Settings,
	UserRound,
	Users,
} from "lucide-react";
import type { View } from "./types";

type Props = {
	open: boolean;
	view: View;
	assetCount: number;
	onView: (view: View) => void;
};

function navClass(active: boolean) {
	return active ? "nav-item active" : "nav-item";
}

export default function Sidebar(props: Props) {
	const { view, onView } = props;
	const item = (target: View) => ({
		className: navClass(view === target),
		onClick: () => onView(target),
	});
	return (
		<aside className={props.open ? "sidebar open" : "sidebar"}>
			<div className="brand">
				<div className="brand-mark">
					<Laptop size={20} />
				</div>
				<div>
					<strong>Inventra</strong>
					<span>Aset IT</span>
				</div>
			</div>
			<nav>
				<p>MENU UTAMA</p>
				<button {...item("dashboard")}>
					<LayoutDashboard size={18} />
					Dashboard
				</button>
				<button
					className="nav-item"
					onClick={() => onView("dashboard")}
				>
					<Laptop size={18} />
					Daftar Aset
					<span className="nav-count">
						{props.assetCount}
					</span>
				</button>
				<button {...item("borrowings")}>
					<Users size={18} />
					Peminjaman
					<span className="nav-dot" />
				</button>
				<button {...item("companies")}>
					<Building2 size={18} />
					Perusahaan
				</button>
				<p>PENGATURAN</p>
				<button {...item("users")}>
					<UserRound size={18} />
					Pengguna
				</button>
				<button className="nav-item">
					<Settings size={18} />
					Pengaturan
				</button>
			</nav>
			<div className="sidebar-help">
				<CircleHelp size={19} />
				<div>
					<strong>Butuh bantuan?</strong>
					<span>Pusat bantuan</span>
				</div>
			</div>
		</aside>
	);
}
