import { AssetAction, AssetStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createAssetSchema = z.object({
  companyId: z.string().optional(),
  companyName: z.string().optional(),
  name: z.string().trim().min(1),
  category: z.enum(["Laptop", "PC Desktop", "Monitor", "Printer", "Jaringan", "Furnitur", "Aksesoris", "Lainnya"]),
  serialNumber: z.string().trim().optional(),
  location: z.string().trim().optional(),
  purchaseDate: z.iso.date().optional(),
  purchasePrice: z.union([z.string().regex(/^\d+(\.\d{1,2})?$/), z.number().nonnegative()]).optional(),
  warrantyUntil: z.iso.date().optional(),
  notes: z.string().trim().optional(),
}).refine((data) => data.companyId || data.companyName, "Perusahaan wajib dipilih.");

function canViewPrice(role: Role) {
  return role === "SUPER_ADMIN" || role === "MANAGEMENT" || role === "ADMIN_PT";
}

export async function GET(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ message: "Belum login." }, { status: 401 });

  const url = new URL(request.url);
  const companyId = url.searchParams.get("companyId");
  const statusParam = url.searchParams.get("status");
  const status = statusParam ? z.nativeEnum(AssetStatus).safeParse(statusParam) : null;
  if (statusParam && !status?.success) {
    return NextResponse.json({ message: "Filter status tidak valid." }, { status: 400 });
  }
  const search = url.searchParams.get("search")?.trim();

  if (user.role === "EMPLOYEE" && companyId && companyId !== user.companyId) {
    return NextResponse.json({ message: "Tidak memiliki akses ke PT ini." }, { status: 403 });
  }
  if (user.role === "ADMIN_PT" && companyId && companyId !== user.companyId) {
    return NextResponse.json({ message: "Tidak memiliki akses ke PT ini." }, { status: 403 });
  }

  const scopeCompanyId = user.role === "ADMIN_PT" || user.role === "EMPLOYEE"
    ? user.companyId
    : companyId;

  const and: Prisma.AssetWhereInput[] = [];
  if (user.role === "EMPLOYEE") {
    and.push({
      OR: [
        { status: AssetStatus.AVAILABLE },
        { holding: { userId: user.id } },
        { borrowings: { some: { borrowerId: user.id, status: { in: ["APPROVED", "OVERDUE"] } } } },
      ],
    });
  }
  if (search) {
    and.push({
      OR: [
        { code: { contains: search, mode: "insensitive" } },
        { name: { contains: search, mode: "insensitive" } },
        { serialNumber: { contains: search, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.AssetWhereInput = {
    ...(scopeCompanyId ? { companyId: scopeCompanyId } : {}),
    ...(status?.success ? { status: status.data } : {}),
    ...(and.length ? { AND: and } : {}),
  };

  const assets = await prisma.asset.findMany({
    where,
    include: { company: true, holding: { include: { user: true } } },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({
    assets: assets.map((asset) => ({
      ...asset,
      purchasePrice: canViewPrice(user.role) ? asset.purchasePrice : null,
      holder: asset.holding?.user.name ?? null,
      holding: undefined,
    })),
  });
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ message: "Belum login." }, { status: 401 });
  if (user.role !== "SUPER_ADMIN" && user.role !== "ADMIN_PT") {
    return NextResponse.json({ message: "Anda tidak memiliki izin menambah aset." }, { status: 403 });
  }

  const parsed = createAssetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Data aset tidak valid.", errors: parsed.error.flatten() }, { status: 400 });
  }
  const company = parsed.data.companyId
    ? await prisma.company.findUnique({ where: { id: parsed.data.companyId } })
    : await prisma.company.findFirst({ where: { name: parsed.data.companyName } });

  if (!company?.active) return NextResponse.json({ message: "Perusahaan tidak ditemukan atau tidak aktif." }, { status: 404 });

  if (user.role === "ADMIN_PT" && company.id !== user.companyId) {
    return NextResponse.json({ message: "Admin PT hanya dapat menambah aset untuk PT-nya sendiri." }, { status: 403 });
  }

  if (parsed.data.serialNumber) {
    const duplicate = await prisma.asset.findFirst({ where: { serialNumber: parsed.data.serialNumber } });
    if (duplicate) return NextResponse.json({ message: "Serial number sudah digunakan aset lain." }, { status: 409 });
  }

  const categoryCodes: Record<string, string> = {
    Laptop: "LPT", "PC Desktop": "PCD", Monitor: "MON", Printer: "PRN",
    Jaringan: "NTW", Furnitur: "FUR", Aksesoris: "ACS", Lainnya: "OTH",
  };
  const categoryCode = categoryCodes[parsed.data.category] || "OTH";

  try {
    const asset = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Company" WHERE "id" = ${company.id} FOR UPDATE`;
      const count = await tx.asset.count({
        where: { companyId: company.id, code: { startsWith: `${company.code}-${categoryCode}-` } },
      });
      const code = `${company.code}-${categoryCode}-${String(count + 1).padStart(3, "0")}`;
      const created = await tx.asset.create({
        data: {
          code,
          name: parsed.data.name,
          category: parsed.data.category,
          companyId: company.id,
          serialNumber: parsed.data.serialNumber || null,
          location: parsed.data.location || null,
          purchaseDate: parsed.data.purchaseDate ? new Date(parsed.data.purchaseDate) : null,
          purchasePrice: parsed.data.purchasePrice ? new Prisma.Decimal(String(parsed.data.purchasePrice)) : null,
          warrantyUntil: parsed.data.warrantyUntil ? new Date(parsed.data.warrantyUntil) : null,
          notes: parsed.data.notes || null,
        },
      });
      await tx.assetHistory.create({
        data: {
          assetId: created.id,
          actorId: user.id,
          action: AssetAction.CREATED,
          newStatus: AssetStatus.AVAILABLE,
          notes: "Aset ditambahkan",
        },
      });
      return created;
    });
    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ message: "Kode aset atau serial number sudah digunakan." }, { status: 409 });
    }
    throw error;
  }
}
