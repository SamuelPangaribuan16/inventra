import { copyFile, unlink } from "fs/promises";
import path from "path";
import { prisma } from "../src/lib/prisma";
import {
  ensureAttachmentStorageDirectory,
  getAttachmentPath,
} from "../src/lib/asset-attachments";

async function main() {
  const attachments = await prisma.assetAttachment.findMany({
    where: { fileName: { startsWith: "/uploads/" } },
    select: { id: true, fileName: true },
  });
  const legacyDirectory = path.join(process.cwd(), "public", "uploads");
  await ensureAttachmentStorageDirectory();

  for (const attachment of attachments) {
    const fileName = path.basename(attachment.fileName);
    if (attachment.fileName !== `/uploads/${fileName}`) {
      throw new Error(`Unexpected legacy attachment path for ${attachment.id}.`);
    }
    const sourcePath = path.join(legacyDirectory, fileName);
    const privatePath = getAttachmentPath(fileName);
    await copyFile(sourcePath, privatePath);
    await prisma.assetAttachment.update({
      where: { id: attachment.id },
      data: { fileName },
    });
    await unlink(sourcePath);
  }

  console.log(`Migrated ${attachments.length} legacy asset attachment(s) to private storage.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
