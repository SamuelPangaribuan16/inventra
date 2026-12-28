"use client";

import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import DashboardCharts from "@/components/DashboardCharts";
import QrLabel from "@/components/QrLabel";
import AssetRequests, {
	type AssetRequestItem,
} from "@/components/AssetRequests";
import {
	csvToImportRows,
	downloadFile,
	IMPORT_TEMPLATE,
	parseCsv,
	toCsv,
} from "@/lib/csv";
import {
	ArrowDownToLine,
	ArrowUpFromLine,
	Bell,
	Building2,
	ChevronDown,
	CircleHelp,
	LayoutDashboard,
	KeyRound,
	Laptop,
	LogOut,
	Menu,
	Moon,
	PackagePlus,
	Pencil,
	Search,
	Settings,
	SlidersHorizontal,
	Sun,
	UserRound,
	Users,
	X,
} from "lucide-react";

type Status =
	| "Tersedia"
	| "Dipakai"
	| "Dipinjam"
	| "Servis"
	| "Rusak"
	| "Dihapus buku";

type Asset = {
	id: number | string;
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

const CATEGORIES = [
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
const ALL_STATUSES: Status[] = [
	"Tersedia",
	"Dipakai",
	"Dipinjam",
	"Servis",
	"Rusak",
	"Dihapus buku",
];
const PAGE_SIZE = 15;
const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
const rupiahFormat = new Intl.NumberFormat("id-ID", {
	style: "currency",
	currency: "IDR",
	maximumFractionDigits: 0,
});

type QuickFilter = "none" | "problem" | "warranty";
type AssetActionBody =
	| { action: "ASSIGN"; userId: string; notes?: string }
	| { action: "RELEASE" }
	| { action: "MARK_AVAILABLE" }
	| {
			action: "SET_STATUS";
			status: "IN_SERVICE" | "DAMAGED" | "RETIRED";
			notes?: string;
	  };

type Borrowing = {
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
	approver: { name: string } | null;
};

type BorrowableAsset = {
	id: string;
	code: string;
	name: string;
	companyId: string;
	company: { name: string };
};

type AssetHistoryItem = {
	id: string;
	action: string;
	notes: string | null;
	oldStatus: string | null;
	newStatus: string | null;
	createdAt: string;
	actor: { name: string } | null;
};

type Company = {
	id: string;
	name: string;
	code: string;
	city: string | null;
};

type ManagedUser = {
	id: string;
	name: string;
	email: string;
	role: "SUPER_ADMIN" | "ADMIN_PT" | "EMPLOYEE" | "MANAGEMENT";
	active: boolean;
	companyId: string | null;
	company: { name: string } | null;
};

type AssetAttachment = {
	id: string;
	name: string;
	mimeType: string;
	size: number;
	createdAt: string;
	downloadUrl: string;
};

const statusColor: Record<Status, string> = {
	Tersedia: "green",
	Dipakai: "blue",
	Dipinjam: "purple",
	Servis: "orange",
	Rusak: "red",
	"Dihapus buku": "gray",
};

function StatusBadge({ status }: { status: Status }) {
	return (
		<span className={`status-badge ${statusColor[status]}`}>
			<i />
			{status}
		</span>
	);
}

const historyActionLabels: Record<string, string> = {
	CREATED: "Aset ditambahkan",
	UPDATED: "Data aset diperbarui",
	ASSIGNED: "Aset diserahkan",
	RETURNED: "Aset dikembalikan",
	BORROW_REQUESTED: "Peminjaman diajukan",
	BORROW_APPROVED: "Peminjaman disetujui",
	BORROW_REJECTED: "Peminjaman ditolak",
	BORROW_RETURNED: "Aset dikembalikan dari peminjaman",
	DAMAGED: "Aset dilaporkan rusak",
	SERVICED: "Aset dikirim ke servis",
	RETIRED: "Aset dihapus buku",
};

function readTheme(): "light" | "dark" {
	return document.documentElement.dataset.theme === "dark"
		? "dark"
		: "light";
}
function subscribeTheme(callback: () => void) {
	window.addEventListener("inventra-theme", callback);
	return () => window.removeEventListener("inventra-theme", callback);
}
function applyTheme(next: "light" | "dark") {
	document.documentElement.dataset.theme = next;
	window.dispatchEvent(new Event("inventra-theme"));
}

export default function Home() {
	const [assets, setAssets] = useState<Asset[]>([]);
	const [sessionUser, setSessionUser] = useState<{
		id?: string;
		name: string;
		role: string;
	} | null>(null);
	const [logoutError, setLogoutError] = useState("");
	const [loggingOut, setLoggingOut] = useState(false);
	const [activeView, setActiveView] = useState<
		"dashboard" | "borrowings" | "companies" | "users"
	>("dashboard");
	const [companies, setCompanies] = useState<Company[]>([]);
	const [companiesLoading, setCompaniesLoading] = useState(false);
	const [companiesError, setCompaniesError] = useState("");
	const [managedUsers, setManagedUsers] = useState<ManagedUser[]>([]);
	const [companyModal, setCompanyModal] = useState(false);
	const [userModal, setUserModal] = useState(false);
	const [managementError, setManagementError] = useState("");
	const [borrowings, setBorrowings] = useState<Borrowing[]>([]);
	const [borrowModal, setBorrowModal] = useState(false);
	const [borrowAssetId, setBorrowAssetId] = useState("");
	const [borrowDueAt, setBorrowDueAt] = useState("");
	const [borrowPurpose, setBorrowPurpose] = useState("");
	const [borrowError, setBorrowError] = useState("");
	const [borrowableAssets, setBorrowableAssets] = useState<
		BorrowableAsset[]
	>([]);
	const [assetRequests, setAssetRequests] = useState<
		AssetRequestItem[]
	>([]);
	const [requestModal, setRequestModal] = useState(false);
	const [requestError, setRequestError] = useState("");
	const [selectedHistory, setSelectedHistory] = useState<
		AssetHistoryItem[]
	>([]);
	const [historyLoading, setHistoryLoading] = useState(false);
	const [selectedAttachments, setSelectedAttachments] = useState<
		AssetAttachment[]
	>([]);
	const [attachmentLoading, setAttachmentLoading] = useState(false);
	const [warningNow, setWarningNow] = useState<Date | null>(null);
	const [loginModal, setLoginModal] = useState(false);
	const [loginError, setLoginError] = useState("");
	const [authMode, setAuthMode] = useState<"login" | "register">(
		"login",
	);
	const [registrationCompanies, setRegistrationCompanies] = useState<
		Company[]
	>([]);
	const [registrationError, setRegistrationError] = useState("");
	const [registrationSuccess, setRegistrationSuccess] = useState("");
	const [search, setSearch] = useState("");
	const [company, setCompany] = useState("Semua PT");
	const [status, setStatus] = useState("Semua status");
	const [modal, setModal] = useState(false);
	const [assetError, setAssetError] = useState("");
	const [savingAsset, setSavingAsset] = useState(false);
	const [selected, setSelected] = useState<Asset | null>(null);
	const [mobileMenu, setMobileMenu] = useState(false);
	const [category, setCategory] = useState("Semua kategori");
	const [warrantyBefore, setWarrantyBefore] = useState("");
	const [sortBy, setSortBy] = useState("newest");
	const [quickFilter, setQuickFilter] = useState<QuickFilter>("none");
	const [pageState, setPageState] = useState({ key: "", page: 1 });
	const [editModal, setEditModal] = useState(false);
	const [editError, setEditError] = useState("");
	const [actionError, setActionError] = useState("");
	const [actionBusy, setActionBusy] = useState(false);
	const [assignUserId, setAssignUserId] = useState("");
	const [importModal, setImportModal] = useState(false);
	const [importRows, setImportRows] = useState<
		Record<string, string>[]
	>([]);
	const [importMessage, setImportMessage] = useState("");
	const [importErrors, setImportErrors] = useState<
		{ row: number; message: string }[]
	>([]);
	const [importing, setImporting] = useState(false);
	const [bellOpen, setBellOpen] = useState(false);
	const [passwordModal, setPasswordModal] = useState(false);
	const [passwordError, setPasswordError] = useState("");
	const [passwordSaving, setPasswordSaving] = useState(false);
	const [resetTarget, setResetTarget] = useState<ManagedUser | null>(
		null,
	);
	const [resetError, setResetError] = useState("");
	const [resetSaving, setResetSaving] = useState(false);
	const [notice, setNotice] = useState("");
	const theme = useSyncExternalStore(
		subscribeTheme,
		readTheme,
		() => "light" as const,
	);
	const pendingAssetRef = useRef<string | null>(null);

	useEffect(() => {
		const stored = window.localStorage.getItem("inventra-theme");
		applyTheme(
			stored === "dark" || stored === "light"
				? stored
				: window.matchMedia("(prefers-color-scheme: dark)")
					.matches
					? "dark"
					: "light",
		);
		pendingAssetRef.current = new URLSearchParams(
			window.location.search,
		).get("asset");
	}, []);

	function toggleTheme() {
		const next = theme === "dark" ? "light" : "dark";
		applyTheme(next);
		window.localStorage.setItem("inventra-theme", next);
	}

	useEffect(() => {
		setWarningNow(new Date());
		fetch("/api/auth/me")
			.then((response) => (response.ok ? response.json() : null))
			.then((data) => {
				if (data?.user) {
					setSessionUser(data.user);
					loadAssets();
					loadBorrowings();
					loadCompanies();
					loadUsers();
				} else {
					setLoginModal(true);
				}
			})
			.catch(() => setLoginModal(true));
	}, []);

	function handleSessionExpired() {
		setSessionUser(null);
		setSelected(null);
		setLoginError("Sesi berakhir. Silakan masuk kembali.");
		setAuthMode("login");
		setLoginModal(true);
	}

	async function loadAssets() {
		const response = await fetch("/api/assets");
		if (response.status === 401) {
			handleSessionExpired();
			return;
		}
		if (!response.ok) return;
		const data = await response.json();
		const statusMap: Record<string, Status> = {
			AVAILABLE: "Tersedia",
			ASSIGNED: "Dipakai",
			BORROWED: "Dipinjam",
			IN_SERVICE: "Servis",
			DAMAGED: "Rusak",
			RETIRED: "Dihapus buku",
		};
		const mapped: Asset[] = data.assets.map(
			(asset: {
				id: string;
				code: string;
				name: string;
				category: string;
				company: { name: string };
				holder: string | null;
				location: string | null;
				status: string;
				serialNumber: string | null;
				warrantyUntil: string | null;
				companyId: string;
				purchaseDate: string | null;
				purchasePrice: string | number | null;
				notes: string | null;
			}) => ({
				id: asset.id,
				code: asset.code,
				name: asset.name,
				category: asset.category,
				company: asset.company.name,
				companyId: asset.companyId,
				purchaseDate: asset.purchaseDate
					? asset.purchaseDate.slice(0, 10)
					: "",
				purchasePrice:
					asset.purchasePrice === null ||
					asset.purchasePrice === undefined
						? null
						: Number(asset.purchasePrice),
				notes: asset.notes || "",
				holder: asset.holder || "-",
				location: asset.location || "-",
				status: statusMap[asset.status] || "Tersedia",
				serial: asset.serialNumber || "-",
				warranty: asset.warrantyUntil
					? asset.warrantyUntil.slice(0, 10)
					: "-",
			}),
		);
		setAssets(mapped);
		// Perbarui detail yang sedang dibuka, dan buka aset dari
		// tautan QR (?asset=ID).
		setSelected((current) =>
			current
				? (mapped.find((item) => item.id === current.id) ??
					current)
				: current,
		);
		const pending = pendingAssetRef.current;
		if (pending) {
			pendingAssetRef.current = null;
			const target = mapped.find(
				(item) => String(item.id) === pending,
			);
			if (target) setSelected(target);
			window.history.replaceState(
				null,
				"",
				window.location.pathname,
			);
		}
	}

	async function loadBorrowings() {
		const response = await fetch("/api/borrowings");
		if (!response.ok) return;
		const data = await response.json();
		setBorrowings(data.borrowings);
		const requestResponse = await fetch("/api/requests");
		if (requestResponse.ok)
			setAssetRequests((await requestResponse.json()).requests);
	}

	async function submitRequest(
		event: React.FormEvent<HTMLFormElement>,
	) {
		event.preventDefault();
		setRequestError("");
		const form = new FormData(event.currentTarget);
		const response = await fetch("/api/requests", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				category: form.get("category"),
				purpose: form.get("purpose"),
				dueAt: new Date(
					String(form.get("dueAt")),
				).toISOString(),
			}),
		});
		if (!response.ok) {
			setRequestError(
				(await response.json().catch(() => null))?.message ||
					"Permintaan gagal dikirim.",
			);
			return;
		}
		setRequestModal(false);
		await loadBorrowings();
	}

	async function openBorrowModal() {
		setBorrowError("");
		setBorrowAssetId("");
		setBorrowableAssets([]);
		setBorrowModal(true);
		const response = await fetch("/api/assets/borrowable");
		if (response.status === 401) {
			setBorrowModal(false);
			handleSessionExpired();
			return;
		}
		if (!response.ok) {
			setBorrowError("Daftar aset gagal dimuat.");
			return;
		}
		const data = await response.json();
		setBorrowableAssets(data.assets);
	}

	async function loadCompanies() {
		setCompaniesLoading(true);
		setCompaniesError("");
		try {
			const response = await fetch("/api/companies");
			const data = await response.json().catch(() => null);
			if (!response.ok || !Array.isArray(data?.companies)) {
				setCompaniesError(
					data?.message || "Daftar PT gagal dimuat.",
				);
				return;
			}
			setCompanies(data.companies);
		} catch {
			setCompaniesError(
				"Tidak dapat memuat daftar PT. Coba muat ulang halaman.",
			);
		} finally {
			setCompaniesLoading(false);
		}
	}

	async function loadUsers() {
		const response = await fetch("/api/users");
		if (!response.ok) return;
		const data = await response.json();
		setManagedUsers(data.users);
	}

	async function beginRegistration() {
		setLoginError("");
		setRegistrationError("");
		setRegistrationSuccess("");
		setAuthMode("register");
		try {
			const response = await fetch("/api/auth/register");
			if (!response.ok) {
				setRegistrationError(
					"Daftar perusahaan tidak dapat dimuat. Coba lagi.",
				);
				return;
			}
			const data = await response.json();
			setRegistrationCompanies(data.companies);
		} catch {
			setRegistrationError(
				"Tidak dapat menghubungi server. Coba lagi.",
			);
		}
	}

	async function loadAssetHistory(assetId: string) {
		setHistoryLoading(true);
		const response = await fetch(`/api/assets/${assetId}/history`);
		if (response.status === 401) {
			handleSessionExpired();
			setHistoryLoading(false);
			return;
		}
		if (response.ok) {
			const data = await response.json();
			setSelectedHistory(data.history);
		} else {
			setSelectedHistory([]);
		}
		setHistoryLoading(false);
	}

	async function loadAssetAttachments(assetId: string) {
		setAttachmentLoading(true);
		const response = await fetch(
			`/api/assets/${assetId}/attachments`,
		);
		if (response.ok) {
			const data = await response.json();
			setSelectedAttachments(data.attachments);
		} else {
			setSelectedAttachments([]);
		}
		setAttachmentLoading(false);
	}

	async function uploadAttachment(assetId: string, file: File) {
		setAttachmentLoading(true);
		const formData = new FormData();
		formData.set("file", file);
		formData.set("name", file.name);
		const response = await fetch(
			`/api/assets/${assetId}/attachments`,
			{
				method: "POST",
				body: formData,
			},
		);
		if (response.ok) await loadAssetAttachments(assetId);
		setAttachmentLoading(false);
	}

	async function deleteAttachment(
		assetId: string,
		attachmentId: string,
	) {
		const response = await fetch(
			`/api/assets/${assetId}/attachments/${attachmentId}`,
			{
				method: "DELETE",
			},
		);
		if (response.ok) await loadAssetAttachments(assetId);
	}

	useEffect(() => {
		if (!selected) return;
		void loadAssetHistory(String(selected.id));
		void loadAssetAttachments(String(selected.id));
		const timer = window.setInterval(() => {
			void loadAssetHistory(String(selected.id));
		}, 15000);
		return () => window.clearInterval(timer);
	}, [selected]);

	// Muat ulang berkala agar pengajuan baru muncul di ikon lonceng
	// tanpa refresh halaman.
	const signedIn = sessionUser !== null;
	useEffect(() => {
		if (!signedIn) return;
		const timer = window.setInterval(() => {
			void loadBorrowings();
		}, 30000);
		return () => window.clearInterval(timer);
	}, [signedIn]);

	async function submitBorrowing(
		event: React.FormEvent<HTMLFormElement>,
	) {
		event.preventDefault();
		setBorrowError("");
		const response = await fetch("/api/borrowings", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				assetId: borrowAssetId,
				dueAt: new Date(borrowDueAt).toISOString(),
				purpose: borrowPurpose || undefined,
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			setBorrowError(
				data.message || "Pengajuan peminjaman gagal.",
			);
			return;
		}
		setBorrowModal(false);
		setBorrowAssetId("");
		setBorrowDueAt("");
		setBorrowPurpose("");
		await loadBorrowings();
	}

	async function decideBorrowing(
		id: string,
		action: "APPROVE" | "CONFIRM" | "REJECT" | "RETURN",
		condition?: "AVAILABLE" | "IN_SERVICE" | "DAMAGED",
	) {
		const response = await fetch(`/api/borrowings/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				action,
				...(condition ? { condition } : {}),
			}),
		});
		if (!response.ok)
			setNotice(
				(await response.json().catch(() => null))?.message ||
					"Peminjaman gagal diproses.",
			);
		await loadBorrowings();
		await loadAssets();
	}

	async function login(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setLoginError("");
		setLogoutError("");
		const form = new FormData(event.currentTarget);
		const response = await fetch("/api/auth/login", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				email: form.get("email"),
				password: form.get("password"),
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			setLoginError(data.message || "Login gagal.");
			return;
		}
		setSessionUser(data.user);
		setLoginModal(false);
		await loadAssets();
		await loadBorrowings();
		await loadCompanies();
		await loadUsers();
	}

	async function register(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setRegistrationError("");
		const form = new FormData(event.currentTarget);
		try {
			const response = await fetch("/api/auth/register", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: form.get("name"),
					email: form.get("email"),
					password: form.get("password"),
					confirmPassword: form.get("confirmPassword"),
					companyId: form.get("companyId"),
				}),
			});
			const data = await response.json();
			if (!response.ok) {
				setRegistrationError(
					data.message || "Pendaftaran gagal.",
				);
				return;
			}
			setRegistrationSuccess(data.message);
			setAuthMode("login");
		} catch {
			setRegistrationError(
				"Tidak dapat menghubungi server. Coba lagi.",
			);
		}
	}

	async function approveUser(id: string) {
		setManagementError("");
		const response = await fetch(`/api/users/${id}`, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ action: "APPROVE" }),
		});
		const data = await response.json();
		if (!response.ok) {
			setManagementError(
				data.message || "Akun tidak dapat disetujui.",
			);
			return;
		}
		await loadUsers();
	}

	async function logout() {
		setLogoutError("");
		setLoggingOut(true);
		try {
			const response = await fetch("/api/auth/logout", {
				method: "POST",
			});
			if (!response.ok) {
				setLogoutError(
					"Tidak dapat keluar. Silakan coba lagi.",
				);
				return;
			}
			setSessionUser(null);
			setAssets([]);
			setBorrowings([]);
			setAssetRequests([]);
			setCompanies([]);
			setManagedUsers([]);
			setSelected(null);
			setActiveView("dashboard");
			setAuthMode("login");
			setLoginError("");
			setLoginModal(true);
		} catch {
			setLogoutError(
				"Tidak dapat menghubungi server. Silakan coba lagi.",
			);
		} finally {
			setLoggingOut(false);
		}
	}

	const filtered = useMemo(() => {
		const now = warningNow;
		const limit = now ? new Date(now) : null;
		limit?.setDate(limit.getDate() + 90);
		const result = assets.filter((asset) => {
			const matchSearch =
				`${asset.code} ${asset.name} ${asset.serial} ${asset.holder} ${asset.location}`
					.toLowerCase()
					.includes(search.toLowerCase());
			const matchCompany =
				company === "Semua PT" || asset.company === company;
			const matchStatus =
				status === "Semua status" || asset.status === status;
			const matchCategory =
				category === "Semua kategori" ||
				asset.category === category;
			const matchWarranty =
				!warrantyBefore ||
				(asset.warranty !== "-" &&
					asset.warranty <= warrantyBefore);
			let matchQuick = true;
			if (quickFilter === "problem")
				matchQuick =
					asset.status === "Servis" ||
					asset.status === "Rusak";
			if (quickFilter === "warranty") {
				const warranty =
					asset.warranty === "-"
						? null
						: new Date(`${asset.warranty}T23:59:59`);
				matchQuick =
					!now ||
					!limit ||
					Boolean(
						warranty &&
						warranty >= now &&
						warranty <= limit,
					);
			}
			return (
				matchSearch &&
				matchCompany &&
				matchStatus &&
				matchCategory &&
				matchWarranty &&
				matchQuick
			);
		});
		const sorted = [...result];
		if (sortBy === "name")
			sorted.sort((a, b) => a.name.localeCompare(b.name, "id"));
		else if (sortBy === "code")
			sorted.sort((a, b) => a.code.localeCompare(b.code));
		else if (sortBy === "warranty")
			sorted.sort((a, b) =>
				(a.warranty === "-"
					? "9999"
					: a.warranty
				).localeCompare(
					b.warranty === "-" ? "9999" : b.warranty,
				),
			);
		else if (sortBy === "price")
			sorted.sort(
				(a, b) =>
					(b.purchasePrice ?? -1) - (a.purchasePrice ?? -1),
			);
		return sorted;
	}, [
		assets,
		search,
		company,
		status,
		category,
		warrantyBefore,
		quickFilter,
		sortBy,
		warningNow,
	]);

	const pageCount = Math.max(
		1,
		Math.ceil(filtered.length / PAGE_SIZE),
	);
	const filterKey = [
		search,
		company,
		status,
		category,
		warrantyBefore,
		quickFilter,
		sortBy,
	].join("|");
	const currentPage =
		pageState.key === filterKey
			? Math.min(pageState.page, pageCount)
			: 1;
	const setPage = (next: number) =>
		setPageState({ key: filterKey, page: next });
	const pageItems = useMemo(
		() =>
			filtered.slice(
				(currentPage - 1) * PAGE_SIZE,
				currentPage * PAGE_SIZE,
			),
		[filtered, currentPage],
	);
	const canSeePrice =
		sessionUser?.role === "SUPER_ADMIN" ||
		sessionUser?.role === "ADMIN_PT" ||
		sessionUser?.role === "MANAGEMENT";
	const isAdmin =
		sessionUser?.role === "SUPER_ADMIN" ||
		sessionUser?.role === "ADMIN_PT";

	const counts = useMemo(() => {
		const result: Record<string, number> = { all: assets.length };
		assets.forEach(
			(asset) =>
				(result[asset.status] =
					(result[asset.status] || 0) + 1),
		);
		return result;
	}, [assets]);

	const warnings = useMemo(() => {
		const now = warningNow;
		if (!now) {
			return {
				warrantySoon: 0,
				overdueBorrowings: 0,
				needsAttention:
					(counts.Servis || 0) + (counts.Rusak || 0),
			};
		}
		const limit = new Date(now);
		limit.setDate(limit.getDate() + 90);
		const warrantySoon = assets.filter((asset) => {
			if (asset.warranty === "-") return false;
			const warranty = new Date(`${asset.warranty}T23:59:59`);
			return warranty >= now && warranty <= limit;
		}).length;
		const overdueBorrowings = borrowings.filter(
			(borrowing) =>
				borrowing.status === "OVERDUE" ||
				(borrowing.status === "APPROVED" &&
					new Date(borrowing.dueAt) < now),
		).length;
		return {
			warrantySoon,
			overdueBorrowings,
			needsAttention: (counts.Servis || 0) + (counts.Rusak || 0),
		};
	}, [assets, borrowings, counts, warningNow]);

	async function addAsset(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setAssetError("");
		setSavingAsset(true);
		const form = new FormData(event.currentTarget);
		const category = String(form.get("category"));
		try {
			const response = await fetch("/api/assets", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					companyId: form.get("companyId"),
					name: form.get("name"),
					category,
					serialNumber: form.get("serial") || undefined,
					location: form.get("location") || undefined,
					warrantyUntil: form.get("warranty") || undefined,
					purchaseDate: form.get("purchaseDate") || undefined,
					purchasePrice:
						form.get("purchasePrice") || undefined,
					notes: form.get("notes") || undefined,
				}),
			});
			const data = await response.json().catch(() => null);
			if (!response.ok) {
				setAssetError(
					data?.message ||
						"Aset gagal disimpan. Periksa data lalu coba lagi.",
				);
				return;
			}
			setModal(false);
			await loadAssets();
		} catch {
			setAssetError(
				"Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.",
			);
		} finally {
			setSavingAsset(false);
		}
	}

	async function addCompany(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setManagementError("");
		const form = new FormData(event.currentTarget);
		const response = await fetch("/api/companies", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				name: form.get("name"),
				code: form.get("code"),
				city: form.get("city") || undefined,
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			setManagementError(
				data.message || "Gagal menambah perusahaan.",
			);
			return;
		}
		setCompanyModal(false);
		await loadCompanies();
	}

	async function addUser(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setManagementError("");
		const form = new FormData(event.currentTarget);
		const response = await fetch("/api/users", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				name: form.get("name"),
				email: form.get("email"),
				password: form.get("password"),
				role: form.get("role"),
				companyId: form.get("companyId") || undefined,
			}),
		});
		const data = await response.json();
		if (!response.ok) {
			setManagementError(
				data.message || "Gagal menambah pengguna.",
			);
			return;
		}
		setUserModal(false);
		await loadUsers();
	}

	async function saveEdit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!selected) return;
		setEditError("");
		setActionBusy(true);
		const form = new FormData(event.currentTarget);
		const text = (name: string) =>
			String(form.get(name) ?? "").trim();
		try {
			const response = await fetch(`/api/assets/${selected.id}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					name: text("name"),
					category: text("category"),
					serialNumber: text("serial") || null,
					location: text("location") || null,
					purchaseDate: text("purchaseDate") || null,
					purchasePrice: text("purchasePrice") || null,
					warrantyUntil: text("warranty") || null,
					notes: text("notes") || null,
				}),
			});
			const data = await response.json().catch(() => null);
			if (!response.ok) {
				setEditError(
					data?.message || "Perubahan gagal disimpan.",
				);
				return;
			}
			setEditModal(false);
			await loadAssets();
			await loadAssetHistory(String(selected.id));
		} catch {
			setEditError("Tidak dapat menghubungi server. Coba lagi.");
		} finally {
			setActionBusy(false);
		}
	}

	async function runAssetAction(
		body: AssetActionBody,
		confirmText?: string,
	) {
		if (!selected) return;
		if (confirmText && !window.confirm(confirmText)) return;
		setActionError("");
		setActionBusy(true);
		try {
			const response = await fetch(
				`/api/assets/${selected.id}/actions`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(body),
				},
			);
			const data = await response.json().catch(() => null);
			if (!response.ok) {
				setActionError(
					data?.message || "Aksi gagal dijalankan.",
				);
				return;
			}
			setAssignUserId("");
			await loadAssets();
			await loadAssetHistory(String(selected.id));
		} catch {
			setActionError(
				"Tidak dapat menghubungi server. Coba lagi.",
			);
		} finally {
			setActionBusy(false);
		}
	}

	async function changePassword(
		event: React.FormEvent<HTMLFormElement>,
	) {
		event.preventDefault();
		setPasswordError("");
		setPasswordSaving(true);
		const form = new FormData(event.currentTarget);
		try {
			const response = await fetch("/api/auth/password", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					currentPassword: form.get("currentPassword"),
					newPassword: form.get("newPassword"),
					confirmPassword: form.get("confirmPassword"),
				}),
			});
			const data = await response.json().catch(() => null);
			if (!response.ok) {
				setPasswordError(
					data?.message || "Password gagal diganti.",
				);
				return;
			}
			setPasswordModal(false);
			setNotice(data?.message || "Password berhasil diganti.");
		} catch {
			setPasswordError(
				"Tidak dapat menghubungi server. Coba lagi.",
			);
		} finally {
			setPasswordSaving(false);
		}
	}

	async function resetUserPassword(
		event: React.FormEvent<HTMLFormElement>,
	) {
		event.preventDefault();
		if (!resetTarget) return;
		setResetError("");
		setResetSaving(true);
		const form = new FormData(event.currentTarget);
		try {
			const response = await fetch(
				`/api/users/${resetTarget.id}`,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						action: "RESET_PASSWORD",
						newPassword: form.get("newPassword"),
					}),
				},
			);
			const data = await response.json().catch(() => null);
			if (!response.ok) {
				setResetError(
					data?.message || "Password gagal direset.",
				);
				return;
			}
			setNotice(
				`Password ${resetTarget.name} direset. Sampaikan password baru lewat kanal yang aman.`,
			);
			setResetTarget(null);
		} catch {
			setResetError("Tidak dapat menghubungi server. Coba lagi.");
		} finally {
			setResetSaving(false);
		}
	}

	function canResetPassword(target: ManagedUser) {
		if (!sessionUser || target.id === sessionUser.id) return false;
		if (sessionUser.role === "SUPER_ADMIN") return true;
		return (
			sessionUser.role === "ADMIN_PT" &&
			target.role === "EMPLOYEE"
		);
	}

	function exportCsv() {
		const header = [
			"Kode aset",
			"Nama",
			"Kategori",
			"PT",
			"Pemegang",
			"Lokasi",
			"Status",
			"Serial number",
			"Tanggal perolehan",
			"Garansi sampai",
			...(canSeePrice ? ["Harga perolehan"] : []),
			"Catatan",
		];
		const rows = filtered.map((asset) => [
			asset.code,
			asset.name,
			asset.category,
			asset.company,
			asset.holder,
			asset.location,
			asset.status,
			asset.serial === "-" ? "" : asset.serial,
			asset.purchaseDate,
			asset.warranty === "-" ? "" : asset.warranty,
			...(canSeePrice ? [asset.purchasePrice ?? ""] : []),
			asset.notes,
		]);
		downloadFile("daftar-aset.csv", toCsv([header, ...rows]));
	}

	async function chooseImportFile(file: File | undefined) {
		setImportMessage("");
		setImportErrors([]);
		setImportRows([]);
		if (!file) return;
		if (file.size > 1024 * 1024) {
			setImportMessage("File terlalu besar (maksimal 1 MB).");
			return;
		}
		const parsed = csvToImportRows(parseCsv(await file.text()));
		if (parsed.error) {
			setImportMessage(parsed.error);
			return;
		}
		if (parsed.rows.length > 500) {
			setImportMessage("Maksimal 500 baris per impor.");
			return;
		}
		setImportRows(parsed.rows);
		setImportMessage(`${parsed.rows.length} baris siap diimpor.`);
	}

	async function submitImport() {
		setImporting(true);
		setImportErrors([]);
		try {
			const response = await fetch("/api/assets/import", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ rows: importRows }),
			});
			const data = await response.json().catch(() => null);
			if (!data || typeof data.createdCount !== "number") {
				setImportMessage(data?.message || "Impor gagal.");
				return;
			}
			setImportErrors(data.errors || []);
			setImportMessage(
				`${data.createdCount} aset berhasil diimpor${data.errors?.length ? `, ${data.errors.length} baris ditolak` : ""}.`,
			);
			if (data.createdCount > 0) {
				setImportRows([]);
				await loadAssets();
			}
		} catch {
			setImportMessage(
				"Tidak dapat menghubungi server. Coba lagi.",
			);
		} finally {
			setImporting(false);
		}
	}

	// Pengajuan antar-PT yang menunggu keputusan pengguna ini
	// (pemilik aset).
	const incomingRequests = borrowings.filter(
		(borrowing) => borrowing.canDecide && borrowing.crossCompany,
	);
	const notifications = [
		...assetRequests
			.filter((item) => item.canSource)
			.map((item) => ({
				key: `need-${item.id}`,
				text: `${item.requester.name} butuh ${item.category}${item.latest ? " (pengajuan sebelumnya ditolak)" : ""}`,
				run: () => setActiveView("borrowings"),
			})),
		...borrowings
			.filter((borrowing) => borrowing.canConfirm)
			.map((borrowing) => ({
				key: `confirm-${borrowing.id}`,
				text: `${borrowing.asset.name} untuk ${borrowing.borrower.name} menunggu ACC Anda`,
				run: () => setActiveView("borrowings"),
			})),
		...incomingRequests.map((borrowing) => ({
			key: `request-${borrowing.id}`,
			text: `${borrowing.borrower.company?.name ?? borrowing.borrower.name} mengajukan pinjam ${borrowing.asset.name} (${borrowing.asset.code})`,
			run: () => setActiveView("borrowings"),
		})),
		warnings.needsAttention > 0 && {
			key: "problem",
			text: `${warnings.needsAttention} aset rusak atau servis`,
			run: () => {
				setActiveView("dashboard");
				setQuickFilter("problem");
			},
		},
		warnings.overdueBorrowings > 0 && {
			key: "overdue",
			text: `${warnings.overdueBorrowings} peminjaman terlambat`,
			run: () => setActiveView("borrowings"),
		},
		warnings.warrantySoon > 0 && {
			key: "warranty",
			text: `${warnings.warrantySoon} garansi habis dalam 90 hari`,
			run: () => {
				setActiveView("dashboard");
				setQuickFilter("warranty");
			},
		},
	].filter(Boolean) as {
		key: string;
		text: string;
		run: () => void;
	}[];

	return (
		<div className="app-shell">
			{mobileMenu && (
				<button
					className="sidebar-overlay"
					aria-label="Tutup menu"
					onClick={() => setMobileMenu(false)}
				/>
			)}
			<aside className={mobileMenu ? "sidebar open" : "sidebar"}>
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
					<button
						className={
							activeView === "dashboard"
								? "nav-item active"
								: "nav-item"
						}
						onClick={() => setActiveView("dashboard")}
					>
						<LayoutDashboard size={18} />
						Dashboard
					</button>
					<button
						className={
							activeView === "dashboard"
								? "nav-item"
								: "nav-item"
						}
						onClick={() => setActiveView("dashboard")}
					>
						<Laptop size={18} />
						Daftar Aset
						<span className="nav-count">
							{assets.length}
						</span>
					</button>
					<button
						className={
							activeView === "borrowings"
								? "nav-item active"
								: "nav-item"
						}
						onClick={() => setActiveView("borrowings")}
					>
						<Users size={18} />
						Peminjaman
						<span className="nav-dot" />
					</button>
					<button
						className={
							activeView === "companies"
								? "nav-item active"
								: "nav-item"
						}
						onClick={() => setActiveView("companies")}
					>
						<Building2 size={18} />
						Perusahaan
					</button>
					<p>PENGATURAN</p>
					<button
						className={
							activeView === "users"
								? "nav-item active"
								: "nav-item"
						}
						onClick={() => setActiveView("users")}
					>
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

			<main>
				<header className="topbar">
					<button
						className="mobile-menu"
						aria-label="Menu"
						onClick={() => setMobileMenu(true)}
					>
						<Menu size={21} />
					</button>
					<div>
						<h1>
							{activeView === "dashboard"
								? "Dashboard"
								: activeView === "borrowings"
									? "Peminjaman"
									: activeView === "companies"
										? "Perusahaan"
										: "Pengguna"}
						</h1>
						<p>
							{activeView === "dashboard"
								? "Ringkasan inventaris aset IT semua perusahaan"
								: activeView === "borrowings"
									? "Pengajuan, persetujuan, tenggat, dan pengembalian aset"
									: activeView === "companies"
										? "Kelola daftar perusahaan peserta inventaris"
										: "Kelola akun dan hak akses pengguna"}
						</p>
					</div>
					<div className="top-actions">
						<button
							className="icon-button"
							aria-label={
								theme === "dark"
									? "Mode terang"
									: "Mode gelap"
							}
							title={
								theme === "dark"
									? "Mode terang"
									: "Mode gelap"
							}
							onClick={toggleTheme}
						>
							{theme === "dark" ? (
								<Sun size={18} />
							) : (
								<Moon size={18} />
							)}
						</button>
						<div className="bell-wrap">
							<button
								className="icon-button"
								aria-label="Notifikasi"
								aria-expanded={bellOpen}
								onClick={() =>
									setBellOpen((open) => !open)
								}
							>
								<Bell size={19} />
								{notifications.length > 0 && <span />}
							</button>
							{bellOpen && (
								<div className="bell-menu" role="menu">
									<strong>Notifikasi</strong>
									{notifications.map((item) => (
										<button
											key={item.key}
											role="menuitem"
											onClick={() => {
												item.run();
												setBellOpen(false);
											}}
										>
											{item.text}
										</button>
									))}
									{notifications.length === 0 && (
										<p>
											Tidak ada peringatan saat
											ini.
										</p>
									)}
								</div>
							)}
						</div>
						<div className="profile">
							<div className="avatar">
								{sessionUser?.name
									.split(" ")
									.map((word) => word[0])
									.slice(0, 2)
									.join("") || "--"}
							</div>
							<div>
								<strong>
									{sessionUser?.name || "Belum login"}
								</strong>
								<span>Inventra account</span>
							</div>
							<ChevronDown size={16} />
						</div>
						{sessionUser && !DEMO_MODE && (
							<button
								className="logout-button"
								onClick={() => {
									setPasswordError("");
									setPasswordModal(true);
								}}
							>
								<KeyRound size={15} />
								Ganti password
							</button>
						)}
						{sessionUser && (
							<button
								className="logout-button"
								onClick={logout}
								disabled={loggingOut}
							>
								<LogOut size={15} />
								{loggingOut ? "Keluar..." : "Keluar"}
							</button>
						)}
					</div>
					{logoutError && (
						<div className="logout-error" role="alert">
							{logoutError}
						</div>
					)}
				</header>
				{DEMO_MODE && (
					<div className="demo-banner" role="note">
						Mode demo: data contoh. Pendaftaran, pengelolaan
						akun, dan unggah lampiran dimatikan.
					</div>
				)}
				{notice && (
					<div className="notice-bar" role="status">
						<span>{notice}</span>
						<button
							type="button"
							onClick={() => setNotice("")}
							aria-label="Tutup pemberitahuan"
						>
							<X size={15} />
						</button>
					</div>
				)}

				<section className="content">
					{activeView === "dashboard" ? (
						<>
							<div className="metric-grid">
								<article className="metric-card">
									<div className="metric-icon navy">
										<Laptop size={21} />
									</div>
									<div>
										<span>Total aset</span>
										<strong>{counts.all}</strong>
										<small>Semua perusahaan</small>
									</div>
								</article>
								<article className="metric-card">
									<div className="metric-icon green">
										<Laptop size={21} />
									</div>
									<div>
										<span>Tersedia</span>
										<strong>
											{counts.Tersedia || 0}
										</strong>
										<small>Siap dipakai</small>
									</div>
								</article>
								<article className="metric-card">
									<div className="metric-icon blue">
										<Laptop size={21} />
									</div>
									<div>
										<span>Dipakai</span>
										<strong>
											{counts.Dipakai || 0}
										</strong>
										<small>Memiliki pemegang</small>
									</div>
								</article>
								<article className="metric-card">
									<div className="metric-icon orange">
										<SlidersHorizontal size={21} />
									</div>
									<div>
										<span>Perlu perhatian</span>
										<strong>
											{(counts.Servis || 0) +
												(counts.Rusak || 0)}
										</strong>
										<small>Servis & rusak</small>
									</div>
								</article>
								<article className="metric-card warning-card">
									<div className="metric-icon purple">
										<Bell size={21} />
									</div>
									<div>
										<span>Peringatan garansi</span>
										<strong>
											{warnings.warrantySoon}
										</strong>
										<small>
											Habis dalam 90 hari
										</small>
									</div>
								</article>
								<article className="metric-card warning-card">
									<div className="metric-icon red">
										<Users size={21} />
									</div>
									<div>
										<span>
											Peminjaman terlambat
										</span>
										<strong>
											{warnings.overdueBorrowings}
										</strong>
										<small>
											Sudah melewati tenggat
										</small>
									</div>
								</article>
							</div>

							{(warnings.warrantySoon > 0 ||
								warnings.needsAttention > 0 ||
								warnings.overdueBorrowings > 0) && (
								<section className="attention-panel">
									<div className="attention-title">
										<div>
											<Bell size={18} />
											<strong>
												Perlu perhatian
											</strong>
										</div>
										<span>
											{warnings.warrantySoon +
												warnings.needsAttention +
												warnings.overdueBorrowings}{" "}
											indikator
										</span>
									</div>
									<div className="attention-list">
										{warnings.needsAttention >
											0 && (
											<button
												onClick={() => {
													setQuickFilter(
														"problem",
													);
													setStatus(
														"Semua status",
													);
												}}
											>
												<i className="attention-dot red-dot" />
												<div>
													<strong>
														{
															warnings.needsAttention
														}{" "}
														aset rusak atau
														servis
													</strong>
													<span>
														Butuh tindak
														lanjut dari tim
														IT
													</span>
												</div>
											</button>
										)}
										{warnings.overdueBorrowings >
											0 && (
											<button
												onClick={() =>
													setActiveView(
														"borrowings",
													)
												}
											>
												<i className="attention-dot purple-dot" />
												<div>
													<strong>
														{
															warnings.overdueBorrowings
														}{" "}
														peminjaman
														terlambat
													</strong>
													<span>
														Lihat daftar dan
														proses
														pengembalian
													</span>
												</div>
											</button>
										)}
										{warnings.warrantySoon > 0 && (
											<button
												onClick={() => {
													setQuickFilter(
														"warranty",
													);
													setStatus(
														"Semua status",
													);
												}}
											>
												<i className="attention-dot orange-dot" />
												<div>
													<strong>
														{
															warnings.warrantySoon
														}{" "}
														garansi akan
														habis
													</strong>
													<span>
														Dalam rentang 90
														hari ke depan
													</span>
												</div>
											</button>
										)}
									</div>
								</section>
							)}

							<DashboardCharts
								assets={assets.map((asset) => ({
									status: asset.status,
									category: asset.category,
									company: asset.company,
									price: asset.purchasePrice,
								}))}
								showValue={canSeePrice}
							/>

							<section className="panel">
								<div className="panel-header">
									<div>
										<h2>Daftar aset</h2>
										<p>
											{filtered.length} aset
											ditampilkan
										</p>
									</div>
									<div className="header-actions">
										<button
											className="secondary-button"
											onClick={exportCsv}
											aria-label="Ekspor CSV"
										>
											<ArrowDownToLine
												size={17}
											/>
											Ekspor CSV
										</button>
										{isAdmin && (
											<button
												className="secondary-button"
												onClick={() => {
													setImportMessage(
														"",
													);
													setImportErrors([]);
													setImportRows([]);
													setImportModal(
														true,
													);
												}}
												aria-label="Impor CSV"
											>
												<ArrowUpFromLine
													size={17}
												/>
												Impor CSV
											</button>
										)}
										{(sessionUser?.role ===
											"SUPER_ADMIN" ||
											sessionUser?.role ===
												"ADMIN_PT") && (
											<button
												className="primary-button"
												onClick={() => {
													setAssetError("");
													setModal(true);
												}}
											>
												<PackagePlus
													size={17}
												/>
												Tambah aset
											</button>
										)}
									</div>
								</div>
								<div className="filters">
									<label className="search-box">
										<Search size={18} />
										<input
											value={search}
											onChange={(event) =>
												setSearch(
													event.target.value,
												)
											}
											placeholder="Cari aset, kode, atau serial..."
										/>
									</label>
									<select
										value={company}
										onChange={(event) =>
											setCompany(
												event.target.value,
											)
										}
									>
										<option>Semua PT</option>
										{companies.map((item) => (
											<option key={item.id}>
												{item.name}
											</option>
										))}
									</select>
									<select
										value={status}
										onChange={(event) =>
											setStatus(
												event.target.value,
											)
										}
										aria-label="Filter status"
									>
										<option>Semua status</option>
										{ALL_STATUSES.map((item) => (
											<option key={item}>
												{item}
											</option>
										))}
									</select>
									<select
										value={category}
										onChange={(event) =>
											setCategory(
												event.target.value,
											)
										}
										aria-label="Filter kategori"
									>
										<option>Semua kategori</option>
										{CATEGORIES.map((item) => (
											<option key={item}>
												{item}
											</option>
										))}
									</select>
									<label className="date-filter">
										Garansi s.d.
										<input
											type="date"
											value={warrantyBefore}
											onChange={(event) =>
												setWarrantyBefore(
													event.target.value,
												)
											}
										/>
									</label>
									<select
										value={sortBy}
										onChange={(event) =>
											setSortBy(
												event.target.value,
											)
										}
										aria-label="Urutkan"
									>
										<option value="newest">
											Terbaru
										</option>
										<option value="name">
											Nama A–Z
										</option>
										<option value="code">
											Kode aset
										</option>
										<option value="warranty">
											Garansi terdekat
										</option>
										{canSeePrice && (
											<option value="price">
												Harga tertinggi
											</option>
										)}
									</select>
								</div>
								{quickFilter !== "none" && (
									<div className="quick-filter">
										Filter cepat:{" "}
										<b>
											{quickFilter === "problem"
												? "Aset servis atau rusak"
												: "Garansi habis dalam 90 hari"}
										</b>
										<button
											type="button"
											onClick={() =>
												setQuickFilter("none")
											}
										>
											Hapus filter
										</button>
									</div>
								)}
								<div className="table-wrap">
									<table>
										<thead>
											<tr>
												<th>Kode aset</th>
												<th>Nama aset</th>
												<th>Perusahaan</th>
												<th>Pemegang</th>
												<th>Lokasi</th>
												<th>Status</th>
												<th />
											</tr>
										</thead>
										<tbody>
											{pageItems.map((asset) => (
												<tr
													key={asset.id}
													onClick={() =>
														setSelected(
															asset,
														)
													}
												>
													<td>
														<strong className="asset-code">
															{asset.code}
														</strong>
														<small>
															{
																asset.category
															}
														</small>
													</td>
													<td>
														<strong>
															{asset.name}
														</strong>
														<small>
															{
																asset.serial
															}
														</small>
													</td>
													<td>
														{asset.company.replace(
															"PT ",
															"",
														)}
													</td>
													<td>
														{asset.holder}
													</td>
													<td>
														{asset.location}
													</td>
													<td>
														<StatusBadge
															status={
																asset.status
															}
														/>
													</td>
													<td>
														<button
															className="row-action"
															aria-label="Detail"
														>
															•••
														</button>
													</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
								<div className="asset-cards">
									{pageItems.map((asset) => (
										<button
											type="button"
											className="asset-card"
											key={asset.id}
											onClick={() =>
												setSelected(asset)
											}
										>
											<div>
												<strong>
													{asset.name}
												</strong>
												<span>
													{asset.code} ·{" "}
													{asset.category}
												</span>
											</div>
											<StatusBadge
												status={asset.status}
											/>
											<small>
												{asset.company.replace(
													"PT ",
													"",
												)}{" "}
												· {asset.location} ·{" "}
												{asset.holder}
											</small>
										</button>
									))}
								</div>
								{filtered.length === 0 && (
									<div className="empty-state">
										{assets.length === 0
											? "Belum ada aset. Tambahkan aset pertama atau impor dari CSV."
											: "Tidak ada aset yang cocok dengan filter."}
									</div>
								)}
								{pageCount > 1 && (
									<div className="pagination">
										<button
											type="button"
											className="secondary-button"
											disabled={currentPage <= 1}
											onClick={() =>
												setPage(currentPage - 1)
											}
										>
											Sebelumnya
										</button>
										<span>
											Halaman {currentPage} dari{" "}
											{pageCount}
										</span>
										<button
											type="button"
											className="secondary-button"
											disabled={
												currentPage >= pageCount
											}
											onClick={() =>
												setPage(currentPage + 1)
											}
										>
											Berikutnya
										</button>
									</div>
								)}
							</section>
						</>
					) : activeView === "borrowings" ? (
						<section className="panel">
							<div className="panel-header">
								<div>
									<h2>Daftar peminjaman</h2>
									<p>
										{borrowings.length} pengajuan
										ditemukan
									</p>
								</div>
								{sessionUser?.role !== "MANAGEMENT" && (
									<div className="header-actions">
										{sessionUser?.role ===
											"EMPLOYEE" && (
											<button
												className="secondary-button"
												onClick={() => {
													setRequestError("");
													setRequestModal(
														true,
													);
												}}
											>
												<PackagePlus
													size={17}
												/>
												Minta barang
											</button>
										)}
										<button
											className="primary-button"
											onClick={openBorrowModal}
										>
											<Users size={17} />
											Ajukan peminjaman
										</button>
									</div>
								)}
							</div>
							<AssetRequests
								requests={assetRequests}
								onChanged={loadBorrowings}
							/>
							<div className="borrowing-list">
								{borrowings.map((borrowing) => (
									<article
										className="borrowing-card"
										key={borrowing.id}
									>
										<div className="borrowing-main">
											<strong>
												{borrowing.asset.name}
											</strong>
											<span>
												{borrowing.asset.code} -
												milik{" "}
												{
													borrowing.asset
														.company.name
												}
											</span>
											<p>
												{borrowing.purpose ||
													"Tanpa tujuan peminjaman"}
											</p>
										</div>
										<div className="borrowing-meta">
											<span>Peminjam</span>
											<strong>
												{
													borrowing.borrower
														.name
												}
												{borrowing.borrower
													.company
													? ` (${borrowing.borrower.company.name})`
													: ""}
											</strong>
											<span>Tenggat</span>
											<strong>
												{new Date(
													borrowing.dueAt,
												).toLocaleDateString(
													"id-ID",
													{
														day: "numeric",
														month: "short",
														year: "numeric",
													},
												)}
											</strong>
										</div>
										<div className="borrowing-actions">
											<span
												className={`borrow-status ${borrowing.status.toLowerCase()}`}
											>
												{borrowing.status ===
												"PENDING"
													? "Menunggu"
													: borrowing.status ===
														  "OWNER_APPROVED"
														? "Menunggu ACC"
														: borrowing.status ===
															  "APPROVED"
															? "Disetujui"
															: borrowing.status ===
																  "OVERDUE"
																? "Terlambat"
																: borrowing.status ===
																	  "REJECTED"
																	? "Ditolak"
																	: "Kembali"}
											</span>
											{borrowing.canDecide && (
												<>
													<button
														className="secondary-button"
														onClick={() =>
															decideBorrowing(
																borrowing.id,
																"REJECT",
															)
														}
													>
														Tolak
													</button>
													<button
														className="primary-button"
														onClick={() =>
															decideBorrowing(
																borrowing.id,
																"APPROVE",
															)
														}
													>
														Setujui
													</button>
												</>
											)}
											{borrowing.canCancel && (
												<button
													className="secondary-button"
													onClick={() =>
														decideBorrowing(
															borrowing.id,
															"REJECT",
														)
													}
												>
													Batalkan
												</button>
											)}
											{borrowing.canConfirm && (
												<button
													className="primary-button"
													onClick={() =>
														decideBorrowing(
															borrowing.id,
															"CONFIRM",
														)
													}
												>
													ACC peminjaman
												</button>
											)}
											{borrowing.canReturn && (
												<>
													<button
														className="secondary-button"
														onClick={() =>
															decideBorrowing(
																borrowing.id,
																"RETURN",
																"DAMAGED",
															)
														}
													>
														Rusak
													</button>
													<button
														className="secondary-button"
														onClick={() =>
															decideBorrowing(
																borrowing.id,
																"RETURN",
																"IN_SERVICE",
															)
														}
													>
														Servis
													</button>
													<button
														className="primary-button"
														onClick={() =>
															decideBorrowing(
																borrowing.id,
																"RETURN",
																"AVAILABLE",
															)
														}
													>
														Kembalikan
													</button>
												</>
											)}
										</div>
									</article>
								))}
								{borrowings.length === 0 && (
									<div className="empty-state">
										Belum ada pengajuan peminjaman.
									</div>
								)}
							</div>
						</section>
					) : activeView === "companies" ? (
						<section className="panel">
							<div className="panel-header">
								<div>
									<h2>Daftar perusahaan</h2>
									<p>
										{companies.length} perusahaan
										terdaftar
									</p>
								</div>
								{sessionUser?.role ===
									"SUPER_ADMIN" && (
									<div className="header-actions">
										<button
											className="primary-button"
											onClick={() => {
												setManagementError("");
												setCompanyModal(true);
											}}
										>
											<Building2 size={17} />
											Tambah PT
										</button>
									</div>
								)}
							</div>
							<div className="management-grid">
								{companies.map((item) => (
									<article
										className="management-card"
										key={item.id}
									>
										<div className="management-icon">
											<Building2 size={19} />
										</div>
										<div>
											<strong>{item.name}</strong>
											<span>
												{item.city ||
													"Kota belum diisi"}
											</span>
										</div>
										<b>{item.code}</b>
									</article>
								))}
								{companies.length === 0 && (
									<div className="empty-state">
										Belum ada perusahaan yang dapat
										diakses.
									</div>
								)}
							</div>
						</section>
					) : (
						<section className="panel">
							<div className="panel-header">
								<div>
									<h2>Daftar pengguna</h2>
									<p>
										{managedUsers.length} akun
										terdaftar
									</p>
								</div>
								{!DEMO_MODE &&
									(sessionUser?.role ===
										"SUPER_ADMIN" ||
										sessionUser?.role ===
											"ADMIN_PT") && (
									<div className="header-actions">
										<button
											className="primary-button"
											onClick={() => {
												setManagementError(
													"",
												);
												setUserModal(true);
											}}
										>
											<UserRound size={17} />
												Tambah pengguna
										</button>
									</div>
								)}
							</div>
							{managementError && (
								<div className="management-error">
									{managementError}
								</div>
							)}
							<div className="management-list">
								{managedUsers.map((item) => (
									<article
										className="management-card user-card"
										key={item.id}
									>
										<div className="avatar">
											{item.name
												.split(" ")
												.map((word) => word[0])
												.slice(0, 2)
												.join("")}
										</div>
										<div>
											<strong>{item.name}</strong>
											<span>{item.email}</span>
										</div>
										<span className="role-badge">
											{item.role === "SUPER_ADMIN"
												? "Super Admin"
												: item.role ===
													  "ADMIN_PT"
													? "Admin PT"
													: item.role ===
														  "EMPLOYEE"
														? "Karyawan"
														: "Manajemen"}
										</span>
										<small>
											{item.company?.name ||
												"Semua PT"}
										</small>
										<div className="user-controls">
											<span
												className={
													item.active
														? "user-state active"
														: "user-state pending"
												}
											>
												{item.active
													? "Aktif"
													: "Menunggu persetujuan"}
											</span>
											{!DEMO_MODE &&
												!item.active &&
												item.role ===
													"EMPLOYEE" && (
												<button
													className="primary-button"
													onClick={() =>
														approveUser(
															item.id,
														)
													}
												>
														Setujui
												</button>
											)}
											{!DEMO_MODE &&
												canResetPassword(
													item,
												) && (
												<button
													className="secondary-button small"
													onClick={() => {
														setResetError(
															"",
														);
														setResetTarget(
															item,
														);
													}}
												>
													<KeyRound
														size={13}
													/>
														Reset password
												</button>
											)}
										</div>
									</article>
								))}
								{managedUsers.length === 0 && (
									<div className="empty-state">
										Belum ada pengguna yang dapat
										dikelola.
									</div>
								)}
							</div>
						</section>
					)}
				</section>
			</main>

			{loginModal && (
				<div className="modal-backdrop login-backdrop">
					<div className="modal login-modal">
						<div className="login-brand">
							<div className="brand-mark">
								<Laptop size={20} />
							</div>
							<div>
								<strong>Inventra</strong>
								<span>Inventaris Aset IT</span>
							</div>
						</div>
						{authMode === "login" ? (
							<form onSubmit={login}>
								<h2>Masuk ke akun</h2>
								<p>
									Masukkan email dan password akun
									Anda.
								</p>
								{registrationSuccess && (
									<div className="registration-success">
										{registrationSuccess}
									</div>
								)}
								{loginError && (
									<div className="login-error">
										{loginError}
									</div>
								)}
								<label>
									Email
									<input
										name="email"
										type="email"
										required
										autoComplete="username"
									/>
								</label>
								<label>
									Password
									<input
										name="password"
										type="password"
										required
										autoComplete="current-password"
									/>
								</label>
								<button
									type="submit"
									className="primary-button login-submit"
								>
									Masuk
								</button>
								{!DEMO_MODE && (
									<button
										type="button"
										className="auth-switch"
										onClick={beginRegistration}
									>
										Belum punya akun? Daftar sebagai
										karyawan
									</button>
								)}
							</form>
						) : (
							<form onSubmit={register}>
								<h2>Daftar akun karyawan</h2>
								<p>
									Akun baru perlu disetujui Admin PT
									sebelum dapat digunakan.
								</p>
								{registrationError && (
									<div className="login-error">
										{registrationError}
									</div>
								)}
								<label>
									Nama lengkap
									<input
										name="name"
										required
										minLength={2}
										maxLength={120}
										autoComplete="name"
									/>
								</label>
								<label>
									Email
									<input
										name="email"
										type="email"
										required
										autoComplete="email"
									/>
								</label>
								<label>
									Perusahaan
									<select
										name="companyId"
										required
										defaultValue=""
									>
										<option value="" disabled>
											Pilih PT
										</option>
										{registrationCompanies.map(
											(item) => (
												<option
													key={item.id}
													value={item.id}
												>
													{item.name}
												</option>
											),
										)}
									</select>
								</label>
								<label>
									Password
									<input
										name="password"
										type="password"
										required
										minLength={10}
										maxLength={128}
										autoComplete="new-password"
									/>
								</label>
								<label>
									Konfirmasi password
									<input
										name="confirmPassword"
										type="password"
										required
										minLength={10}
										maxLength={128}
										autoComplete="new-password"
									/>
								</label>
								<button
									type="submit"
									className="primary-button login-submit"
									disabled={
										registrationCompanies.length ===
										0
									}
								>
									Daftar
								</button>
								<button
									type="button"
									className="auth-switch"
									onClick={() => {
										setAuthMode("login");
										setRegistrationError("");
									}}
								>
									Kembali ke login
								</button>
							</form>
						)}
					</div>
				</div>
			)}

			{passwordModal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setPasswordModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Ganti password</h2>
								<p>
									Sesi di perangkat lain akan berakhir
								</p>
							</div>
							<button
								onClick={() => setPasswordModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={changePassword}>
							{passwordError && (
								<div className="login-error">
									{passwordError}
								</div>
							)}
							<label>
								Password saat ini
								<input
									name="currentPassword"
									type="password"
									required
									autoComplete="current-password"
									maxLength={128}
								/>
							</label>
							<label>
								Password baru
								<input
									name="newPassword"
									type="password"
									required
									minLength={10}
									maxLength={128}
									autoComplete="new-password"
								/>
							</label>
							<label>
								Konfirmasi password baru
								<input
									name="confirmPassword"
									type="password"
									required
									minLength={10}
									maxLength={128}
									autoComplete="new-password"
								/>
							</label>
							<p className="form-hint">
								Minimal 10 karakter dan berbeda dari
								password saat ini.
							</p>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() =>
										setPasswordModal(false)
									}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
									disabled={passwordSaving}
								>
									{passwordSaving
										? "Menyimpan..."
										: "Ganti password"}
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{resetTarget && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setResetTarget(null)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Reset password</h2>
								<p>
									{resetTarget.name} ·{" "}
									{resetTarget.email}
								</p>
							</div>
							<button
								onClick={() => setResetTarget(null)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={resetUserPassword}>
							{resetError && (
								<div className="login-error">
									{resetError}
								</div>
							)}
							<label>
								Password baru
								<input
									name="newPassword"
									type="password"
									required
									minLength={10}
									maxLength={128}
									autoComplete="new-password"
								/>
							</label>
							<p className="form-hint">
								Pengguna akan keluar dari semua
								perangkat. Sampaikan password baru lewat
								kanal yang aman, dan minta pengguna
								menggantinya setelah masuk.
							</p>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() => setResetTarget(null)}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
									disabled={resetSaving}
								>
									{resetSaving
										? "Menyimpan..."
										: "Reset password"}
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{companyModal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setCompanyModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Tambah perusahaan</h2>
								<p>Daftarkan PT baru ke sistem</p>
							</div>
							<button
								onClick={() => setCompanyModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={addCompany}>
							{managementError && (
								<div className="login-error">
									{managementError}
								</div>
							)}
							<label>
								Nama perusahaan
								<input
									name="name"
									required
									placeholder="Contoh: PT Nusantara Sejahtera"
								/>
							</label>
							<div className="form-grid">
								<label>
									Kode PT
									<input
										name="code"
										required
										maxLength={8}
										placeholder="Contoh: NSA"
									/>
								</label>
								<label>
									Kota
									<input
										name="city"
										placeholder="Contoh: Jakarta"
									/>
								</label>
							</div>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() =>
										setCompanyModal(false)
									}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
								>
									Simpan
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{userModal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setUserModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Tambah pengguna</h2>
								<p>
									Buat akun dengan peran dan cakupan
									PT
								</p>
							</div>
							<button
								onClick={() => setUserModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={addUser}>
							{managementError && (
								<div className="login-error">
									{managementError}
								</div>
							)}
							<label>
								Nama lengkap
								<input
									name="name"
									required
									minLength={2}
								/>
							</label>
							<label>
								Email
								<input
									name="email"
									type="email"
									required
								/>
							</label>
							<label>
								Password
								<input
									name="password"
									type="password"
									required
									minLength={10}
								/>
							</label>
							<div className="form-grid">
								<label>
									Peran
									<select
										name="role"
										required
										defaultValue="EMPLOYEE"
									>
										{sessionUser?.role ===
											"SUPER_ADMIN" && (
											<option value="SUPER_ADMIN">
												Super Admin
											</option>
										)}
										{sessionUser?.role ===
											"SUPER_ADMIN" && (
											<option value="ADMIN_PT">
												Admin PT
											</option>
										)}
										<option value="EMPLOYEE">
											Karyawan
										</option>
										{sessionUser?.role ===
											"SUPER_ADMIN" && (
											<option value="MANAGEMENT">
												Manajemen
											</option>
										)}
									</select>
								</label>
								<label>
									Perusahaan
									<select name="companyId">
										{sessionUser?.role ===
										"ADMIN_PT" ? (
												<option value="">
												PT sendiri
												</option>
											) : (
												<>
													<option value="">
													Pilih PT
													</option>
													{companies.map(
														(item) => (
															<option
																key={
																	item.id
																}
																value={
																	item.id
																}
															>
																{item.name}
															</option>
														),
													)}
												</>
											)}
									</select>
								</label>
							</div>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() => setUserModal(false)}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
								>
									Simpan
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{requestModal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setRequestModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Minta barang</h2>
								<p>
									Admin PT akan mencarikan asetnya,
									termasuk dari PT lain
								</p>
							</div>
							<button
								onClick={() => setRequestModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={submitRequest}>
							{requestError && (
								<div className="login-error">
									{requestError}
								</div>
							)}
							<label>
								Jenis barang
								<select
									name="category"
									required
									defaultValue=""
								>
									<option value="" disabled>
										Pilih jenis barang
									</option>
									{CATEGORIES.map((item) => (
										<option key={item}>
											{item}
										</option>
									))}
								</select>
							</label>
							<label>
								Dipakai sampai
								<input
									name="dueAt"
									type="datetime-local"
									required
								/>
							</label>
							<label>
								Keperluan
								<input
									name="purpose"
									maxLength={500}
									required
									placeholder="Contoh: HP untuk tugas lapangan"
								/>
							</label>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() =>
										setRequestModal(false)
									}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
								>
									Kirim
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{borrowModal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setBorrowModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Ajukan peminjaman</h2>
								<p>
									Pilih aset tersedia dan tenggat
									pengembalian
								</p>
							</div>
							<button
								onClick={() => setBorrowModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={submitBorrowing}>
							{borrowError && (
								<div className="login-error">
									{borrowError}
								</div>
							)}
							<label>
								Aset
								<select
									value={borrowAssetId}
									onChange={(event) =>
										setBorrowAssetId(
											event.target.value,
										)
									}
									required
								>
									<option value="">
										Pilih aset tersedia
									</option>
									{[
										...new Map(
											borrowableAssets.map(
												(asset) => [
													asset.companyId,
													asset.company.name,
												],
											),
										),
									].map(
										([companyId, companyName]) => (
											<optgroup
												key={companyId}
												label={companyName}
											>
												{borrowableAssets
													.filter(
														(asset) =>
															asset.companyId ===
															companyId,
													)
													.map((asset) => (
														<option
															key={
																asset.id
															}
															value={
																asset.id
															}
														>
															{asset.code}{" "}
															-{" "}
															{asset.name}
														</option>
													))}
											</optgroup>
										),
									)}
								</select>
							</label>
							<label>
								Tenggat pengembalian
								<input
									type="datetime-local"
									value={borrowDueAt}
									onChange={(event) =>
										setBorrowDueAt(
											event.target.value,
										)
									}
									required
								/>
							</label>
							<label>
								Tujuan peminjaman
								<input
									value={borrowPurpose}
									onChange={(event) =>
										setBorrowPurpose(
											event.target.value,
										)
									}
									placeholder="Contoh: Rapat di cabang lain"
								/>
							</label>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() =>
										setBorrowModal(false)
									}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
								>
									Ajukan
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{modal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Tambah aset baru</h2>
								<p>Kode aset dibuat otomatis</p>
							</div>
							<button
								onClick={() => setModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form onSubmit={addAsset}>
							{assetError && (
								<div className="login-error">
									{assetError}
								</div>
							)}
							<label>
								Nama aset
								<input
									name="name"
									required
									placeholder="Contoh: Laptop Staf Admin"
								/>
							</label>
							<div className="form-grid">
								<label>
									Perusahaan
									<select
										name="companyId"
										required
										defaultValue=""
										disabled={
											companiesLoading ||
											companies.length === 0 ||
											Boolean(companiesError)
										}
									>
										<option value="" disabled>
											{companiesLoading
												? "Memuat daftar PT..."
												: "Pilih PT pemilik aset"}
										</option>
										{companies.map((item) => (
											<option
												key={item.id}
												value={item.id}
											>
												{item.name}
											</option>
										))}
									</select>
								</label>
								<label>
									Kategori
									<select name="category" required>
										{CATEGORIES.map((item) => (
											<option key={item}>
												{item}
											</option>
										))}
									</select>
								</label>
							</div>
							{companiesError ? (
								<div className="login-error">
									{companiesError}
								</div>
							) : companies.length === 0 &&
							  !companiesLoading ? (
									<p className="form-hint">
									Belum ada PT aktif. Super Admin
									perlu menambahkan PT terlebih dahulu
									di menu Perusahaan.
									</p>
								) : null}
							<div className="form-grid">
								<label>
									Serial number
									<input
										name="serial"
										placeholder="Opsional"
									/>
								</label>
								<label>
									Garansi sampai
									<input
										name="warranty"
										type="date"
									/>
								</label>
							</div>
							<div className="form-grid">
								<label>
									Tanggal perolehan
									<input
										name="purchaseDate"
										type="date"
									/>
								</label>
								<label>
									Harga perolehan (Rp)
									<input
										name="purchasePrice"
										type="number"
										min="0"
										step="1"
										placeholder="Opsional"
									/>
								</label>
							</div>
							<label>
								Lokasi atau ruangan
								<input
									name="location"
									placeholder="Contoh: Jakarta - Lantai 2"
								/>
							</label>
							<label>
								Catatan
								<input
									name="notes"
									maxLength={1000}
									placeholder="Opsional"
								/>
							</label>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() => setModal(false)}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
									disabled={
										savingAsset ||
										companiesLoading ||
										companies.length === 0 ||
										Boolean(companiesError)
									}
								>
									{savingAsset
										? "Menyimpan..."
										: "Simpan aset"}
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{editModal && selected && (
				<div
					className="modal-backdrop edit-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setEditModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Ubah data aset</h2>
								<p>{selected.code}</p>
							</div>
							<button
								onClick={() => setEditModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<form
							onSubmit={saveEdit}
							key={String(selected.id)}
						>
							{editError && (
								<div className="login-error">
									{editError}
								</div>
							)}
							<label>
								Nama aset
								<input
									name="name"
									required
									defaultValue={selected.name}
								/>
							</label>
							<div className="form-grid">
								<label>
									Kategori
									<select
										name="category"
										defaultValue={selected.category}
									>
										{CATEGORIES.map((item) => (
											<option key={item}>
												{item}
											</option>
										))}
									</select>
								</label>
								<label>
									Serial number
									<input
										name="serial"
										defaultValue={
											selected.serial === "-"
												? ""
												: selected.serial
										}
									/>
								</label>
							</div>
							<div className="form-grid">
								<label>
									Tanggal perolehan
									<input
										name="purchaseDate"
										type="date"
										defaultValue={
											selected.purchaseDate
										}
									/>
								</label>
								<label>
									Harga perolehan (Rp)
									<input
										name="purchasePrice"
										type="number"
										min="0"
										step="1"
										defaultValue={
											selected.purchasePrice ?? ""
										}
									/>
								</label>
							</div>
							<div className="form-grid">
								<label>
									Garansi sampai
									<input
										name="warranty"
										type="date"
										defaultValue={
											selected.warranty === "-"
												? ""
												: selected.warranty
										}
									/>
								</label>
								<label>
									Lokasi
									<input
										name="location"
										defaultValue={
											selected.location === "-"
												? ""
												: selected.location
										}
									/>
								</label>
							</div>
							<label>
								Catatan
								<input
									name="notes"
									maxLength={1000}
									defaultValue={selected.notes}
								/>
							</label>
							<div className="modal-actions">
								<button
									type="button"
									className="secondary-button"
									onClick={() => setEditModal(false)}
								>
									Batal
								</button>
								<button
									type="submit"
									className="primary-button"
									disabled={actionBusy}
								>
									{actionBusy
										? "Menyimpan..."
										: "Simpan perubahan"}
								</button>
							</div>
						</form>
					</div>
				</div>
			)}

			{importModal && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setImportModal(false)
					}
				>
					<div className="modal">
						<div className="modal-header">
							<div>
								<h2>Impor aset dari CSV</h2>
								<p>
									Maksimal 500 baris, kode aset dibuat
									otomatis
								</p>
							</div>
							<button
								onClick={() => setImportModal(false)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<div className="import-body">
							<p className="form-hint">
								Kolom wajib: <b>kode_pt</b>, <b>nama</b>
								, <b>kategori</b>. Kolom lain opsional.
								Format tanggal YYYY-MM-DD. Excel: simpan
								sebagai CSV.
							</p>
							<button
								type="button"
								className="secondary-button"
								onClick={() =>
									downloadFile(
										"template-impor-aset.csv",
										IMPORT_TEMPLATE,
									)
								}
							>
								<ArrowDownToLine size={15} />
								Unduh template
							</button>
							<label className="attachment-upload">
								<input
									type="file"
									accept=".csv,text/csv"
									onChange={(event) => {
										void chooseImportFile(
											event.target.files?.[0],
										);
										event.target.value = "";
									}}
								/>
								<ArrowUpFromLine size={15} /> Pilih file
								CSV
							</label>
							{importMessage && (
								<div
									className={
										importErrors.length
											? "login-error"
											: "registration-success"
									}
								>
									{importMessage}
								</div>
							)}
							{importErrors.length > 0 && (
								<ul className="import-errors">
									{importErrors
										.slice(0, 20)
										.map((item) => (
											<li
												key={`${item.row}-${item.message}`}
											>
												Baris {item.row}:{" "}
												{item.message}
											</li>
										))}
									{importErrors.length > 20 && (
										<li>
											… dan{" "}
											{importErrors.length - 20}{" "}
											lainnya
										</li>
									)}
								</ul>
							)}
						</div>
						<div className="modal-actions import-actions">
							<button
								type="button"
								className="secondary-button"
								onClick={() => setImportModal(false)}
							>
								Tutup
							</button>
							<button
								type="button"
								className="primary-button"
								disabled={
									importRows.length === 0 || importing
								}
								onClick={submitImport}
							>
								{importing
									? "Mengimpor..."
									: `Impor ${importRows.length || ""} baris`}
							</button>
						</div>
					</div>
				</div>
			)}

			{selected && (
				<div
					className="modal-backdrop"
					role="presentation"
					onMouseDown={(event) =>
						event.target === event.currentTarget &&
						setSelected(null)
					}
				>
					<div className="modal detail-modal">
						<div className="modal-header">
							<div>
								<h2>{selected.name}</h2>
								<p>{selected.code}</p>
							</div>
							<button
								onClick={() => setSelected(null)}
								aria-label="Tutup"
							>
								<X size={20} />
							</button>
						</div>
						<div className="detail-status">
							<StatusBadge status={selected.status} />
							{isAdmin && (
								<button
									type="button"
									className="secondary-button small"
									onClick={() => {
										setEditError("");
										setEditModal(true);
									}}
								>
									<Pencil size={13} />
									Ubah data
								</button>
							)}
						</div>
						<dl>
							<div>
								<dt>Perusahaan</dt>
								<dd>{selected.company}</dd>
							</div>
							<div>
								<dt>Kategori</dt>
								<dd>{selected.category}</dd>
							</div>
							<div>
								<dt>Pemegang</dt>
								<dd>{selected.holder}</dd>
							</div>
							<div>
								<dt>Lokasi</dt>
								<dd>{selected.location}</dd>
							</div>
							<div>
								<dt>Serial number</dt>
								<dd>{selected.serial}</dd>
							</div>
							<div>
								<dt>Garansi sampai</dt>
								<dd>
									{selected.warranty === "-"
										? "-"
										: new Date(
											`${selected.warranty}T00:00:00`,
										).toLocaleDateString(
											"id-ID",
											{
												day: "numeric",
												month: "long",
												year: "numeric",
											},
										)}
								</dd>
							</div>
							<div>
								<dt>Tanggal perolehan</dt>
								<dd>
									{selected.purchaseDate
										? new Date(
											`${selected.purchaseDate}T00:00:00`,
										).toLocaleDateString(
											"id-ID",
											{
												day: "numeric",
												month: "long",
												year: "numeric",
											},
										)
										: "-"}
								</dd>
							</div>
							{canSeePrice && (
								<div>
									<dt>Harga perolehan</dt>
									<dd>
										{selected.purchasePrice === null
											? "-"
											: rupiahFormat.format(
												selected.purchasePrice,
											)}
									</dd>
								</div>
							)}
							{selected.notes && (
								<div className="dl-wide">
									<dt>Catatan</dt>
									<dd>{selected.notes}</dd>
								</div>
							)}
						</dl>
						<QrLabel
							assetId={String(selected.id)}
							code={selected.code}
							name={selected.name}
							company={selected.company}
						/>
						{isAdmin && (
							<div className="action-panel">
								<strong>Tindakan aset</strong>
								{actionError && (
									<div className="login-error">
										{actionError}
									</div>
								)}
								<div className="action-row">
									{selected.status === "Tersedia" && (
										<>
											<select
												value={assignUserId}
												onChange={(event) =>
													setAssignUserId(
														event.target
															.value,
													)
												}
												aria-label="Pilih pemegang"
											>
												<option value="">
													Pilih pemegang…
												</option>
												{managedUsers
													.filter(
														(item) =>
															item.active &&
															item.companyId ===
																selected.companyId &&
															(item.role ===
																"EMPLOYEE" ||
																item.role ===
																	"ADMIN_PT"),
													)
													.map((item) => (
														<option
															key={
																item.id
															}
															value={
																item.id
															}
														>
															{item.name}
														</option>
													))}
											</select>
											<button
												type="button"
												className="primary-button small"
												disabled={
													!assignUserId ||
													actionBusy
												}
												onClick={() =>
													runAssetAction({
														action: "ASSIGN",
														userId: assignUserId,
													})
												}
											>
												Serahkan
											</button>
										</>
									)}
									{selected.status === "Dipakai" && (
										<button
											type="button"
											className="secondary-button small"
											disabled={actionBusy}
											onClick={() =>
												runAssetAction(
													{
														action: "RELEASE",
													},
													`Lepas aset dari ${selected.holder}?`,
												)
											}
										>
											Lepas dari pemegang
										</button>
									)}
									{(selected.status === "Servis" ||
										selected.status ===
											"Rusak") && (
										<button
											type="button"
											className="primary-button small"
											disabled={actionBusy}
											onClick={() =>
												runAssetAction({
													action: "MARK_AVAILABLE",
												})
											}
										>
											Tandai tersedia
										</button>
									)}
									{selected.status !== "Dipinjam" &&
										selected.status !==
											"Dihapus buku" &&
										selected.status !==
											"Servis" && (
										<button
											type="button"
											className="secondary-button small"
											disabled={actionBusy}
											onClick={() =>
												runAssetAction({
													action: "SET_STATUS",
													status: "IN_SERVICE",
												})
											}
										>
												Kirim servis
										</button>
									)}
									{selected.status !== "Dipinjam" &&
										selected.status !==
											"Dihapus buku" &&
										selected.status !== "Rusak" && (
										<button
											type="button"
											className="secondary-button small"
											disabled={actionBusy}
											onClick={() =>
												runAssetAction({
													action: "SET_STATUS",
													status: "DAMAGED",
												})
											}
										>
												Laporkan rusak
										</button>
									)}
									{selected.status !== "Dipinjam" &&
										selected.status !==
											"Dihapus buku" && (
										<button
											type="button"
											className="danger-button small"
											disabled={actionBusy}
											onClick={() =>
												runAssetAction(
													{
														action: "SET_STATUS",
														status: "RETIRED",
													},
													"Hapus buku aset ini? Aset tidak akan dapat dipinjam lagi.",
												)
											}
										>
												Hapus buku
										</button>
									)}
								</div>
							</div>
						)}
						<div className="history-title">
							<strong>Lampiran aset</strong>
							<span>
								{attachmentLoading
									? "Memuat..."
									: `${selectedAttachments.length} file`}
							</span>
						</div>
						<div className="attachment-section">
							{!DEMO_MODE &&
								(sessionUser?.role === "SUPER_ADMIN" ||
									sessionUser?.role ===
										"ADMIN_PT") && (
								<label className="attachment-upload">
									<input
										type="file"
										accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
										onChange={(event) => {
											const file =
													event.target
														.files?.[0];
											if (file)
												void uploadAttachment(
													String(
														selected.id,
													),
													file,
												);
											event.target.value = "";
										}}
									/>
									<ArrowDownToLine size={15} />{" "}
										Unggah lampiran
								</label>
							)}
							{selectedAttachments.map((attachment) => (
								<div
									className="attachment-row"
									key={attachment.id}
								>
									<div>
										<strong>
											{attachment.name}
										</strong>
										<span>
											{Math.max(
												1,
												Math.round(
													attachment.size /
														1024,
												),
											)}{" "}
											KB -{" "}
											{new Date(
												attachment.createdAt,
											).toLocaleDateString(
												"id-ID",
											)}
										</span>
									</div>
									<a href={attachment.downloadUrl}>
										Unduh
									</a>
									{!DEMO_MODE &&
										(sessionUser?.role ===
											"SUPER_ADMIN" ||
											sessionUser?.role ===
												"ADMIN_PT") && (
										<button
											type="button"
											onClick={() =>
												deleteAttachment(
													String(
														selected.id,
													),
													attachment.id,
												)
											}
										>
												Hapus
										</button>
									)}
								</div>
							))}
							{selectedAttachments.length === 0 &&
								!attachmentLoading && (
								<p className="attachment-empty">
										Belum ada foto atau nota untuk
										aset ini.
								</p>
							)}
						</div>
						<div className="history-title">
							<strong>Riwayat terakhir</strong>
							<span>
								{historyLoading
									? "Memuat..."
									: "Diperbarui otomatis"}
							</span>
						</div>
						{selectedHistory.length === 0 &&
							!historyLoading && (
							<div className="timeline empty-timeline">
								<div>
									<strong>
											Belum ada riwayat
									</strong>
									<p>
											Perubahan aset akan tercatat
											di sini.
									</p>
								</div>
							</div>
						)}
						{selectedHistory.map((item) => (
							<div className="timeline" key={item.id}>
								<i />
								<div>
									<strong>
										{historyActionLabels[
											item.action
										] || item.action}
									</strong>
									<p>
										{item.notes ||
											`Dicatat oleh ${item.actor?.name || "Sistem"}`}
									</p>
									<small>
										{item.actor?.name
											? `${item.actor.name} - `
											: ""}
										{new Date(
											item.createdAt,
										).toLocaleString("id-ID", {
											day: "numeric",
											month: "short",
											year: "numeric",
											hour: "2-digit",
											minute: "2-digit",
										})}
									</small>
								</div>
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
