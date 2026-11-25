import { AssetAction, AssetStatus, BorrowStatus, Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  assetId: z.string().min(1),
  dueAt: z.string().datetime(),
  purpose: z.string().trim().max(500).optional(),
});

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ message: "Belum login." }, { status: 401 });

  const where: Prisma.BorrowingWhereInput = user.role === Role.SUPER_ADMIN || user.role === Role.MANAGEMENT
    ? {}
    : user.role === Role.EMPLOYEE
      ? { borrowerId: user.id }
      : { asset: { companyId: user.companyId ?? "__none__" } };

  const borrowings = await prisma.borrowing.findMany({
    where,
    include: {
      asset: { include: { company: true } },
      borrower: { select: { id: true, name: true, email: true } },
      approver: { select: { name: true } },
    },
    orderBy: [{ status: "asc" }, { dueAt: "asc" }],
  });
  const now = new Date();
  return NextResponse.json({
    borrowings: borrowings.map((borrowing) => ({
      ...borrowing,
      status: borrowing.status === BorrowStatus.APPROVED && borrowing.dueAt < now
        ? BorrowStatus.OVERDUE
        : borrowing.status,
    })),
  });
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return NextResponse.json({ message: "Belum login." }, { status: 401 });
  if (user.role === Role.MANAGEMENT) {
    return NextResponse.json({ message: "Manajemen hanya memiliki akses baca." }, { status: 403 });
  }

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: "Data peminjaman tidak valid.", errors: parsed.error.flatten() }, { status: 400 });
  }
  const dueAt = new Date(parsed.data.dueAt);
  if (dueAt <= new Date()) {
    return NextResponse.json({ message: "Tanggal kembali harus di masa mendatang." }, { status: 400 });
  }

  try {
    const borrowing = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Asset" WHERE "id" = ${parsed.data.assetId} FOR UPDATE`;
      const asset = await tx.asset.findUnique({ where: { id: parsed.data.assetId } });
      if (!asset) throw new RequestError("Aset tidak ditemukan.", 404);
      if (user.role !== Role.SUPER_ADMIN && asset.companyId !== user.companyId) {
        throw new RequestError("Peminjaman lintas PT hanya dapat diajukan Super Admin.", 403);
      }
      if (asset.status !== AssetStatus.AVAILABLE) {
        throw new RequestError("Hanya aset tersedia yang dapat dipinjam.", 409);
      }
      const pending = await tx.borrowing.findFirst({
        where: { assetId: asset.id, status: BorrowStatus.PENDING },
      });
      if (pending) throw new RequestError("Aset sudah memiliki pengajuan yang menunggu keputusan.", 409);

      const created = await tx.borrowing.create({
        data: {
          assetId: asset.id,
          borrowerId: user.id,
          dueAt,
          purpose: parsed.data.purpose || null,
        },
      });
      await tx.assetHistory.create({
        data: {
          assetId: asset.id,
          actorId: user.id,
          action: AssetAction.BORROW_REQUESTED,
          oldStatus: asset.status,
          newStatus: asset.status,
          notes: parsed.data.purpose || "Pengajuan peminjaman dibuat",
        },
      });
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json({ borrowing }, { status: 201 });
  } catch (error) {
    if (error instanceof RequestError) return NextResponse.json({ message: error.message }, { status: error.status });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return NextResponse.json({ message: "Aset sedang diproses. Silakan coba lagi." }, { status: 409 });
    }
    throw error;
  }
}

class RequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}
