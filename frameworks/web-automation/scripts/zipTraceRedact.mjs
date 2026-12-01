/**
 * Minimal, dependency-free ZIP rewrite used only to redact secret values out of a Playwright
 * trace.zip's text entries (*.trace, *.network, *.stacks: JSON-lines action/network logs,
 * not binary) before archiving a failed/flaky run. A trace records each action's literal
 * parameters (e.g. a fill() call's typed value), so a failed login's password persists in
 * plaintext there even though it's a "binary" artifact at the zip level.
 *
 * Deliberately not a general-purpose zip library, and deliberately not a shelled-out
 * zip/unzip: run-recorder.mjs's own header comment states "pure Node, no shell involved, so
 * it behaves identically on macOS and Windows": Expand-Archive/Compress-Archive are
 * PowerShell-only, and a `zip`/`unzip` CLI isn't guaranteed present on every engineer's
 * machine, so neither fits that constraint. Every entry (matched or not) is decompressed and
 * recompressed fresh rather than patching only the changed ones in place: simpler and more
 * robust than reasoning about zip data descriptors or preserving exact byte layout, at the
 * cost of recompressing entries that didn't change. trace.zip files are a few MB at most and
 * this only runs once per archived failure, so that cost is negligible.
 *
 * Only Node's built-in zlib (raw DEFLATE) plus a hand-rolled CRC-32 are used: CRC-32 is
 * implemented locally rather than relying on zlib.crc32() (added in a specific Node 20.x
 * point release) to avoid a version floor narrower than this repo's documented "Node 20 or
 * newer" (setup.md Part B).
 */
import * as fs from 'node:fs';
import * as zlib from 'node:zlib';
import { warn } from '@void.01/advanced-logger';

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// The end-of-central-directory record is 22 fixed bytes plus a variable-length (0-65535)
// comment after it: scan backward from EOF, bounded to the maximum possible comment length,
// since a zip comment could otherwise contain bytes that look like the signature.
function findEndOfCentralDirectory(buf) {
  const maxScan = Math.min(buf.length, 65557);
  const earliestStart = buf.length - maxScan;
  for (let i = buf.length - 22; i >= earliestStart; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIGNATURE) return i;
  }
  throw new Error('not a valid zip file (no end-of-central-directory record found)');
}

function parseCentralDirectory(buf) {
  const eocdOffset = findEndOfCentralDirectory(buf);
  const entryCount = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  const entries = [];
  let offset = centralDirOffset;
  for (let i = 0; i < entryCount; i++) {
    if (buf.readUInt32LE(offset) !== CENTRAL_DIR_SIGNATURE) {
      throw new Error(`malformed central directory entry ${i} at offset ${offset}`);
    }
    const method = buf.readUInt16LE(offset + 10);
    const modTime = buf.readUInt16LE(offset + 12);
    const modDate = buf.readUInt16LE(offset + 14);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const uncompressedSize = buf.readUInt32LE(offset + 24);
    const filenameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const localHeaderOffset = buf.readUInt32LE(offset + 42);
    const filename = buf.toString('utf8', offset + 46, offset + 46 + filenameLength);

    entries.push({ filename, method, modTime, modDate, compressedSize, uncompressedSize, localHeaderOffset });
    offset += 46 + filenameLength + extraLength + commentLength;
  }
  return entries;
}

function readEntryData(buf, entry) {
  const base = entry.localHeaderOffset;
  if (buf.readUInt32LE(base) !== LOCAL_HEADER_SIGNATURE) {
    throw new Error(`malformed local file header for "${entry.filename}" at offset ${base}`);
  }
  const filenameLength = buf.readUInt16LE(base + 26);
  const extraLength = buf.readUInt16LE(base + 28);
  const dataStart = base + 30 + filenameLength + extraLength;
  const compressed = buf.subarray(dataStart, dataStart + entry.compressedSize);

  if (entry.method === METHOD_STORE) return Buffer.from(compressed);
  if (entry.method === METHOD_DEFLATE) return zlib.inflateRawSync(compressed);
  throw new Error(`unsupported zip compression method ${entry.method} for "${entry.filename}"`);
}

