import { PrismaClient, Role, AssetStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
	if (process.env.NODE_ENV === "production") {
		throw new Error("Demo seed is disabled in production.");
	}
	const mja = await prisma.company.upsert({
		where: { code: "MJA" },
		update: {},
		create: {
			name: "PT Maju Jaya Abadi",
			code: "MJA",
			city: "Jakarta",
		},
	});
	const bsl = await prisma.company.upsert({
		where: { code: "BSL" },
		update: {},
		create: {
			name: "PT Berkah Sinar Lestari",
			code: "BSL",
			city: "Surabaya",
		},
	});
	const ksm = await prisma.company.upsert({
		where: { code: "KSM" },
		update: {},
		create: {
			name: "PT Karya Sejahtera Mandiri",
			code: "KSM",
			city: "Bandung",
		},
	});

	const password = process.env.DEMO_SEED_PASSWORD || "admin123";
	const passwordHash = await bcrypt.hash(password, 12);
	// Di demo publik password akun Karyawan/Manajemen dibagikan,
	// jadi akun admin wajib berbeda.
	const adminPassword = process.env.DEMO_ADMIN_PASSWORD || password;
	if (
		process.env.DEMO_MODE === "true" &&
		(adminPassword === password || adminPassword.length < 12)
	) {
		throw new Error(
			"Mode demo: isi DEMO_ADMIN_PASSWORD " +
				"(min. 12 karakter) yang berbeda " +
				"dari DEMO_SEED_PASSWORD.",
		);
	}
	const adminPasswordHash = await bcrypt.hash(adminPassword, 12);
	const superAdmin = await prisma.user.upsert({
		where: { email: "admin@inventra.id" },
		update: {},
		create: {
			name: "Super Admin",
			email: "admin@inventra.id",
			passwordHash: adminPasswordHash,
			role: Role.SUPER_ADMIN,
		},
	});
	await prisma.user.upsert({
		where: { email: "mja@inventra.id" },
		update: {},
		create: {
			name: "Admin Maju Jaya",
			email: "mja@inventra.id",
			passwordHash: adminPasswordHash,
			role: Role.ADMIN_PT,
			companyId: mja.id,
		},
	});
	const employee = await prisma.user.upsert({
		where: { email: "andi@inventra.id" },
		update: {},
		create: {
			name: "Andi Pratama",
			email: "andi@inventra.id",
			passwordHash,
			role: Role.EMPLOYEE,
			companyId: mja.id,
		},
	});
	await prisma.user.upsert({
		where: { email: "manajemen@inventra.id" },
		update: {},
		create: {
			name: "Manajemen",
			email: "manajemen@inventra.id",
			passwordHash,
			role: Role.MANAGEMENT,
		},
	});

	const assets = [
		{
			code: "MJA-LPT-004",
			name: "Laptop Staf Admin",
			category: "Laptop",
			companyId: mja.id,
			serialNumber: "SN-DLX-552190",
			location: "Jakarta - Lantai 2",
			status: AssetStatus.ASSIGNED,
		},
		{
			code: "MJA-MON-011",
			name: 'Monitor Dell 24"',
			category: "Monitor",
			companyId: mja.id,
			serialNumber: "SN-MON-818204",
			location: "Gudang IT",
			status: AssetStatus.AVAILABLE,
		},
		{
			code: "BSL-LPT-002",
			name: "Laptop Keuangan",
			category: "Laptop",
			companyId: bsl.id,
			serialNumber: "SN-LEN-339102",
			location: "Surabaya - Ruang Keuangan",
			status: AssetStatus.ASSIGNED,
		},
		{
			code: "BSL-PRN-002",
			name: "Printer Epson L3210",
			category: "Printer",
			companyId: bsl.id,
			serialNumber: "SN-EPS-440281",
			location: "Surabaya - Gudang",
			status: AssetStatus.IN_SERVICE,
		},
		{
			code: "KSM-NTW-006",
			name: "Switch Aruba 48 Port",
			category: "Jaringan",
			companyId: ksm.id,
			serialNumber: "SN-ARU-730112",
			location: "Bandung - Server Room",
			status: AssetStatus.DAMAGED,
		},
	];

	for (const asset of assets) {
		const existing = await prisma.asset.findFirst({
			where: { companyId: asset.companyId, code: asset.code },
		});
		if (!existing) {
			const created = await prisma.asset.create({ data: asset });
			await prisma.assetHistory.create({
				data: {
					assetId: created.id,
					actorId: superAdmin.id,
					action: "CREATED",
					newStatus: created.status,
					notes: "Aset ditambahkan melalui data awal",
				},
			});
		}
	}

	const heldAsset = await prisma.asset.findFirstOrThrow({
		where: { code: "MJA-LPT-004" },
	});
	const currentHolding = await prisma.assetHolding.findUnique({
		where: { assetId: heldAsset.id },
	});
	if (!currentHolding)
		await prisma.assetHolding.create({
			data: { assetId: heldAsset.id, userId: employee.id },
		});

	console.log("Seed selesai.");
	console.log("Demo users: admin@inventra.id and mja@inventra.id");
	console.log(
		"Set DEMO_SEED_PASSWORD to configure the development password.",
	);
}

main().finally(() => prisma.$disconnect());
