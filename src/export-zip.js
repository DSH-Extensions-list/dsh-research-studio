/** ZIP writer reused from MIT-licensed Deckforge, Copyright (c) 2026 Deckforge contributors.
 * Full license and attribution: NOTICE.md. Inputs are validated by export-download.js. */
import { deflateRawSync } from "node:zlib";

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const UTF8_FLAG = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
/** Highest entry count the 16-bit end record can describe. */
const MAX_ENTRIES = 0xfffe;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

/**
 * CRC-32 of a buffer, as the ZIP format stores it.
 * @param {Uint8Array} buffer - bytes.
 * @returns {number} unsigned 32-bit checksum.
 */
export function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc = CRC_TABLE[(crc ^ buffer[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Convert a JavaScript date into the DOS date and time pair.
 * @param {Date} date - source date.
 * @returns {{ time: number, date: number }} packed values.
 */
function dosStamp(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time:
      (date.getHours() << 11) |
      (date.getMinutes() << 5) |
      Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/**
 * Convert a DOS stamp back into a date.
 * @param {number} time - packed time.
 * @param {number} date - packed date.
 * @returns {Date} the moment.
 */
/**
 * Write entries into a ZIP archive.
 * @param {Array<{ name: string, data: Uint8Array|string, compress?: boolean, date?: Date }>} entries - archive entries in order.
 * @returns {Buffer} the archive bytes.
 */
export function writeZip(entries) {
  if (!Array.isArray(entries) || entries.length === 0)
    throw new Error("a zip needs at least one entry");
  if (entries.length > MAX_ENTRIES)
    throw new Error(`a zip supports at most ${MAX_ENTRIES} entries`);

  const locals = [];
  const central = [];
  let offset = 0;
  const stamp = dosStamp(new Date());

  for (const entry of entries) {
    const name = Buffer.from(String(entry.name).replace(/^\/+/, ""), "utf8");
    const raw =
      typeof entry.data === "string"
        ? Buffer.from(entry.data, "utf8")
        : Buffer.from(entry.data);
    const compress = entry.compress !== false;
    const body = compress ? deflateRawSync(raw, { level: 1 }) : raw;
    const method = compress ? METHOD_DEFLATE : METHOD_STORE;
    const crc = crc32(raw);
    const time = entry.date !== undefined ? dosStamp(entry.date) : stamp;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time.time, 10);
    local.writeUInt16LE(time.date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, body);

    const header = Buffer.alloc(46);
    header.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(UTF8_FLAG, 8);
    header.writeUInt16LE(method, 10);
    header.writeUInt16LE(time.time, 12);
    header.writeUInt16LE(time.date, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(body.length, 20);
    header.writeUInt32LE(raw.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(offset, 42);
    central.push(header, name);

    offset += local.length + name.length + body.length;
  }

  const centralBuffer = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuffer, end]);
}