function writeLocalHeader(filename, method, crc, compressedSize, uncompressedSize, modTime, modDate) {
  const nameBuf = Buffer.from(filename, 'utf8');
  const header = Buffer.alloc(30);
  header.writeUInt32LE(LOCAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(20, 4); // version needed to extract
  header.writeUInt16LE(0, 6); // flags: no data descriptor, standard encoding
  header.writeUInt16LE(method, 8);
  header.writeUInt16LE(modTime, 10);
  header.writeUInt16LE(modDate, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(compressedSize, 18);
  header.writeUInt32LE(uncompressedSize, 22);
  header.writeUInt16LE(nameBuf.length, 26);
  header.writeUInt16LE(0, 28); // extra field length
  return Buffer.concat([header, nameBuf]);
}

function writeCentralDirectoryEntry(
  filename,
  method,
  crc,
  compressedSize,
  uncompressedSize,
  modTime,
  modDate,
  localHeaderOffset
) {
  const nameBuf = Buffer.from(filename, 'utf8');
  const header = Buffer.alloc(46);
  header.writeUInt32LE(CENTRAL_DIR_SIGNATURE, 0);
  header.writeUInt16LE(20, 4); // version made by
  header.writeUInt16LE(20, 6); // version needed to extract
  header.writeUInt16LE(0, 8); // flags
  header.writeUInt16LE(method, 10);
  header.writeUInt16LE(modTime, 12);
  header.writeUInt16LE(modDate, 14);
  header.writeUInt32LE(crc, 16);
  header.writeUInt32LE(compressedSize, 20);
  header.writeUInt32LE(uncompressedSize, 24);
  header.writeUInt16LE(nameBuf.length, 28);
  header.writeUInt16LE(0, 30); // extra field length
  header.writeUInt16LE(0, 32); // comment length
  header.writeUInt16LE(0, 34); // disk number start
  header.writeUInt16LE(0, 36); // internal attributes
  header.writeUInt32LE(0, 38); // external attributes
  header.writeUInt32LE(localHeaderOffset, 42);
  return Buffer.concat([header, nameBuf]);
}

/**
 * Rewrites zipPath in place, replacing every occurrence of any string in `secrets` with
 * `***REDACTED***`, inside entries for which `isTextEntry(filename)` returns true. Returns
 * true if anything was actually redacted; false (and leaves the file untouched) otherwise -
 * including when the file isn't a valid zip, which is logged rather than thrown, matching
 * this archiver's existing never-throw posture for best-effort post-processing.
 *
 * `strict: true` throws instead of skipping a zip it cannot read or parse: for callers that must
 * not publish an artifact whose redaction did not happen (a CI step that scrubs uploads, say).
 */
export function redactZipTextEntries(zipPath, { isTextEntry, secrets, strict = false }) {
  if (!secrets.length) return false;

  let original;
  let entries;
  try {
    original = fs.readFileSync(zipPath);
    entries = parseCentralDirectory(original);
  } catch (err) {
    if (strict) throw new Error(`cannot redact ${zipPath}: ${err.message}`);
    warn.log(`[archive] skipping trace redaction for ${zipPath} (${err.message})`);
    return false;
  }

  let anyRedacted = false;
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    let content = readEntryData(original, entry);
    if (isTextEntry(entry.filename)) {
      // An entry that survives a UTF-8 round trip is decoded as UTF-8. Anything else (an image or font under
      // resources/, or text with one stray non-UTF-8 byte) goes through latin1, which maps every byte to one
      // character and back, so the rewrite is lossless and body references stay valid. The old guard skipped
      // such entries, which left a secret in a slightly malformed text body with no failure, even in strict mode.
      const utf8 = Buffer.from(content.toString('utf8'), 'utf8').equals(content);
      const encoding = utf8 ? 'utf8' : 'latin1';
      let text = content.toString(encoding);
      let changed = false;
      for (const secret of secrets) {
        const needle = utf8 ? secret : Buffer.from(secret, 'utf8').toString('latin1');
        if (text.includes(needle)) {
          text = text.split(needle).join('***REDACTED***');
          changed = true;
        }
      }
      if (changed) {
        content = Buffer.from(text, encoding);
        anyRedacted = true;
      }
    }

    const crc = crc32(content);
    const compressed = entry.method === METHOD_DEFLATE ? zlib.deflateRawSync(content, { level: 9 }) : content;

    const localHeader = writeLocalHeader(
      entry.filename,
      entry.method,
      crc,
      compressed.length,
      content.length,
      entry.modTime,
      entry.modDate
    );
    localParts.push(localHeader, compressed);

    centralParts.push(
      writeCentralDirectoryEntry(
        entry.filename,
        entry.method,
        crc,
        compressed.length,
        content.length,
        entry.modTime,
        entry.modDate,
        offset
      )
    );
    offset += localHeader.length + compressed.length;
  }

  if (!anyRedacted) return false;

  const centralDirStart = offset;
  const centralDir = Buffer.concat(centralParts);

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // disk with central directory start
  eocd.writeUInt16LE(entries.length, 8); // entries on this disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(centralDirStart, 16);
  eocd.writeUInt16LE(0, 20); // comment length

  const rebuilt = Buffer.concat([...localParts, centralDir, eocd]);
  const tmpPath = `${zipPath}.redact-tmp`;
  fs.writeFileSync(tmpPath, rebuilt);
  fs.renameSync(tmpPath, zipPath);
  return true;
}
