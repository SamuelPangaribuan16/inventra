import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";

const baseUrl = process.env.TEST_BASE_URL || "http://localhost:3000";
const adminEmail = process.env.TEST_ADMIN_EMAIL || "admin@inventra.id";
const adminPassword = process.env.TEST_ADMIN_PASSWORD || "admin123";
const PASSWORD = "Test-password-123";
const suffix = randomUUID().slice(0, 6).toUpperCase();
const octet = () => Math.floor(Math.random() * 250);
const fakeIp = () => [10, octet(), octet(), octet()].join(".");

type Session = { cookie: string; id: string };
const companyIds: string[] = [];
const userIds: string[] = [];
let superAdmin: Session;
let companyA: { id: string; code: string };
let companyB: { id: string; code: string };
let adminA: Session & { email: string };
let adminB: Session & { email: string };
let employeeA: Session & { email: string };

async function request(
	path: string,
	cookie?: string,
	init: RequestInit & { json?: unknown } = {},
) {
	const { json, headers, ...rest } = init;
	return fetch(`${baseUrl}${path}`, {
		...rest,
		headers: {
			"x-forwarded-for": fakeIp(),
			...(json !== undefined
				? { "Content-Type": "application/json" }
				: {}),
			...(cookie ? { Cookie: cookie } : {}),
			...(headers || {}),
		},
		body: json !== undefined ? JSON.stringify(json) : rest.body,
	});
}

async function login(email: string, password: string, ip = fakeIp()) {
	const response = await fetch(`${baseUrl}/api/auth/login`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			"x-forwarded-for": ip,
		},
		body: JSON.stringify({ email, password }),
	});
	const cookie =
		response.headers.get("set-cookie")?.split(";")[0] ?? "";
	const body = await response.json().catch(() => null);
	return { response, cookie, body };
}

async function createUser(
	actor: Session,
	role: string,
	companyId: string | null,
	label: string,
) {
	const email = [
		label,
		suffix,
		`${randomUUID().slice(0, 4)}@example.test`,
	]
		.join("-")
		.toLowerCase();
	const response = await request("/api/users", actor.cookie, {
		method: "POST",
		json: {
			name: `Uji ${label}`,
			email,
			password: PASSWORD,
			role,
			...(companyId ? { companyId } : {}),
		},
	});
	assert.equal(
		response.status,
		201,
		`buat ${label}: ${await response.clone().text()}`,
	);
	const { user } = await response.json();
	userIds.push(user.id);
	const session = await login(email, PASSWORD);
	assert.equal(session.response.status, 200);
	return { cookie: session.cookie, id: user.id as string, email };
}

async function createCompany(code: string) {
	const response = await request(
		"/api/companies",
		superAdmin.cookie,
		{ method: "POST", json: { name: `PT Uji ${code}`, code } },
	);
	assert.equal(response.status, 201, await response.clone().text());
	const { company } = await response.json();
	companyIds.push(company.id);
	return { id: company.id as string, code };
}

async function createAsset(
	cookie: string,
	companyId: string,
	name: string,
	extra: Record<string, unknown> = {},
) {
	const response = await request("/api/assets", cookie, {
		method: "POST",
		json: { companyId, name, category: "Laptop", ...extra },
	});
	assert.equal(response.status, 201, await response.clone().text());
	return (await response.json()).asset as {
		id: string;
		code: string;
	};
}

before(async() => {
	const admin = await login(adminEmail, adminPassword);
	assert.equal(
		admin.response.status,
		200,
		"Login Super Admin gagal. " +
			"Atur TEST_ADMIN_EMAIL/TEST_ADMIN_PASSWORD.",
	);
	superAdmin = { cookie: admin.cookie, id: admin.body.user.id };
	companyA = await createCompany(`A${suffix}`);
	companyB = await createCompany(`B${suffix}`);
	adminA = await createUser(
		superAdmin,
		"ADMIN_PT",
		companyA.id,
		"adminA",
	);
	adminB = await createUser(
		superAdmin,
		"ADMIN_PT",
		companyB.id,
		"adminB",
	);
	employeeA = await createUser(
		adminA,
		"EMPLOYEE",
		companyA.id,
		"employeeA",
	);
});

