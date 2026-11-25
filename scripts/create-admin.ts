import bcrypt from "bcryptjs";
import { Role } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../src/lib/prisma";

const inputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email().transform((email) => email.toLowerCase().trim()),
  password: z.string().min(16).max(128),
});

async function main() {
  const parsed = inputSchema.safeParse({
    name: process.env.BOOTSTRAP_ADMIN_NAME,
    email: process.env.BOOTSTRAP_ADMIN_EMAIL,
    password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  });
  if (!parsed.success) {
    throw new Error("Provide valid bootstrap admin name, email, and password (at least 16 characters).");
  }

  const existingAdmin = await prisma.user.findFirst({ where: { role: Role.SUPER_ADMIN } });
  if (existingAdmin) throw new Error("A Super Admin already exists; bootstrap is one-time only.");

  await prisma.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash: await bcrypt.hash(parsed.data.password, 12),
      role: Role.SUPER_ADMIN,
      active: true,
    },
  });
  console.log(`Created initial Super Admin: ${parsed.data.email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
