"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  Bell,
  Building2,
  ChevronDown,
  CircleHelp,
  LayoutDashboard,
  Laptop,
  LogOut,
  Menu,
  PackagePlus,
  Search,
  Settings,
  SlidersHorizontal,
  UserRound,
  Users,
  X,
} from "lucide-react";

type Status = "Tersedia" | "Dipakai" | "Dipinjam" | "Servis" | "Rusak" | "Dihapus buku";

type Asset = {
  id: number | string;
  code: string;
  name: string;
  category: string;
  company: string;
  holder: string;
  location: string;
  status: Status;
  serial: string;
  warranty: string;
};

type Borrowing = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "RETURNED" | "OVERDUE";
  dueAt: string;
  purpose: string | null;
  asset: {
    id: string;
    code: string;
    name: string;
    company: { name: string };
  };
  borrower: { id: string; name: string; email: string };
  approver: { name: string } | null;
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

const initialAssets: Asset[] = [
  { id: 1, code: "MJA-LPT-004", name: "Laptop Staf Admin", category: "Laptop", company: "PT Maju Jaya Abadi", holder: "Andi Pratama", location: "Jakarta - Lantai 2", status: "Dipakai", serial: "SN-DLX-552190", warranty: "2027-05-18" },
  { id: 2, code: "MJA-MON-011", name: "Monitor Dell 24\"", category: "Monitor", company: "PT Maju Jaya Abadi", holder: "-", location: "Gudang IT", status: "Tersedia", serial: "SN-MON-818204", warranty: "2026-12-20" },
  { id: 3, code: "BSL-LPT-002", name: "Laptop Keuangan", category: "Laptop", company: "PT Berkah Sinar Lestari", holder: "Dewi Kusuma", location: "Surabaya - Ruang Keuangan", status: "Dipakai", serial: "SN-LEN-339102", warranty: "2027-02-10" },
  { id: 4, code: "BSL-PRN-002", name: "Printer Epson L3210", category: "Printer", company: "PT Berkah Sinar Lestari", holder: "-", location: "Surabaya - Gudang", status: "Servis", serial: "SN-EPS-440281", warranty: "2026-12-02" },
  { id: 5, code: "KSM-NTW-006", name: "Switch Aruba 48 Port", category: "Jaringan", company: "PT Karya Sejahtera Mandiri", holder: "-", location: "Bandung - Server Room", status: "Rusak", serial: "SN-ARU-730112", warranty: "2026-11-28" },
  { id: 6, code: "KSM-PCD-003", name: "PC Rakitan Admin", category: "PC Desktop", company: "PT Karya Sejahtera Mandiri", holder: "Rina Saputri", location: "Bandung - Lantai 1", status: "Dipakai", serial: "SN-PC-921008", warranty: "2027-08-11" },
];

const statusColor: Record<Status, string> = {
  Tersedia: "green",
  Dipakai: "blue",
  Dipinjam: "purple",
  Servis: "orange",
  Rusak: "red",
  "Dihapus buku": "gray",
};