after(async() => {
	const assets = await prisma.asset.findMany({
		where: { companyId: { in: companyIds } },
		select: { id: true },
	});
	const assetIds = assets.map((asset) => asset.id);
	await prisma.assetAttachment.deleteMany({
		where: { assetId: { in: assetIds } },
	});
	await prisma.assetHistory.deleteMany({
		where: { assetId: { in: assetIds } },
	});
	await prisma.borrowing.deleteMany({
		where: { assetId: { in: assetIds } },
	});
	await prisma.assetHolding.deleteMany({
		where: { assetId: { in: assetIds } },
	});
	await prisma.assetRequest.deleteMany({
		where: { requesterId: { in: userIds } },
	});
	await prisma.asset.deleteMany({ where: { id: { in: assetIds } } });
	await prisma.user.deleteMany({ where: { id: { in: userIds } } });
	await prisma.company.deleteMany({
		where: { id: { in: companyIds } },
	});
	await prisma.$disconnect();
});

// ---------- Impor CSV ----------
test(
	"impor: baris valid masuk, baris salah ditolak " +
		"dengan nomor baris",
	async() => {
		const response = await request(
			"/api/assets/import",
			superAdmin.cookie,
			{
				method: "POST",
				json: {
					rows: [
						{
							companyCode: companyA.code,
							name: "Impor 1",
							category: "Monitor",
							purchasePrice: "2500000",
						},
						{
							companyCode: companyA.code.toLowerCase(),
							name: "Impor 2",
							category: "Printer",
							serialNumber: `SN-IMP-${suffix}`,
						},
						{
							companyCode: companyA.code,
							name: "Kategori salah",
							category: "Mobil",
						},
						{
							companyCode: "TIDAKADA",
							name: "PT salah",
							category: "Laptop",
						},
						{
							companyCode: companyA.code,
							name: "Serial ganda",
							category: "Laptop",
							serialNumber: `SN-IMP-${suffix}`,
						},
					],
				},
			},
		);
		assert.equal(response.status, 200);
		const result = await response.json();
		assert.equal(result.createdCount, 2);
		assert.deepEqual(
			result.errors.map((item: { row: number }) => item.row),
			[3, 4, 5],
		);
	},
);

test("impor: Admin PT tidak dapat mengimpor ke PT lain", async() => {
	const response = await request(
		"/api/assets/import",
		adminB.cookie,
		{
			method: "POST",
			json: {
				rows: [
					{
						companyCode: companyA.code,
						name: "Seharusnya ditolak",
						category: "Laptop",
					},
				],
			},
		},
	);
	const result = await response.json();
	assert.equal(result.createdCount, 0);
	assert.match(result.errors[0].message, /PT-nya sendiri/);
});

test(
	"impor: karyawan 403, tanpa sesi 401, lebih dari " +
		"500 baris 400",
	async() => {
		const body = {
			rows: [
				{
					companyCode: companyA.code,
					name: "x",
					category: "Laptop",
				},
			],
		};
		assert.equal(
			(
				await request("/api/assets/import", employeeA.cookie, {
					method: "POST",
					json: body,
				})
			).status,
			403,
		);
		assert.equal(
			(
				await request("/api/assets/import", undefined, {
					method: "POST",
					json: body,
				})
			).status,
			401,
		);
		const tooMany = {
			rows: Array.from({ length: 501 }, () => ({
				companyCode: companyA.code,
				name: "x",
				category: "Laptop",
			})),
		};
		assert.equal(
			(
				await request("/api/assets/import", superAdmin.cookie, {
					method: "POST",
					json: tooMany,
				})
			).status,
			400,
		);
	},
);

