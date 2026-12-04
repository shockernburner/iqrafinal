import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { pool } from "@workspace/db";
import { objectStorageClient } from "./objectStorage";
import { wakeIngestionWorker } from "./ingestion-signal";

const allowedTypes = new Map([
  ["pdf", new Set(["application/pdf"])],
  ["docx", new Set(["application/vnd.openxmlformats-officedocument.wordprocessingml.document"])],
  ["txt", new Set(["text/plain", "application/octet-stream"])],
  ["html", new Set(["text/html", "application/xhtml+xml"])],
]);

function cleanFileName(fileName: string) {
  return path.basename(fileName).replace(/[^a-zA-Z0-9._ -]/gu, "_").slice(0, 180) || "document";
}

function getExtension(fileName: string) {
  return path.extname(fileName).replace(/^\./u, "").toLowerCase();
}

function getKnowledgeBucketAndPrefix() {
  const privateObjectDir = process.env.PRIVATE_OBJECT_DIR || "";
  if (!privateObjectDir) {
    throw new Error(
      "PRIVATE_OBJECT_DIR not set. Object storage must be provisioned before knowledge uploads can be stored.",
    );
  }
  const trimmed = privateObjectDir.replace(/^\//u, "");
  const [bucketName, ...rest] = trimmed.split("/");
  if (!bucketName) {
    throw new Error(`Invalid PRIVATE_OBJECT_DIR value: "${privateObjectDir}"`);
  }
  const prefix = [...rest, "knowledge"].filter(Boolean).join("/");
  return { bucketName, prefix };
}

async function writeKnowledgeObject(storageKey: string, bytes: Buffer, contentType: string) {
  const { bucketName, prefix } = getKnowledgeBucketAndPrefix();
  const objectName = `${prefix}/${storageKey}`;
  const bucket = objectStorageClient.bucket(bucketName);
  await bucket.file(objectName).save(bytes, { contentType, resumable: false });
}

export async function deleteKnowledgeObject(storageKey: string): Promise<void> {
  const { bucketName, prefix } = getKnowledgeBucketAndPrefix();
  const objectName = `${prefix}/${storageKey}`;
  const bucket = objectStorageClient.bucket(bucketName);
  await bucket.file(objectName).delete({ ignoreNotFound: true });
}

export async function readKnowledgeObject(storageKey: string): Promise<Buffer> {
  const { bucketName, prefix } = getKnowledgeBucketAndPrefix();
  const objectName = `${prefix}/${storageKey}`;
  const bucket = objectStorageClient.bucket(bucketName);
  const [bytes] = await bucket.file(objectName).download();
  return bytes;
}

function validateUpload(file: Express.Multer.File) {
  const extension = getExtension(file.originalname);
  const allowedMimeTypes = allowedTypes.get(extension);
  if (!allowedMimeTypes) return { error: "Unsupported file extension." } as const;
  if (!allowedMimeTypes.has(file.mimetype || "application/octet-stream")) {
    return { error: "Unsupported MIME type." } as const;
  }
  const maxBytes = Number(process.env.MAX_KNOWLEDGE_UPLOAD_BYTES ?? 50 * 1024 * 1024);
  if (file.size <= 0) return { error: "Uploaded file is empty." } as const;
  if (file.size > maxBytes) return { error: "Uploaded file exceeds the configured size limit." } as const;
  return { extension };
}

export async function storeKnowledgeUpload(file: Express.Multer.File, userId: string) {
  const validation = validateUpload(file);
  if ("error" in validation) return { error: validation.error, status: 400 } as const;

  const bytes = file.buffer;
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const duplicate = await pool.query<{ id: string; original_filename: string }>(
    "SELECT id, original_filename FROM document_versions WHERE sha256 = $1 AND status <> 'deleted' LIMIT 1",
    [sha256],
  );
  if (duplicate.rows[0]) {
    return {
      error: `Duplicate upload. Existing version: ${duplicate.rows[0].original_filename}`,
      status: 409,
    } as const;
  }

  const safeName = cleanFileName(file.originalname);
  const storageKey = `${new Date().toISOString().slice(0, 10)}/${randomUUID()}-${safeName}`;
  await writeKnowledgeObject(storageKey, bytes, file.mimetype || "application/octet-stream");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const document = await client.query<{ id: string }>(
      `INSERT INTO documents (title, created_by) VALUES ($1, $2) RETURNING id`,
      [safeName.replace(/\.[^.]+$/u, ""), userId],
    );
    const version = await client.query<{ id: string }>(
      `INSERT INTO document_versions
         (document_id, version, original_filename, mime_type, extension, file_size_bytes, sha256, storage_key, uploaded_by)
       VALUES ($1, 1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        document.rows[0]!.id,
        safeName,
        file.mimetype || "application/octet-stream",
        validation.extension,
        file.size,
        sha256,
        storageKey,
        userId,
      ],
    );
    const job = await client.query<{ id: string }>(
      `INSERT INTO ingestion_jobs (document_version_id) VALUES ($1) RETURNING id`,
      [version.rows[0]!.id],
    );
    await client.query(
      `INSERT INTO audit_log (actor_user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'knowledge_document_uploaded', 'document_version', $2, $3::jsonb)`,
      [userId, version.rows[0]!.id, JSON.stringify({ fileName: safeName, sha256, jobId: job.rows[0]!.id })],
    );
    await client.query("COMMIT");
    wakeIngestionWorker();
    return {
      documentId: document.rows[0]!.id,
      versionId: version.rows[0]!.id,
      jobId: job.rows[0]!.id,
      sha256,
      ingestionStatus: "queued",
    } as const;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
