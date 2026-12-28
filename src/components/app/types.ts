export type Status =
	| "Tersedia"
	| "Dipakai"
	| "Dipinjam"
	| "Servis"
	| "Rusak"
	| "Dihapus buku";

export type Asset = {
	id: string;
	code: string;
	name: string;
	category: string;
	company: string;
	companyId: string;
	holder: string;
	location: string;
	status: Status;
	serial: string;
	warranty: string;
	purchaseDate: string;
	purchasePrice: number | null;
	notes: string;
};

export type Borrowing = {
	id: string;
	status:
		| "PENDING"
		| "OWNER_APPROVED"
		| "APPROVED"
		| "REJECTED"
		| "RETURNED"
		| "OVERDUE";
	dueAt: string;
	purpose: string | null;
	canDecide: boolean;
	canConfirm: boolean;
	canCancel: boolean;
	canReturn: boolean;
	crossCompany: boolean;
	asset: {
		id: string;
		code: string;
		name: string;
		companyId: string;
		company: { name: string };
	};
	borrower: {
		id: string;
		name: string;
		email: string;
		company: { name: string } | null;
	};
};

export type Company = {
	id: string;
	name: string;
	code: string;
	city: string | null;
};

export type ManagedUser = {
	id: string;
	name: string;
	email: string;
	role: "SUPER_ADMIN" | "ADMIN_PT" | "EMPLOYEE" | "MANAGEMENT";
	active: boolean;
	companyId: string | null;
	company: { name: string } | null;
};

export type SessionUser = { id?: string; name: string; role: string };

export type View = "dashboard" | "borrowings" | "companies" | "users";

export const CATEGORIES = [
	"Laptop",
	"HP",
	"PC Desktop",
	"Monitor",
	"Printer",
	"Jaringan",
	"Furnitur",
	"Aksesoris",
	"Lainnya",
];

export const ALL_STATUSES: Status[] = [
	"Tersedia",
	"Dipakai",
	"Dipinjam",
	"Servis",
	"Rusak",
	"Dihapus buku",
];

export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export function isAdmin(user: SessionUser | null) {
	return user?.role === "SUPER_ADMIN" || user?.role === "ADMIN_PT";
}

export function canSeePrice(user: SessionUser | null) {
	return isAdmin(user) || user?.role === "MANAGEMENT";
}

export function initials(name: string) {
	return name
		.split(" ")
		.map((word) => word[0])
		.slice(0, 2)
		.join("");
}

export function formatDate(
	value: string,
	month: "short" | "long" = "short",
) {
	return new Date(value).toLocaleDateString("id-ID", {
		day: "numeric",
		month,
		year: "numeric",
	});
}