// ---------- Tindakan aset ----------
test(
	"MARK_AVAILABLE: servis lalu tersedia; ulang pada" +
		" aset tersedia -> 409",
	async() => {
		const asset = await createAsset(
			adminA.cookie,
			companyA.id,
			"Aset servis",
		);
		const act = (json: unknown, cookie = adminA.cookie) =>
			request(`/api/assets/${asset.id}/actions`, cookie, {
				method: "POST",
				json,
			});
		assert.equal(
			(await act({ action: "SET_STATUS", status: "IN_SERVICE" }))
				.status,
			200,
		);
		const back = await act({ action: "MARK_AVAILABLE" });
		assert.equal(back.status, 200);
		assert.equal((await back.json()).asset.status, "AVAILABLE");
		assert.equal(
			(await act({ action: "MARK_AVAILABLE" })).status,
			409,
		);
		const history = await (
			await request(
				`/api/assets/${asset.id}/history`,
				adminA.cookie,
			)
		).json();
		assert.ok(
			history.history.some((item: { notes: string | null }) =>
				item.notes?.includes("tersedia kembali"),
			),
		);
	},
);

test(
	"tindakan aset: Admin PT lain dan karyawan " + "ditolak",
	async() => {
		const asset = await createAsset(
			adminA.cookie,
			companyA.id,
			"Aset terlindungi",
		);
		const body = { action: "SET_STATUS", status: "DAMAGED" };
		assert.equal(
			(
				await request(
					`/api/assets/${asset.id}/actions`,
					adminB.cookie,
					{ method: "POST", json: body },
				)
			).status,
			403,
		);
		assert.equal(
			(
				await request(
					`/api/assets/${asset.id}/actions`,
					employeeA.cookie,
					{ method: "POST", json: body },
				)
			).status,
			403,
		);
		assert.equal(
			(
				await request(
					`/api/assets/${asset.id}`,
					employeeA.cookie,
					{
						method: "PATCH",
						json: { name: "x" },
					},
				)
			).status,
			403,
		);
		assert.equal(
			(
				await request(
					`/api/assets/${asset.id}`,
					adminB.cookie,
					{
						method: "PATCH",
						json: { name: "x" },
					},
				)
			).status,
			403,
		);
	},
);

test(
	"harga perolehan tidak terlihat oleh karyawan " +
		"tetapi terlihat oleh admin",
	async() => {
		await createAsset(adminA.cookie, companyA.id, "Aset berharga", {
			purchasePrice: "9000000",
			purchaseDate: "2026-01-02",
			notes: "catatan",
		});
		const adminList = await (
			await request("/api/assets", adminA.cookie)
		).json();
		const employeeList = await (
			await request("/api/assets", employeeA.cookie)
		).json();
		const adminAsset = adminList.assets.find(
			(item: { name: string }) => item.name === "Aset berharga",
		);
		const employeeAsset = employeeList.assets.find(
			(item: { name: string }) => item.name === "Aset berharga",
		);
		assert.equal(adminAsset.purchasePrice, "9000000");
		assert.equal(adminAsset.notes, "catatan");
		assert.equal(employeeAsset.purchasePrice, null);
	},
);

