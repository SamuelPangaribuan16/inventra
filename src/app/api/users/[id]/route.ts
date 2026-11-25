import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getSession();
  if (!actor) return NextResponse.json({ message: "Belum login." }, { status: 401 });
  if (actor.role !== Role.SUPER_ADMIN && actor.role !== Role.ADMIN_PT) {
    return NextResponse.json({ message: "Tidak memiliki izin menyetujui pengguna." }, { status: 403 });
  }

  const body = await request.json().catch(() => null) as { action?: string } | null;
  if (body?.action !== "APPROVE") {
    return NextResponse.json({ message: "Aksi pengguna tidak valid." }, { status: 400 });
  }

  const { id } = await context.params;
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, role: true, companyId: true, active: true },
  });
  if (!target) return NextResponse.json({ message: "Pengguna tidak ditemukan." }, { status: 404 });
  if (target.role !== Role.EMPLOYEE) {
    return NextResponse.json({ message: "Hanya akun Karyawan yang dapat disetujui melalui alur ini." }, { status: 400 });
  }
  if (actor.role === Role.ADMIN_PT && target.companyId !== actor.companyId) {
    return NextResponse.json({ message: "Admin PT hanya dapat menyetujui karyawan PT-nya sendiri." }, { status: 403 });
  }
  if (target.active) {
    return NextResponse.json({ message: "Akun pengguna sudah aktif." }, { status: 409 });
  }

  const user = await prisma.user.update({
    where: { id },
    data: { active: true },
    select: { id: true, name: true, email: true, active: true },
  });
  return NextResponse.json({ user });
}
