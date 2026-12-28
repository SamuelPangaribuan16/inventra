import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/lib/prisma";

const baseUrl = process.env.TEST_BASE_URL || "http://localhost:3000";

after(async() => {
	await prisma.$disconnect();
});

async function login(email: string, password = "admin123") {
	const response = await fetch(`${baseUrl}/api/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ email, password }),
	});
	const cookie = response.headers.get("set-cookie")?.split(";")[0];
	return { response, body: await response.json(), cookie };
}

async function api(
	path: string,
	cookie?: string,
	init: RequestInit = {},
) {
	return fetch(`${baseUrl}${path}`, {
		...init,
		headers: {
			...(init.headers || {}),
			...(cookie ? { Cookie: cookie } : {}),
		},
	});
}

test("endpoint aset menolak pengguna tanpa sesi", async() => {
	const response = await api("/api/assets");
	assert.equal(response.status, 401);
});

test("unduhan lampiran menolak pengguna tanpa sesi", async() => {
	const response = await api(
		"/api/assets/asset-id/attachments/attachment-id",
	);
	assert.equal(response.status, 401);
});

test("login menolak kredensial salah", async() => {
	const { response } = await login(
		"admin@inventra.id",
		"password-salah",
	);
	assert.equal(response.status, 401);
});

test("logout menghapus cookie sesi", async() => {
	const loginResult = await login("admin@inventra.id");
	assert.equal(loginResult.response.status, 200);
	const response = await api("/api/auth/logout", loginResult.cookie, {
		method: "POST",
	});
	assert.equal(response.status, 200);
	assert.match(
		response.headers.get("set-cookie") || "",
		/Max-Age=0|Expires=/i,
	);
});

test(
	"pendaftaran karyawan perlu persetujuan sebelum " + "bisa login",
	async() => {
		const companyResult = await api("/api/auth/register");
		assert.equal(companyResult.status, 200);
		const { companies } = await companyResult.json();
		const email = `registration-${randomUUID()}@example.test`;
		let userId: string | undefined;

		try {
			const registration = await api(
				"/api/auth/register",
				undefined,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						name: "Test Employee",
						email,
						password: "A-strong-password-123",
						confirmPassword: "A-strong-password-123",
						companyId: companies[0].id,
						role: "SUPER_ADMIN",
					}),
				},
			);
			assert.equal(registration.status, 201);
			const created = await registration.json();
			userId = created.userId;
			const storedUser = await prisma.user.findUnique({
				where: { id: userId },
				select: { role: true, active: true },
			});
			assert.deepEqual(storedUser, {
				role: "EMPLOYEE",
				active: false,
			});

			const pendingLogin = await login(
				email,
				"A-strong-password-123",
			);
			assert.equal(pendingLogin.response.status, 403);

			const admin = await login("admin@inventra.id");
			const approval = await api(
				`/api/users/${userId}`,
				admin.cookie,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ action: "APPROVE" }),
				},
			);
			assert.equal(approval.status, 200);
			const activeLogin = await login(
				email,
				"A-strong-password-123",
			);
			assert.equal(activeLogin.response.status, 200);
		} finally {
			if (userId)
				await prisma.user.delete({ where: { id: userId } });
		}
	},
);

test(
	"Admin PT tidak dapat menyetujui pendaftar dari " + "PT lain",
	async() => {
		const companyResult = await api("/api/auth/register");
		const { companies } = await companyResult.json();
		const otherCompany = companies.find(
			(company: { name: string }) =>
				company.name !== "PT Maju Jaya Abadi",
		);
		assert.ok(otherCompany);
		const email = `cross-company-${randomUUID()}@example.test`;
		let userId: string | undefined;

		try {
			const registration = await api(
				"/api/auth/register",
				undefined,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						name: "Cross Company Employee",
						email,
						password: "A-strong-password-123",
						confirmPassword: "A-strong-password-123",
						companyId: otherCompany.id,
					}),
				},
			);
			assert.equal(registration.status, 201);
			userId = (await registration.json()).userId;
			const admin = await login("mja@inventra.id");
			const approval = await api(
				`/api/users/${userId}`,
				admin.cookie,
				{
					method: "PATCH",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ action: "APPROVE" }),
				},
			);
			assert.equal(approval.status, 403);
		} finally {
			if (userId)
				await prisma.user.delete({ where: { id: userId } });
		}
	},
);

test("Super Admin dapat melihat seluruh PT", async() => {
	const loginResult = await login("admin@inventra.id");
	assert.equal(loginResult.response.status, 200);
	const response = await api("/api/companies", loginResult.cookie);
	assert.equal(response.status, 200);
	const body = await response.json();
	assert.ok(body.companies.length >= 3);
});

test("Admin PT tidak dapat mengakses PT lain", async() => {
	const loginResult = await login("mja@inventra.id");
	assert.equal(loginResult.response.status, 200);

	const companyResponse = await api(
		"/api/companies",
		loginResult.cookie,
	);
	assert.equal(companyResponse.status, 200);
	const companies = await companyResponse.json();
	assert.deepEqual(
		companies.companies.map(
			(company: { code: string }) => company.code,
		),
		["MJA"],
	);

	const assetResponse = await api("/api/assets", loginResult.cookie, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			companyName: "PT Berkah Sinar Lestari",
			name: "Aset lintas tenant",
			category: "Laptop",
		}),
	});
	assert.equal(assetResponse.status, 403);
});

test("karyawan tidak dapat mengelola pengguna", async() => {
	const loginResult = await login("andi@inventra.id");
	assert.equal(loginResult.response.status, 200);
	const response = await api("/api/users", loginResult.cookie);
	assert.equal(response.status, 403);
});

test(
	"unggahan menolak file yang ekstensi MIME-nya " +
		"tidak sesuai isi",
	async() => {
		const loginResult = await login("admin@inventra.id");
		const assetResponse = await api(
			"/api/assets",
			loginResult.cookie,
		);
		const { assets } = await assetResponse.json();
		const formData = new FormData();
		formData.append(
			"file",
			new Blob(["not a PNG"], { type: "image/png" }),
			"fake.png",
		);

		const response = await api(
			`/api/assets/${assets[0].id}/attachments`,
			loginResult.cookie,
			{
				method: "POST",
				body: formData,
			},
		);
		assert.equal(response.status, 415);
	},
);

test(
	"manajemen tidak dapat mengajukan atau mengubah " + "peminjaman",
	async() => {
		const loginResult = await login("manajemen@inventra.id");
		assert.equal(loginResult.response.status, 200);
		const response = await api(
			"/api/borrowings",
			loginResult.cookie,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					assetId: "asset-tidak-valid",
					dueAt: new Date(
						Date.now() + 86400000,
					).toISOString(),
				}),
			},
		);
		assert.equal(response.status, 403);
	},
);