// ---------- Peminjaman antar-PT ----------
test(
	"antar-PT: Admin PT A meminjam aset PT B, hanya " +
		"Admin PT B yang memutuskan",
	async() => {
		const asset = await createAsset(
			adminB.cookie,
			companyB.id,
			"Aset lintas PT",
			{ purchasePrice: "7000000", notes: "rahasia PT B" },
		);

		const list = await (
			await request("/api/assets/borrowable", adminA.cookie)
		).json();
		const listed = list.assets.find(
			(item: { id: string }) => item.id === asset.id,
		);
		assert.ok(listed, "aset PT lain harus bisa dipilih");
		assert.deepEqual(Object.keys(listed).sort(), [
			"category",
			"code",
			"company",
			"companyId",
			"id",
			"name",
		]);

		const dueAt = new Date(Date.now() + 86400000).toISOString();
		const created = await request(
			"/api/borrowings",
			adminA.cookie,
			{
				method: "POST",
				json: { assetId: asset.id, dueAt },
			},
		);
		assert.equal(created.status, 201, await created.clone().text());
		const { borrowing } = await created.json();

		const after = await (
			await request("/api/assets/borrowable", adminA.cookie)
		).json();
		assert.ok(
			!after.assets.some(
				(item: { id: string }) => item.id === asset.id,
			),
			"aset dengan pengajuan menunggu disembunyikan",
		);

		const view = async(session: Session) => {
			const data = await (
				await request("/api/borrowings", session.cookie)
			).json();
			return data.borrowings.find(
				(item: { id: string }) => item.id === borrowing.id,
			);
		};
		const ownerView = await view(adminB);
		assert.equal(ownerView.canDecide, true);
		assert.equal(
			ownerView.crossCompany,
			true,
			"dipakai untuk notifikasi lonceng",
		);
		const borrowerView = await view(adminA);
		assert.equal(
			borrowerView.canDecide,
			false,
			"Admin PT peminjam hanya melihat",
		);
		assert.equal(borrowerView.asset.purchasePrice, undefined);
		assert.equal(borrowerView.asset.notes, undefined);

		const decide = (session: Session, json: unknown) =>
			request(`/api/borrowings/${borrowing.id}`, session.cookie, {
				method: "PATCH",
				json,
			});
		assert.equal(
			(await decide(adminA, { action: "APPROVE" })).status,
			403,
		);
		assert.equal(
			(await decide(employeeA, { action: "APPROVE" })).status,
			403,
		);
		assert.equal(
			(await decide(adminB, { action: "APPROVE" })).status,
			200,
		);
		assert.equal(
			(
				await decide(adminA, {
					action: "RETURN",
					condition: "AVAILABLE",
				})
			).status,
			403,
		);
		assert.equal(
			(
				await decide(adminB, {
					action: "RETURN",
					condition: "AVAILABLE",
				})
			).status,
			200,
		);
		// Akses detail aset PT lain tetap tertutup.
		assert.equal(
			(await request(`/api/assets/${asset.id}`, employeeA.cookie))
				.status,
			403,
		);
	},
);

test(
	"antar-PT: karyawan hanya boleh meminjam aset " + "PT-nya sendiri",
	async() => {
		const foreign = await createAsset(
			adminB.cookie,
			companyB.id,
			"Aset PT B",
		);
		const own = await createAsset(
			adminA.cookie,
			companyA.id,
			"Aset PT A",
		);
		const list = await (
			await request("/api/assets/borrowable", employeeA.cookie)
		).json();
		assert.ok(
			list.assets.some(
				(item: { id: string }) => item.id === own.id,
			),
		);
		assert.ok(
			list.assets.every(
				(item: { companyId: string }) =>
					item.companyId === companyA.id,
			),
		);
		const dueAt = new Date(Date.now() + 86400000).toISOString();
		const borrow = (assetId: string) =>
			request("/api/borrowings", employeeA.cookie, {
				method: "POST",
				json: { assetId, dueAt },
			});
		assert.equal((await borrow(foreign.id)).status, 403);
		assert.equal((await borrow(own.id)).status, 201);
		assert.equal(
			(await request("/api/assets/borrowable")).status,
			401,
		);
	},
);