function StatusBadge({ status }: { status: Status }) {
  return <span className={`status-badge ${statusColor[status]}`}><i />{status}</span>;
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

export default function Home() {
  const [assets, setAssets] = useState(initialAssets);
  const [sessionUser, setSessionUser] = useState<{ name: string; role: string } | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [activeView, setActiveView] = useState<"dashboard" | "borrowings" | "companies" | "users">("dashboard");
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
  const [selectedHistory, setSelectedHistory] = useState<AssetHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedAttachments, setSelectedAttachments] = useState<AssetAttachment[]>([]);
  const [attachmentLoading, setAttachmentLoading] = useState(false);
  const [warningNow, setWarningNow] = useState<Date | null>(null);
  const [loginModal, setLoginModal] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [registrationCompanies, setRegistrationCompanies] = useState<Company[]>([]);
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

  useEffect(() => {
    setWarningNow(new Date());
    fetch("/api/auth/me")
      .then((response) => response.ok ? response.json() : null)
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

  async function loadAssets() {
    const response = await fetch("/api/assets");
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
    setAssets(data.assets.map((asset: {
      id: string; code: string; name: string; category: string;
      company: { name: string }; holder: string | null; location: string | null;
      status: string; serialNumber: string | null; warrantyUntil: string | null;
    }) => ({
      id: asset.id,
      code: asset.code,
      name: asset.name,
      category: asset.category,
      company: asset.company.name,
      holder: asset.holder || "-",
      location: asset.location || "-",
      status: statusMap[asset.status] || "Tersedia",
      serial: asset.serialNumber || "-",
      warranty: asset.warrantyUntil ? asset.warrantyUntil.slice(0, 10) : "-",
    })));
  }

  async function loadBorrowings() {
    const response = await fetch("/api/borrowings");
    if (!response.ok) return;
    const data = await response.json();
    setBorrowings(data.borrowings);
  }

  async function loadCompanies() {
    setCompaniesLoading(true);
    setCompaniesError("");
    try {
      const response = await fetch("/api/companies");
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.companies)) {
        setCompaniesError(data?.message || "Daftar PT gagal dimuat.");
        return;
      }
      setCompanies(data.companies);
    } catch {
      setCompaniesError("Tidak dapat memuat daftar PT. Coba muat ulang halaman.");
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
        setRegistrationError("Daftar perusahaan tidak dapat dimuat. Coba lagi.");
        return;
      }
      const data = await response.json();
      setRegistrationCompanies(data.companies);
    } catch {
      setRegistrationError("Tidak dapat menghubungi server. Coba lagi.");
    }
  }

  async function loadAssetHistory(assetId: string) {
    setHistoryLoading(true);
    const response = await fetch(`/api/assets/${assetId}/history`);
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
    const response = await fetch(`/api/assets/${assetId}/attachments`);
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
    const response = await fetch(`/api/assets/${assetId}/attachments`, {
      method: "POST",
      body: formData,
    });
    if (response.ok) await loadAssetAttachments(assetId);
    setAttachmentLoading(false);
  }

  async function deleteAttachment(assetId: string, attachmentId: string) {
    const response = await fetch(`/api/assets/${assetId}/attachments/${attachmentId}`, {
      method: "DELETE",
    });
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

  async function submitBorrowing(event: React.FormEvent<HTMLFormElement>) {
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
      setBorrowError(data.message || "Pengajuan peminjaman gagal.");
      return;
    }
    setBorrowModal(false);
    setBorrowAssetId("");
    setBorrowDueAt("");
    setBorrowPurpose("");
    await loadBorrowings();
  }

  async function decideBorrowing(id: string, action: "APPROVE" | "REJECT" | "RETURN", condition?: "AVAILABLE" | "IN_SERVICE" | "DAMAGED") {
    const response = await fetch(`/api/borrowings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(condition ? { condition } : {}) }),
    });
    if (response.ok) {
      await loadBorrowings();
      await loadAssets();
    }
  }

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError("");
    setLogoutError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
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
        setRegistrationError(data.message || "Pendaftaran gagal.");
        return;
      }
      setRegistrationSuccess(data.message);
      setAuthMode("login");
    } catch {
      setRegistrationError("Tidak dapat menghubungi server. Coba lagi.");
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
      setManagementError(data.message || "Akun tidak dapat disetujui.");
      return;
    }
    await loadUsers();
  }

  async function logout() {
    setLogoutError("");
    setLoggingOut(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setLogoutError("Tidak dapat keluar. Silakan coba lagi.");
        return;
      }
      setSessionUser(null);
      setAssets([]);
      setBorrowings([]);
      setCompanies([]);
      setManagedUsers([]);
      setSelected(null);
      setActiveView("dashboard");
      setAuthMode("login");
      setLoginError("");
      setLoginModal(true);
    } catch {
      setLogoutError("Tidak dapat menghubungi server. Silakan coba lagi.");
    } finally {
      setLoggingOut(false);
    }
  }

  const filtered = useMemo(() => assets.filter((asset) => {
    const matchSearch = `${asset.code} ${asset.name} ${asset.serial}`.toLowerCase().includes(search.toLowerCase());
    const matchCompany = company === "Semua PT" || asset.company === company;
    const matchStatus = status === "Semua status" || asset.status === status;
    return matchSearch && matchCompany && matchStatus;
  }), [assets, search, company, status]);

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: assets.length };
    assets.forEach((asset) => result[asset.status] = (result[asset.status] || 0) + 1);
    return result;
  }, [assets]);

  const warnings = useMemo(() => {
    const now = warningNow;
    if (!now) {
      return { warrantySoon: 0, overdueBorrowings: 0, needsAttention: (counts.Servis || 0) + (counts.Rusak || 0) };
    }
    const limit = new Date(now);
    limit.setDate(limit.getDate() + 90);
    const warrantySoon = assets.filter((asset) => {
      if (asset.warranty === "-") return false;
      const warranty = new Date(`${asset.warranty}T23:59:59`);
      return warranty >= now && warranty <= limit;
    }).length;
    const overdueBorrowings = borrowings.filter((borrowing) =>
      borrowing.status === "OVERDUE"
      || (borrowing.status === "APPROVED" && new Date(borrowing.dueAt) < now)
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
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setAssetError(data?.message || "Aset gagal disimpan. Periksa data lalu coba lagi.");
        return;
      }
      setModal(false);
      await loadAssets();
    } catch {
      setAssetError("Tidak dapat menghubungi server. Periksa koneksi lalu coba lagi.");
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
      setManagementError(data.message || "Gagal menambah perusahaan.");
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
      setManagementError(data.message || "Gagal menambah pengguna.");
      return;
    }
    setUserModal(false);
    await loadUsers();
  }

  function exportCsv() {
    const header = ["Kode aset", "Nama", "Kategori", "PT", "Pemegang", "Lokasi", "Status"];
    const rows = filtered.map((asset) => [asset.code, asset.name, asset.category, asset.company, asset.holder, asset.location, asset.status]);
    const csv = [header, ...rows].map((row) => row.map((value) => `"${value}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "daftar-aset.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="app-shell">
      {mobileMenu && <button className="sidebar-overlay" aria-label="Tutup menu" onClick={() => setMobileMenu(false)} />}
      <aside className={mobileMenu ? "sidebar open" : "sidebar"}>
        <div className="brand">
          <div className="brand-mark"><Laptop size={20} /></div>
          <div><strong>Inventra</strong><span>Aset IT</span></div>
        </div>
        <nav>
          <p>MENU UTAMA</p>
          <button className={activeView === "dashboard" ? "nav-item active" : "nav-item"} onClick={() => setActiveView("dashboard")}><LayoutDashboard size={18} />Dashboard</button>
          <button className={activeView === "dashboard" ? "nav-item" : "nav-item"} onClick={() => setActiveView("dashboard")}><Laptop size={18} />Daftar Aset<span className="nav-count">{assets.length}</span></button>
          <button className={activeView === "borrowings" ? "nav-item active" : "nav-item"} onClick={() => setActiveView("borrowings")}><Users size={18} />Peminjaman<span className="nav-dot" /></button>
          <button className={activeView === "companies" ? "nav-item active" : "nav-item"} onClick={() => setActiveView("companies")}><Building2 size={18} />Perusahaan</button>
          <p>PENGATURAN</p>
          <button className={activeView === "users" ? "nav-item active" : "nav-item"} onClick={() => setActiveView("users")}><UserRound size={18} />Pengguna</button>
          <button className="nav-item"><Settings size={18} />Pengaturan</button>
        </nav>
        <div className="sidebar-help">
          <CircleHelp size={19} />
          <div><strong>Butuh bantuan?</strong><span>Pusat bantuan</span></div>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <button className="mobile-menu" aria-label="Menu" onClick={() => setMobileMenu(true)}><Menu size={21} /></button>
          <div>
            <h1>{activeView === "dashboard" ? "Dashboard" : activeView === "borrowings" ? "Peminjaman" : activeView === "companies" ? "Perusahaan" : "Pengguna"}</h1>
            <p>{activeView === "dashboard" ? "Ringkasan inventaris aset IT semua perusahaan" : activeView === "borrowings" ? "Pengajuan, persetujuan, tenggat, dan pengembalian aset" : activeView === "companies" ? "Kelola daftar perusahaan peserta inventaris" : "Kelola akun dan hak akses pengguna"}</p>
          </div>
          <div className="top-actions">
            <button className="icon-button" aria-label="Notifikasi"><Bell size={19} /><span /></button>
            <div className="profile">
              <div className="avatar">{sessionUser?.name.split(" ").map((word) => word[0]).slice(0, 2).join("") || "--"}</div>
              <div><strong>{sessionUser?.name || "Belum login"}</strong><span>Inventra account</span></div>
              <ChevronDown size={16} />
            </div>
            {sessionUser && (
              <button className="logout-button" onClick={logout} disabled={loggingOut}>
                <LogOut size={15} />{loggingOut ? "Keluar..." : "Keluar"}
              </button>
            )}
          </div>
          {logoutError && <div className="logout-error" role="alert">{logoutError}</div>}
        </header>

        <section className="content">
          {activeView === "dashboard" ? (
          <>
          <div className="metric-grid">
            <article className="metric-card">
              <div className="metric-icon navy"><Laptop size={21} /></div>
              <div><span>Total aset</span><strong>{counts.all}</strong><small>Semua perusahaan</small></div>
            </article>
            <article className="metric-card">
              <div className="metric-icon green"><Laptop size={21} /></div>
              <div><span>Tersedia</span><strong>{counts.Tersedia || 0}</strong><small>Siap dipakai</small></div>
            </article>
            <article className="metric-card">
              <div className="metric-icon blue"><Laptop size={21} /></div>
              <div><span>Dipakai</span><strong>{counts.Dipakai || 0}</strong><small>Memiliki pemegang</small></div>
            </article>
            <article className="metric-card">
              <div className="metric-icon orange"><SlidersHorizontal size={21} /></div>
              <div><span>Perlu perhatian</span><strong>{(counts.Servis || 0) + (counts.Rusak || 0)}</strong><small>Servis & rusak</small></div>
            </article>
            <article className="metric-card warning-card">
              <div className="metric-icon purple"><Bell size={21} /></div>
              <div><span>Peringatan garansi</span><strong>{warnings.warrantySoon}</strong><small>Habis dalam 90 hari</small></div>
            </article>
            <article className="metric-card warning-card">
              <div className="metric-icon red"><Users size={21} /></div>
              <div><span>Peminjaman terlambat</span><strong>{warnings.overdueBorrowings}</strong><small>Sudah melewati tenggat</small></div>
            </article>
          </div>

          {(warnings.warrantySoon > 0 || warnings.needsAttention > 0 || warnings.overdueBorrowings > 0) && (
            <section className="attention-panel">
              <div className="attention-title">
                <div><Bell size={18} /><strong>Perlu perhatian</strong></div>
                <span>{warnings.warrantySoon + warnings.needsAttention + warnings.overdueBorrowings} indikator</span>
              </div>
              <div className="attention-list">
                {warnings.needsAttention > 0 && (
                  <button onClick={() => setStatus("Semua status")}>
                    <i className="attention-dot red-dot" />
                    <div><strong>{warnings.needsAttention} aset rusak atau servis</strong><span>Butuh tindak lanjut dari tim IT</span></div>
                  </button>
                )}
                {warnings.overdueBorrowings > 0 && (
                  <button onClick={() => setActiveView("borrowings")}>
                    <i className="attention-dot purple-dot" />
                    <div><strong>{warnings.overdueBorrowings} peminjaman terlambat</strong><span>Lihat daftar dan proses pengembalian</span></div>
                  </button>
                )}
                {warnings.warrantySoon > 0 && (
                  <button onClick={() => setStatus("Semua status")}>
                    <i className="attention-dot orange-dot" />
                    <div><strong>{warnings.warrantySoon} garansi akan habis</strong><span>Dalam rentang 90 hari ke depan</span></div>
                  </button>
                )}
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-header">
              <div><h2>Daftar aset</h2><p>{filtered.length} aset ditampilkan</p></div>
              <div className="header-actions">
                <button className="secondary-button" onClick={exportCsv}><ArrowDownToLine size={17} />Ekspor CSV</button>
                {(sessionUser?.role === "SUPER_ADMIN" || sessionUser?.role === "ADMIN_PT") && (
                  <button className="primary-button" onClick={() => { setAssetError(""); setModal(true); }}><PackagePlus size={17} />Tambah aset</button>
                )}
              </div>
            </div>
            <div className="filters">
              <label className="search-box"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari aset, kode, atau serial..." /></label>
              <select value={company} onChange={(event) => setCompany(event.target.value)}>
                <option>Semua PT</option>
                {companies.map((item) => <option key={item.id}>{item.name}</option>)}
              </select>
              <select value={status} onChange={(event) => setStatus(event.target.value)}>
                <option>Semua status</option>
                <option>Tersedia</option><option>Dipakai</option><option>Dipinjam</option><option>Servis</option><option>Rusak</option>
              </select>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Kode aset</th><th>Nama aset</th><th>Perusahaan</th><th>Pemegang</th><th>Lokasi</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {filtered.map((asset) => (
                    <tr key={asset.id} onClick={() => setSelected(asset)}>
                      <td><strong className="asset-code">{asset.code}</strong><small>{asset.category}</small></td>
                      <td><strong>{asset.name}</strong><small>{asset.serial}</small></td>
                      <td>{asset.company.replace("PT ", "")}</td>
                      <td>{asset.holder}</td>
                      <td>{asset.location}</td>
                      <td><StatusBadge status={asset.status} /></td>
                      <td><button className="row-action" aria-label="Detail">•••</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length === 0 && <div className="empty-state">Tidak ada aset yang cocok dengan filter.</div>}
          </section>
          </>
          ) : activeView === "borrowings" ? (
          <section className="panel">
            <div className="panel-header">
              <div><h2>Daftar peminjaman</h2><p>{borrowings.length} pengajuan ditemukan</p></div>
              {sessionUser?.role !== "MANAGEMENT" && (
                <div className="header-actions">
                  <button className="primary-button" onClick={() => setBorrowModal(true)}><Users size={17} />Ajukan peminjaman</button>
                </div>
              )}
            </div>
            <div className="borrowing-list">
              {borrowings.map((borrowing) => (
                <article className="borrowing-card" key={borrowing.id}>
                  <div className="borrowing-main">
                    <strong>{borrowing.asset.name}</strong>
                    <span>{borrowing.asset.code} - {borrowing.asset.company.name}</span>
                    <p>{borrowing.purpose || "Tanpa tujuan peminjaman"}</p>
                  </div>
                  <div className="borrowing-meta">
                    <span>Peminjam</span><strong>{borrowing.borrower.name}</strong>
                    <span>Tenggat</span><strong>{new Date(borrowing.dueAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</strong>
                  </div>
                  <div className="borrowing-actions">
                    <span className={`borrow-status ${borrowing.status.toLowerCase()}`}>{borrowing.status === "PENDING" ? "Menunggu" : borrowing.status === "APPROVED" ? "Disetujui" : borrowing.status === "OVERDUE" ? "Terlambat" : borrowing.status === "REJECTED" ? "Ditolak" : "Kembali"}</span>
                    {(sessionUser?.role === "SUPER_ADMIN" || sessionUser?.role === "ADMIN_PT") && borrowing.status === "PENDING" && (
                      <>
                        <button className="secondary-button" onClick={() => decideBorrowing(borrowing.id, "REJECT")}>Tolak</button>
                        <button className="primary-button" onClick={() => decideBorrowing(borrowing.id, "APPROVE")}>Setujui</button>
                      </>
                    )}
                    {(sessionUser?.role === "SUPER_ADMIN" || sessionUser?.role === "ADMIN_PT") && (borrowing.status === "APPROVED" || borrowing.status === "OVERDUE") && (
                      <>
                        <button className="secondary-button" onClick={() => decideBorrowing(borrowing.id, "RETURN", "IN_SERVICE")}>Servis</button>
                        <button className="primary-button" onClick={() => decideBorrowing(borrowing.id, "RETURN", "AVAILABLE")}>Kembalikan</button>
                      </>
                    )}
                  </div>
                </article>
              ))}
              {borrowings.length === 0 && <div className="empty-state">Belum ada pengajuan peminjaman.</div>}
            </div>
          </section>
          ) : activeView === "companies" ? (
          <section className="panel">
            <div className="panel-header">
              <div><h2>Daftar perusahaan</h2><p>{companies.length} perusahaan terdaftar</p></div>
              {sessionUser?.role === "SUPER_ADMIN" && (
                <div className="header-actions">
                  <button className="primary-button" onClick={() => { setManagementError(""); setCompanyModal(true); }}><Building2 size={17} />Tambah PT</button>
                </div>
              )}
            </div>
            <div className="management-grid">
              {companies.map((item) => (
                <article className="management-card" key={item.id}>
                  <div className="management-icon"><Building2 size={19} /></div>
                  <div><strong>{item.name}</strong><span>{item.city || "Kota belum diisi"}</span></div>
                  <b>{item.code}</b>
                </article>
              ))}
              {companies.length === 0 && <div className="empty-state">Belum ada perusahaan yang dapat diakses.</div>}
            </div>
          </section>
          ) : (
          <section className="panel">
            <div className="panel-header">
              <div><h2>Daftar pengguna</h2><p>{managedUsers.length} akun terdaftar</p></div>
              {(sessionUser?.role === "SUPER_ADMIN" || sessionUser?.role === "ADMIN_PT") && (
                <div className="header-actions">
                  <button className="primary-button" onClick={() => { setManagementError(""); setUserModal(true); }}><UserRound size={17} />Tambah pengguna</button>
                </div>
              )}
            </div>
            {managementError && <div className="management-error">{managementError}</div>}
            <div className="management-list">
              {managedUsers.map((item) => (
                <article className="management-card user-card" key={item.id}>
                  <div className="avatar">{item.name.split(" ").map((word) => word[0]).slice(0, 2).join("")}</div>
                  <div><strong>{item.name}</strong><span>{item.email}</span></div>
                  <span className="role-badge">{item.role === "SUPER_ADMIN" ? "Super Admin" : item.role === "ADMIN_PT" ? "Admin PT" : item.role === "EMPLOYEE" ? "Karyawan" : "Manajemen"}</span>
                  <small>{item.company?.name || "Semua PT"}</small>
                  <div className="user-controls">
                    <span className={item.active ? "user-state active" : "user-state pending"}>{item.active ? "Aktif" : "Menunggu persetujuan"}</span>
                    {!item.active && item.role === "EMPLOYEE" && (
                      <button className="primary-button" onClick={() => approveUser(item.id)}>Setujui</button>
                    )}
                  </div>
                </article>
              ))}
              {managedUsers.length === 0 && <div className="empty-state">Belum ada pengguna yang dapat dikelola.</div>}
            </div>
          </section>
          )}
        </section>
      </main>

      {loginModal && (
        <div className="modal-backdrop login-backdrop">
          <div className="modal login-modal">
            <div className="login-brand"><div className="brand-mark"><Laptop size={20} /></div><div><strong>Inventra</strong><span>Inventaris Aset IT</span></div></div>
            {authMode === "login" ? (
              <form onSubmit={login}>
                <h2>Masuk ke akun</h2>
                <p>Masukkan email dan password akun Anda.</p>
                {registrationSuccess && <div className="registration-success">{registrationSuccess}</div>}
                {loginError && <div className="login-error">{loginError}</div>}
                <label>Email<input name="email" type="email" required autoComplete="username" /></label>
                <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
                <button type="submit" className="primary-button login-submit">Masuk</button>
                <button type="button" className="auth-switch" onClick={beginRegistration}>Belum punya akun? Daftar sebagai karyawan</button>
              </form>
            ) : (
              <form onSubmit={register}>
                <h2>Daftar akun karyawan</h2>
                <p>Akun baru perlu disetujui Admin PT sebelum dapat digunakan.</p>
                {registrationError && <div className="login-error">{registrationError}</div>}
                <label>Nama lengkap<input name="name" required minLength={2} maxLength={120} autoComplete="name" /></label>
                <label>Email<input name="email" type="email" required autoComplete="email" /></label>
                <label>Perusahaan
                  <select name="companyId" required defaultValue="">
                    <option value="" disabled>Pilih PT</option>
                    {registrationCompanies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Password<input name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" /></label>
                <label>Konfirmasi password<input name="confirmPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password" /></label>
                <button type="submit" className="primary-button login-submit" disabled={registrationCompanies.length === 0}>Daftar</button>
                <button type="button" className="auth-switch" onClick={() => { setAuthMode("login"); setRegistrationError(""); }}>Kembali ke login</button>
              </form>
            )}
          </div>
        </div>
      )}

      {companyModal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setCompanyModal(false)}>
          <div className="modal">
            <div className="modal-header"><div><h2>Tambah perusahaan</h2><p>Daftarkan PT baru ke sistem</p></div><button onClick={() => setCompanyModal(false)} aria-label="Tutup"><X size={20} /></button></div>
            <form onSubmit={addCompany}>
              {managementError && <div className="login-error">{managementError}</div>}
              <label>Nama perusahaan<input name="name" required placeholder="Contoh: PT Nusantara Sejahtera" /></label>
              <div className="form-grid">
                <label>Kode PT<input name="code" required maxLength={8} placeholder="Contoh: NSA" /></label>
                <label>Kota<input name="city" placeholder="Contoh: Jakarta" /></label>
              </div>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setCompanyModal(false)}>Batal</button><button type="submit" className="primary-button">Simpan</button></div>
            </form>
          </div>
        </div>
      )}

      {userModal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setUserModal(false)}>
          <div className="modal">
            <div className="modal-header"><div><h2>Tambah pengguna</h2><p>Buat akun dengan peran dan cakupan PT</p></div><button onClick={() => setUserModal(false)} aria-label="Tutup"><X size={20} /></button></div>
            <form onSubmit={addUser}>
              {managementError && <div className="login-error">{managementError}</div>}
              <label>Nama lengkap<input name="name" required minLength={2} /></label>
              <label>Email<input name="email" type="email" required /></label>
              <label>Password<input name="password" type="password" required minLength={10} /></label>
              <div className="form-grid">
                <label>Peran
                  <select name="role" required defaultValue="EMPLOYEE">
                    {sessionUser?.role === "SUPER_ADMIN" && <option value="SUPER_ADMIN">Super Admin</option>}
                    {sessionUser?.role === "SUPER_ADMIN" && <option value="ADMIN_PT">Admin PT</option>}
                    <option value="EMPLOYEE">Karyawan</option>
                    {sessionUser?.role === "SUPER_ADMIN" && <option value="MANAGEMENT">Manajemen</option>}
                  </select>
                </label>
                <label>Perusahaan
                  <select name="companyId">
                    {sessionUser?.role === "ADMIN_PT" ? (
                      <option value="">PT sendiri</option>
                    ) : (
                      <><option value="">Pilih PT</option>{companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</>
                    )}
                  </select>
                </label>
              </div>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setUserModal(false)}>Batal</button><button type="submit" className="primary-button">Simpan</button></div>
            </form>
          </div>
        </div>
      )}

      {borrowModal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setBorrowModal(false)}>
          <div className="modal">
            <div className="modal-header"><div><h2>Ajukan peminjaman</h2><p>Pilih aset tersedia dan tenggat pengembalian</p></div><button onClick={() => setBorrowModal(false)} aria-label="Tutup"><X size={20} /></button></div>
            <form onSubmit={submitBorrowing}>
              {borrowError && <div className="login-error">{borrowError}</div>}
              <label>Aset
                <select value={borrowAssetId} onChange={(event) => setBorrowAssetId(event.target.value)} required>
                  <option value="">Pilih aset tersedia</option>
                  {assets.filter((asset) => asset.status === "Tersedia").map((asset) => (
                    <option key={asset.id} value={String(asset.id)}>{asset.code} - {asset.name}</option>
                  ))}
                </select>
              </label>
              <label>Tenggat pengembalian
                <input type="datetime-local" value={borrowDueAt} onChange={(event) => setBorrowDueAt(event.target.value)} required />
              </label>
              <label>Tujuan peminjaman
                <input value={borrowPurpose} onChange={(event) => setBorrowPurpose(event.target.value)} placeholder="Contoh: Rapat di cabang lain" />
              </label>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setBorrowModal(false)}>Batal</button><button type="submit" className="primary-button">Ajukan</button></div>
            </form>
          </div>
        </div>
      )}

      {modal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setModal(false)}>
          <div className="modal">
            <div className="modal-header"><div><h2>Tambah aset baru</h2><p>Kode aset dibuat otomatis</p></div><button onClick={() => setModal(false)} aria-label="Tutup"><X size={20} /></button></div>
            <form onSubmit={addAsset}>
              {assetError && <div className="login-error">{assetError}</div>}
              <label>Nama aset<input name="name" required placeholder="Contoh: Laptop Staf Admin" /></label>
              <div className="form-grid">
                <label>Perusahaan
                  <select name="companyId" required defaultValue="" disabled={companiesLoading || companies.length === 0 || Boolean(companiesError)}>
                    <option value="" disabled>{companiesLoading ? "Memuat daftar PT..." : "Pilih PT pemilik aset"}</option>
                    {companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Kategori<select name="category" required><option>Laptop</option><option>PC Desktop</option><option>Monitor</option><option>Printer</option><option>Jaringan</option><option>Furnitur</option><option>Aksesoris</option><option>Lainnya</option></select></label>
              </div>
              {companiesError ? (
                <div className="login-error">{companiesError}</div>
              ) : companies.length === 0 && !companiesLoading ? (
                <p className="form-hint">Belum ada PT aktif. Super Admin perlu menambahkan PT terlebih dahulu di menu Perusahaan.</p>
              ) : null}
              <div className="form-grid">
                <label>Serial number<input name="serial" placeholder="Opsional" /></label>
                <label>Garansi sampai<input name="warranty" type="date" /></label>
              </div>
              <label>Lokasi atau ruangan<input name="location" placeholder="Contoh: Jakarta - Lantai 2" /></label>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(false)}>Batal</button><button type="submit" className="primary-button" disabled={savingAsset || companiesLoading || companies.length === 0 || Boolean(companiesError)}>{savingAsset ? "Menyimpan..." : "Simpan aset"}</button></div>
            </form>
          </div>
        </div>
      )}

      {selected && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}>
          <div className="modal detail-modal">
            <div className="modal-header"><div><h2>{selected.name}</h2><p>{selected.code}</p></div><button onClick={() => setSelected(null)} aria-label="Tutup"><X size={20} /></button></div>
            <div className="detail-status"><StatusBadge status={selected.status} /></div>
            <dl>
              <div><dt>Perusahaan</dt><dd>{selected.company}</dd></div>
              <div><dt>Kategori</dt><dd>{selected.category}</dd></div>
              <div><dt>Pemegang</dt><dd>{selected.holder}</dd></div>
              <div><dt>Lokasi</dt><dd>{selected.location}</dd></div>
              <div><dt>Serial number</dt><dd>{selected.serial}</dd></div>
              <div><dt>Garansi sampai</dt><dd>{selected.warranty === "-" ? "-" : new Date(`${selected.warranty}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}</dd></div>
            </dl>
            <div className="history-title">
              <strong>Lampiran aset</strong>
              <span>{attachmentLoading ? "Memuat..." : `${selectedAttachments.length} file`}</span>
            </div>
            <div className="attachment-section">
              {(sessionUser?.role === "SUPER_ADMIN" || sessionUser?.role === "ADMIN_PT") && (
                <label className="attachment-upload">
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void uploadAttachment(String(selected.id), file);
                      event.target.value = "";
                    }}
                  />
                  <ArrowDownToLine size={15} /> Unggah lampiran
                </label>
              )}
              {selectedAttachments.map((attachment) => (
                <div className="attachment-row" key={attachment.id}>
                  <div>
                    <strong>{attachment.name}</strong>
                    <span>{Math.max(1, Math.round(attachment.size / 1024))} KB - {new Date(attachment.createdAt).toLocaleDateString("id-ID")}</span>
                  </div>
                  <a href={attachment.downloadUrl}>Unduh</a>
                  {(sessionUser?.role === "SUPER_ADMIN" || sessionUser?.role === "ADMIN_PT") && (
                    <button type="button" onClick={() => deleteAttachment(String(selected.id), attachment.id)}>Hapus</button>
                  )}
                </div>
              ))}
              {selectedAttachments.length === 0 && !attachmentLoading && (
                <p className="attachment-empty">Belum ada foto atau nota untuk aset ini.</p>
              )}
            </div>
            <div className="history-title">
              <strong>Riwayat terakhir</strong>
              <span>{historyLoading ? "Memuat..." : "Diperbarui otomatis"}</span>
            </div>
            {selectedHistory.length === 0 && !historyLoading && (
              <div className="timeline empty-timeline"><div><strong>Belum ada riwayat</strong><p>Perubahan aset akan tercatat di sini.</p></div></div>
            )}
            {selectedHistory.map((item) => (
              <div className="timeline" key={item.id}>
                <i />
                <div>
                  <strong>{historyActionLabels[item.action] || item.action}</strong>
                  <p>{item.notes || `Dicatat oleh ${item.actor?.name || "Sistem"}`}</p>
                  <small>
                    {item.actor?.name ? `${item.actor.name} - ` : ""}
                    {new Date(item.createdAt).toLocaleString("id-ID", {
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
