import { createGunzip } from "node:zlib";
import { Readable } from "node:stream";

/**
 * Minimal streaming reader for the gzipped tarballs GitHub serves. It keeps
 * the contents of the entries `want` accepts and discards the rest without
 * buffering them, so excluded files (secrets included) are never held in
 * memory as text. Handles ustar prefixes, PAX path headers and GNU long
 * names, which is what GitHub archives use.
 */

const BLOCK = 512;

export class TarLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TarLimitError";
  }
}

export type TarOptions = {
  /** Path inside the archive, without GitHub's "owner-repo-sha/" root folder. */
  want: (path: string) => boolean;
  /** Abort when the uncompressed archive exceeds this many bytes. */
  maxUnpackedBytes: number;
  /** Bytes kept per wanted file; longer files are cut. */
  maxFileBytes: number;
};

function readString(block: Buffer, offset: number, length: number): string {
  const slice = block.subarray(offset, offset + length);
  const end = slice.indexOf(0);
  return slice.subarray(0, end === -1 ? slice.length : end).toString("utf8");
}

function readSize(block: Buffer): number {
  const field = block.subarray(124, 136);
  // Base-256 sizes only appear for entries over 8 GB, far beyond any limit here.
  if (field[0]! & 0x80) return Number.MAX_SAFE_INTEGER;
  const text = readString(block, 124, 12).trim();
  return text ? parseInt(text, 8) : 0;
}

function paxPath(data: Buffer): string | undefined {
  let offset = 0;
  const text = data.toString("utf8");
  while (offset < text.length) {
    const space = text.indexOf(" ", offset);
    if (space === -1) break;
    const length = parseInt(text.slice(offset, space), 10);
    if (!length) break;
    const record = text.slice(space + 1, offset + length - 1);
    const eq = record.indexOf("=");
    if (record.slice(0, eq) === "path") return record.slice(eq + 1);
    offset += length;
  }
  return undefined;
}

function stripRoot(path: string): string {
  const slash = path.indexOf("/");
  return slash === -1 ? "" : path.slice(slash + 1);
}

/** Extracts the wanted text files from a .tar.gz byte stream. */
export async function extractTarGz(
  source: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array>,
  options: TarOptions,
): Promise<Map<string, string>> {
  const input = source instanceof ReadableStream ? Readable.fromWeb(source as never) : Readable.from(source);
  const gunzip = input.pipe(createGunzip());
  input.on("error", (error) => gunzip.destroy(error));

  const files = new Map<string, string>();
  let buffer: Buffer = Buffer.alloc(0);
  let unpacked = 0;

  // Parser state for the entry currently being read.
  let remaining = 0; // content bytes left in the current entry
  let padding = 0; // padding bytes left after it
  let current: { path: string; kind: "file" | "pax" | "longname" | "skip"; chunks: Buffer[]; kept: number } | null =
    null;
  let nextPath: string | undefined;
  let done = false;

  const finishEntry = () => {
    if (!current) return;
    const data = Buffer.concat(current.chunks);
    if (current.kind === "pax") nextPath = paxPath(data) ?? nextPath;
    else if (current.kind === "longname") nextPath = readString(data, 0, data.length);
    else if (current.kind === "file") files.set(current.path, data.toString("utf8"));
    current = null;
  };

  for await (const chunk of gunzip as AsyncIterable<Buffer>) {
    unpacked += chunk.length;
    if (unpacked > options.maxUnpackedBytes) {
      gunzip.destroy();
      throw new TarLimitError("The repository archive is larger than this plan can analyze.");
    }
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk;

    while (!done) {
      if (current && remaining > 0) {
        if (buffer.length === 0) break;
        const take = Math.min(remaining, buffer.length);
        const piece = buffer.subarray(0, take);
        if (current.kind !== "skip") {
          const limit = current.kind === "file" ? options.maxFileBytes : 1 << 20;
          const room = Math.max(0, limit - current.kept);
          if (room > 0) {
            const kept = piece.subarray(0, room);
            current.chunks.push(Buffer.from(kept));
            current.kept += kept.length;
          }
        }
        remaining -= take;
        buffer = buffer.subarray(take);
        if (remaining > 0) break;
        finishEntry();
      }
      if (padding > 0) {
        const take = Math.min(padding, buffer.length);
        padding -= take;
        buffer = buffer.subarray(take);
        if (padding > 0) break;
      }
      if (buffer.length < BLOCK) break;

      const header = buffer.subarray(0, BLOCK);
      buffer = buffer.subarray(BLOCK);
      if (header.every((byte) => byte === 0)) {
        // Two zero blocks end the archive; one is enough to stop reading.
        done = true;
        break;
      }

      const size = readSize(header);
      const type = String.fromCharCode(header[156] || 48);
      const name = readString(header, 0, 100);
      const prefix = readString(header, 257, 6).startsWith("ustar") ? readString(header, 345, 155) : "";
      const fullPath = nextPath ?? (prefix ? `${prefix}/${name}` : name);

      let kind: "file" | "pax" | "longname" | "skip" = "skip";
      let path = "";
      if (type === "x") kind = "pax";
      else if (type === "L") kind = "longname";
      else {
        nextPath = undefined;
        if (type === "0" || type === "7") {
          path = stripRoot(fullPath);
          if (path && options.want(path)) kind = "file";
        }
      }

      current = { path, kind, chunks: [], kept: 0 };
      remaining = size;
      padding = (BLOCK - (size % BLOCK)) % BLOCK;
      if (remaining === 0) finishEntry();
    }
    if (done) {
      gunzip.destroy();
      break;
    }
  }

  return files;
}