// ---------- Permintaan barang karyawan ----------
test(
	"permintaan: Admin A carikan HP dari PT B, Admin " +
		"B setuju, Admin A ACC, karyawan jadi peminjam",
	async() => {
		const phone = await createAsset(
			adminB.cookie,
			companyB.id,
			"HP lapangan",
			{ category: "HP" },
		);
		const dueAt = new Date(Date.now() + 86400000).toISOString();
		const made = await request("/api/requests", employeeA.cookie, {
			method: "POST",
			json: { category: "HP", purpose: "Tugas lapangan", dueAt },
		});
		assert.equal(made.status, 201, await made.clone().text());
		const { request: need } = await made.json();

		const source = (session: Session) =>
			request(`/api/requests/${need.id}`, session.cookie, {
				method: "PATCH",
				json: { action: "SOURCE", assetId: phone.id },
			});
		assert.equal((await source(employeeA)).status, 403);
		assert.equal((await source(adminB)).status, 403);
		assert.equal((await source(adminA)).status, 200);
		assert.equal(
			(await source(adminA)).status,
			409,
			"tidak boleh diajukan dua kali",
		);

		const find = async(session: Session) => {
			const data = await (
				await request("/api/borrowings", session.cookie)
			).json();
			return data.borrowings.find(
				(item: { requestId: string }) =>
					item.requestId === need.id,
			);
		};
		const borrowing = await find(adminA);
		assert.equal(borrowing.borrower.id, employeeA.id);
		const decide = (session: Session, action: string) =>
			request(`/api/borrowings/${borrowing.id}`, session.cookie, {
				method: "PATCH",
				json: { action },
			});
		assert.equal(
			(await decide(adminA, "CONFIRM")).status,
			409,
			"belum disetujui pemilik",
		);
		assert.equal((await decide(adminA, "APPROVE")).status, 403);
		assert.equal((await decide(adminB, "APPROVE")).status, 200);
		assert.equal((await find(adminA)).status, "OWNER_APPROVED");
		assert.equal((await find(adminA)).canConfirm, true);
		assert.equal(
			(
				await prisma.asset.findUniqueOrThrow({
					where: { id: phone.id },
				})
			).status,
			"AVAILABLE",
		);
		const assign = await request(
			`/api/assets/${phone.id}/actions`,
			adminB.cookie,
			{
				method: "POST",
				json: { action: "ASSIGN", userId: adminB.id },
			},
		);
		assert.equal(assign.status, 409, "aset sudah dicadangkan");
		assert.equal((await decide(adminB, "CONFIRM")).status, 403);
		assert.equal((await decide(employeeA, "CONFIRM")).status, 403);
		assert.equal((await decide(adminA, "CONFIRM")).status, 200);
		assert.equal((await find(employeeA)).status, "APPROVED");
		assert.equal(
			(
				await prisma.asset.findUniqueOrThrow({
					where: { id: phone.id },
				})
			).status,
			"BORROWED",
		);
	},
);

test(
	"permintaan: ditolak pemilik -> terbuka lagi; " +
		"pemohon dapat membatalkan",
	async() => {
		const phone = await createAsset(
			adminB.cookie,
			companyB.id,
			"HP cadangan",
			{ category: "HP" },
		);
		const dueAt = new Date(Date.now() + 86400000).toISOString();
		const { request: need } = await (
			await request("/api/requests", employeeA.cookie, {
				method: "POST",
				json: { category: "HP", purpose: "Uji tolak", dueAt },
			})
		).json();
		const patch = (session: Session, json: unknown) =>
			request(`/api/requests/${need.id}`, session.cookie, {
				method: "PATCH",
				json,
			});
		assert.equal(
			(
				await patch(adminA, {
					action: "SOURCE",
					assetId: phone.id,
				})
			).status,
			200,
		);
		const borrowing = await prisma.borrowing.findFirstOrThrow({
			where: { requestId: need.id },
		});
		assert.equal(
			(
				await request(
					`/api/borrowings/${borrowing.id}`,
					adminB.cookie,
					{ method: "PATCH", json: { action: "REJECT" } },
				)
			).status,
			200,
		);
		const list = await (
			await request("/api/requests", adminA.cookie)
		).json();
		assert.equal(
			list.requests.find(
				(item: { id: string }) => item.id === need.id,
			).canSource,
			true,
		);
		assert.equal(
			(await patch(employeeA, { action: "CLOSE" })).status,
			200,
		);
		assert.equal(
			(
				await patch(adminA, {
					action: "SOURCE",
					assetId: phone.id,
				})
			).status,
			409,
		);
	},
);

