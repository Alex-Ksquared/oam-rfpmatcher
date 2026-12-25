import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { env } from "@/server/env";

export interface StorageProvider {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

class DiskStorage implements StorageProvider {
  private root = path.resolve(env.dataDir === "memory" ? path.join(os.tmpdir(), `oam-files-${process.pid}`) : path.join(env.dataDir, "files"));
  private resolve(key: string) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(this.root + path.sep)) throw new Error("Storage key escapes the storage folder");
    return full;
  }
  async put(key: string, bytes: Uint8Array) {
    const file = this.resolve(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
  get(key: string) { return readFile(this.resolve(key)); }
  async delete(key: string) { await rm(this.resolve(key), { force: true }); }
}

class S3Storage implements StorageProvider {
  constructor(private config: NonNullable<typeof env.s3>) {}
  private async client() {
    const { S3Client } = await import("@aws-sdk/client-s3");
    const { endpoint, region, accessKeyId, secretAccessKey } = this.config;
    return new S3Client({ region, endpoint, forcePathStyle: !!endpoint, ...(accessKeyId && secretAccessKey && { credentials: { accessKeyId, secretAccessKey } }) });
  }
  async put(key: string, bytes: Uint8Array, mime: string) {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client()).send(new PutObjectCommand({ Bucket: this.config.bucket, Key: key, Body: bytes, ContentType: mime }));
  }
  async get(key: string) {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const res = await (await this.client()).send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }));
    return Buffer.from(await res.Body!.transformToByteArray());
  }
  async delete(key: string) {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    await (await this.client()).send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
  }
}

let provider: StorageProvider | undefined;
export const storage = (): StorageProvider => (provider ??= env.s3 ? new S3Storage(env.s3) : new DiskStorage());