// ---------- Ganti password ----------
test(
	"ganti password: validasi, sesi lama berakhir, " +
		"sesi baru dikeluarkan",
	async() => {
		const user = await createUser(
			adminA,
			"EMPLOYEE",
			companyA.id,
			"gantipw",
		);
		// null = sengaja tanpa cookie
		// (undefined akan memakai nilai default).
		const post = (
			json: unknown,
			cookie: string | null = user.cookie,
		) =>
			request("/api/auth/password", cookie ?? undefined, {
				method: "POST",
				json,
			});
		assert.equal(
			(
				await post(
					{
						currentPassword: PASSWORD,
						newPassword: "New-password-456",
						confirmPassword: "New-password-456",
					},
					null,
				)
			).status,
			401,
		);
		assert.equal(
			(
				await post({
					currentPassword: "salah-salah",
					newPassword: "New-password-456",
					confirmPassword: "New-password-456",
				})
			).status,
			400,
		);
		assert.equal(
			(
				await post({
					currentPassword: PASSWORD,
					newPassword: "pendek",
					confirmPassword: "pendek",
				})
			).status,
			400,
		);
		assert.equal(
			(
				await post({
					currentPassword: PASSWORD,
					newPassword: "New-password-456",
					confirmPassword: "beda-sekali-123",
				})
			).status,
			400,
		);
		assert.equal(
			(
				await post({
					currentPassword: PASSWORD,
					newPassword: PASSWORD,
					confirmPassword: PASSWORD,
				})
			).status,
			400,
		);

		const otherDevice = await login(user.email, PASSWORD);
		const ok = await post({
			currentPassword: PASSWORD,
			newPassword: "New-password-456",
			confirmPassword: "New-password-456",
		});
		assert.equal(ok.status, 200);
		const newCookie =
			ok.headers.get("set-cookie")?.split(";")[0] ?? "";
		assert.ok(newCookie);

		assert.equal(
			(await request("/api/auth/me", user.cookie)).status,
			401,
			"sesi lama harus berakhir",
		);
		assert.equal(
			(await request("/api/auth/me", otherDevice.cookie)).status,
			401,
			"sesi perangkat lain harus berakhir",
		);
		assert.equal(
			(await request("/api/auth/me", newCookie)).status,
			200,
			"sesi baru harus berlaku",
		);
		assert.equal(
			(await login(user.email, PASSWORD)).response.status,
			401,
		);
		assert.equal(
			(await login(user.email, "New-password-456")).response
				.status,
			200,
		);
	},
);

// ---------- Reset password oleh admin ----------
test(
	"reset password: Admin PT meriset karyawan " +
		"PT-nya; sesi karyawan berakhir",
	async() => {
		const target = await createUser(
			adminA,
			"EMPLOYEE",
			companyA.id,
			"resetme",
		);
		const reset = await request(
			`/api/users/${target.id}`,
			adminA.cookie,
			{
				method: "PATCH",
				json: {
					action: "RESET_PASSWORD",
					newPassword: "Reset-password-789",
				},
			},
		);
		assert.equal(reset.status, 200);
		assert.equal(
			(await request("/api/auth/me", target.cookie)).status,
			401,
		);
		assert.equal(
			(await login(target.email, PASSWORD)).response.status,
			401,
		);
		assert.equal(
			(await login(target.email, "Reset-password-789")).response
				.status,
			200,
		);
	},
);

test("reset password: batas izin", async() => {
	const reset = (
		id: string,
		cookie?: string,
		newPassword = "Reset-password-789",
	) =>
		request(`/api/users/${id}`, cookie, {
			method: "PATCH",
			json: { action: "RESET_PASSWORD", newPassword },
		});
	assert.equal((await reset(employeeA.id)).status, 401, "tanpa sesi");
	assert.equal(
		(await reset(adminA.id, employeeA.cookie)).status,
		403,
		"karyawan",
	);
	assert.equal(
		(await reset(employeeA.id, adminB.cookie)).status,
		403,
		"Admin PT lain",
	);
	assert.equal(
		(await reset(adminB.id, adminA.cookie)).status,
		403,
		"Admin PT tidak boleh mereset admin",
	);
	assert.equal(
		(await reset(superAdmin.id, adminA.cookie)).status,
		403,
		"Admin PT tidak boleh mereset Super Admin",
	);
	assert.equal(
		(await reset(adminA.id, adminA.cookie)).status,
		400,
		"diri sendiri",
	);
	assert.equal(
		(await reset(employeeA.id, adminA.cookie, "pendek")).status,
		400,
		"password pendek",
	);
	assert.equal(
		(await reset("tidak-ada", superAdmin.cookie)).status,
		404,
	);
});

test("akun dinonaktifkan langsung kehilangan sesi", async() => {
	const user = await createUser(
		adminA,
		"EMPLOYEE",
		companyA.id,
		"nonaktif",
	);
	assert.equal(
		(await request("/api/auth/me", user.cookie)).status,
		200,
	);
	await prisma.user.update({
		where: { id: user.id },
		data: { active: false },
	});
	assert.equal(
		(await request("/api/auth/me", user.cookie)).status,
		401,
	);
});

test(
	"perubahan peran berlaku langsung walau token " + "lama masih ada",
	async() => {
		const user = await createUser(
			adminA,
			"EMPLOYEE",
			companyA.id,
			"peran",
		);
		assert.equal(
			(await request("/api/users", user.cookie)).status,
			403,
		);
		await prisma.user.update({
			where: { id: user.id },
			data: { role: "ADMIN_PT" },
		});
		assert.equal(
			(await request("/api/users", user.cookie)).status,
			200,
		);
	},
);

// ---------- Pembatasan percobaan ----------
test(
	"login: 5 kegagalan untuk satu email -> 429 " +
		"dengan Retry-After, bahkan dengan password benar",
	async() => {
		const email = `limit-${randomUUID()}@example.test`;
		for (let i = 0; i < 5; i++)
			assert.equal(
				(await login(email, "salah-salah-1")).response.status,
				401,
			);
		const blocked = await login(email, "salah-salah-1");
		assert.equal(blocked.response.status, 429);
		assert.ok(
			Number(blocked.response.headers.get("retry-after")) > 0,
		);
		const real = await login(userIdsEmail(), PASSWORD);
		assert.equal(
			real.response.status,
			200,
			"email lain tidak ikut terblokir",
		);
	},
);
function userIdsEmail() {
	return adminA.email;
}

test(
	"login: keberhasilan mereset hitungan kegagalan " + "email",
	async() => {
		const user = await createUser(
			adminA,
			"EMPLOYEE",
			companyA.id,
			"reset-hitungan",
		);
		for (let i = 0; i < 4; i++)
			assert.equal(
				(await login(user.email, "salah-salah-1")).response
					.status,
				401,
			);
		assert.equal(
			(await login(user.email, PASSWORD)).response.status,
			200,
		);
		for (let i = 0; i < 4; i++)
			assert.equal(
				(await login(user.email, "salah-salah-1")).response
					.status,
				401,
			);
		assert.equal(
			(await login(user.email, PASSWORD)).response.status,
			200,
		);
	},
);

test(
	"login: 20 kegagalan dari satu IP -> 429 walau " +
		"email berbeda-beda",
	async() => {
		const ip = fakeIp();
		for (let i = 0; i < 20; i++)
			assert.equal(
				(
					await login(
						`ip-${randomUUID()}@example.test`,
						"salah-salah-1",
						ip,
					)
				).response.status,
				401,
			);
		assert.equal(
			(
				await login(
					`ip-${randomUUID()}@example.test`,
					"salah-salah-1",
					ip,
				)
			).response.status,
			429,
		);
		assert.equal(
			(
				await login(
					`ip-${randomUUID()}@example.test`,
					"salah-salah-1",
					fakeIp(),
				)
			).response.status,
			401,
			"IP lain tidak terblokir",
		);
	},
);

test(
	"pendaftaran: 5 percobaan per IP per jam, yang " + "ke-6 -> 429",
	async() => {
		const ip = fakeIp();
		for (let i = 0; i < 5; i++) {
			const response = await fetch(
				`${baseUrl}/api/auth/register`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						"x-forwarded-for": ip,
					},
					body: JSON.stringify({}),
				},
			);
			assert.equal(response.status, 400);
		}
		const blocked = await fetch(`${baseUrl}/api/auth/register`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-forwarded-for": ip,
			},
			body: JSON.stringify({}),
		});
		assert.equal(blocked.status, 429);
	},
);

test("ganti password: 5 password lama salah -> 429", async() => {
	const user = await createUser(
		adminA,
		"EMPLOYEE",
		companyA.id,
		"pwlimit",
	);
	const post = () =>
		request("/api/auth/password", user.cookie, {
			method: "POST",
			json: {
				currentPassword: "salah-salah-1",
				newPassword: "New-password-456",
				confirmPassword: "New-password-456",
			},
		});
	for (let i = 0; i < 5; i++)
		assert.equal((await post()).status, 400);
	assert.equal((await post()).status, 429);
});
