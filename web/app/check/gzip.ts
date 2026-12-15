// Распаковка gzip для клиента терминала. Формат данных не меняется:
// по возможности используется нативный DecompressionStream, а в браузерах
// без него — небольшой чистый inflate (RFC 1951) + разбор заголовка gzip.

const LEN_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67,
  83, 99, 115, 131, 163, 195, 227, 258,
];
const LEN_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5,
  5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769,
  1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11,
  11, 12, 12, 13, 13,
];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

type Huffman = {
  counts: Uint16Array;
  symbols: Uint16Array;
  maxBits: number;
};

function buildHuffman(lengths: Uint8Array): Huffman {
  let maxBits = 0;
  for (const length of lengths) if (length > maxBits) maxBits = length;
  const counts = new Uint16Array(16);
  for (const length of lengths) if (length > 0) counts[length] += 1;
  const offsets = new Uint16Array(16);
  let total = 0;
  for (let bits = 1; bits <= 15; bits++) {
    offsets[bits] = total;
    total += counts[bits];
  }
  const symbols = new Uint16Array(total);
  const cursor = offsets.slice();
  for (let symbol = 0; symbol < lengths.length; symbol++) {
    const length = lengths[symbol];
    if (length > 0) {
      symbols[cursor[length]] = symbol;
      cursor[length] += 1;
    }
  }
  return { counts, symbols, maxBits };
}

class BitReader {
  private data: Uint8Array;
  private pos: number;
  private end: number;
  private bitBuf = 0;
  private bitCnt = 0;

  constructor(data: Uint8Array, start: number, end: number) {
    this.data = data;
    this.pos = start;
    this.end = end;
  }

  readBits(count: number): number {
    let value = 0;
    for (let i = 0; i < count; i++) {
      if (this.bitCnt === 0) {
        if (this.pos >= this.end) throw new Error("Повреждённые сжатые данные");
        this.bitBuf = this.data[this.pos++];
        this.bitCnt = 8;
      }
      value |= (this.bitBuf & 1) << i;
      this.bitBuf >>= 1;
      this.bitCnt -= 1;
    }
    return value;
  }

  alignToByte(): void {
    this.bitCnt = 0;
    this.bitBuf = 0;
  }

  readUint16LE(): number {
    this.alignToByte();
    if (this.pos + 2 > this.end) throw new Error("Повреждённые сжатые данные");
    const value = this.data[this.pos] | (this.data[this.pos + 1] << 8);
    this.pos += 2;
    return value;
  }

  readBytes(count: number): Uint8Array {
    this.alignToByte();
    if (count < 0 || this.pos + count > this.end) {
      throw new Error("Повреждённые сжатые данные");
    }
    const slice = this.data.subarray(this.pos, this.pos + count);
    this.pos += count;
    return slice;
  }
}

function decodeSymbol(reader: BitReader, huffman: Huffman): number {
  let code = 0;
  let first = 0;
  let index = 0;
  for (let length = 1; length <= huffman.maxBits; length++) {
    code |= reader.readBits(1);
    const count = huffman.counts[length];
    if (code - count < first) {
      return huffman.symbols[index + (code - first)];
    }
    index += count;
    first += count;
    first <<= 1;
    code <<= 1;
  }
  throw new Error("Повреждённые сжатые данные");
}

class ByteWriter {
  private buf = new Uint8Array(65536);
  private len = 0;

  get length(): number {
    return this.len;
  }

  private ensure(extra: number): void {
    const needed = this.len + extra;
    if (needed <= this.buf.length) return;
    let capacity = this.buf.length * 2;
    while (capacity < needed) capacity *= 2;
    const next = new Uint8Array(capacity);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  pushByte(value: number): void {
    this.ensure(1);
    this.buf[this.len++] = value;
  }

  pushBytes(bytes: Uint8Array): void {
    this.ensure(bytes.length);
    this.buf.set(bytes, this.len);
    this.len += bytes.length;
  }

  copyDistance(distance: number, length: number): void {
    if (distance <= 0 || distance > this.len) {
      throw new Error("Повреждённые сжатые данные");
    }
    this.ensure(length);
    const out = this.len;
    for (let i = 0; i < length; i++) {
      this.buf[out + i] = this.buf[out + i - distance];
    }
    this.len += length;
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.len);
  }
}

const FIXED_LIT = new Uint8Array(288);
for (let i = 0; i <= 143; i++) FIXED_LIT[i] = 8;
for (let i = 144; i <= 255; i++) FIXED_LIT[i] = 9;
for (let i = 256; i <= 279; i++) FIXED_LIT[i] = 7;
for (let i = 280; i <= 287; i++) FIXED_LIT[i] = 8;
const FIXED_DIST = new Uint8Array(32).fill(5);
const FIXED_LIT_HUFF = buildHuffman(FIXED_LIT);
const FIXED_DIST_HUFF = buildHuffman(FIXED_DIST);

function decodeHuffmanBlock(
  reader: BitReader,
  writer: ByteWriter,
  litHuff: Huffman,
  distHuff: Huffman,
): void {
  for (;;) {
    const symbol = decodeSymbol(reader, litHuff);
    if (symbol < 256) {
      writer.pushByte(symbol);
    } else if (symbol === 256) {
      return;
    } else if (symbol <= 285) {
      const index = symbol - 257;
      const length = LEN_BASE[index] + reader.readBits(LEN_EXTRA[index]);
      const distSymbol = decodeSymbol(reader, distHuff);
      if (distSymbol > 29) throw new Error("Повреждённые сжатые данные");
      const distance =
        DIST_BASE[distSymbol] + reader.readBits(DIST_EXTRA[distSymbol]);
      writer.copyDistance(distance, length);
    } else {
      throw new Error("Повреждённые сжатые данные");
    }
  }
}

function inflateDeflate(reader: BitReader): Uint8Array {
  const writer = new ByteWriter();
  let final = false;
  while (!final) {
    final = reader.readBits(1) === 1;
    const type = reader.readBits(2);
    if (type === 0) {
      const len = reader.readUint16LE();
      const nlen = reader.readUint16LE();
      if ((len ^ 0xffff) !== nlen) throw new Error("Повреждённые сжатые данные");
      writer.pushBytes(reader.readBytes(len));
    } else if (type === 1) {
      decodeHuffmanBlock(reader, writer, FIXED_LIT_HUFF, FIXED_DIST_HUFF);
    } else if (type === 2) {
      const hlit = reader.readBits(5) + 257;
      const hdist = reader.readBits(5) + 1;
      const hclen = reader.readBits(4) + 4;
      const clLens = new Uint8Array(19);
      for (let i = 0; i < hclen; i++) {
        clLens[CL_ORDER[i]] = reader.readBits(3);
      }
      const clHuff = buildHuffman(clLens);
      const lengths = new Uint8Array(hlit + hdist);
      let offset = 0;
      while (offset < lengths.length) {
        const symbol = decodeSymbol(reader, clHuff);
        if (symbol < 16) {
          lengths[offset++] = symbol;
        } else if (symbol === 16) {
          if (offset === 0) throw new Error("Повреждённые сжатые данные");
          const repeat = 3 + reader.readBits(2);
          const prev = lengths[offset - 1];
          if (offset + repeat > lengths.length) {
            throw new Error("Повреждённые сжатые данные");
          }
          for (let i = 0; i < repeat; i++) lengths[offset++] = prev;
        } else if (symbol === 17) {
          const repeat = 3 + reader.readBits(3);
          if (offset + repeat > lengths.length) {
            throw new Error("Повреждённые сжатые данные");
          }
          offset += repeat;
        } else if (symbol === 18) {
          const repeat = 11 + reader.readBits(7);
          if (offset + repeat > lengths.length) {
            throw new Error("Повреждённые сжатые данные");
          }
          offset += repeat;
        } else {
          throw new Error("Повреждённые сжатые данные");
        }
      }
      const litHuff = buildHuffman(lengths.subarray(0, hlit));
      const distHuff = buildHuffman(lengths.subarray(hlit));
      decodeHuffmanBlock(reader, writer, litHuff, distHuff);
    } else {
      throw new Error("Повреждённые сжатые данные");
    }
  }
  return writer.toUint8Array();
}

/** Синхронная распаковка gzip (RFC 1952) без браузерных API. */
export function inflateGzip(data: Uint8Array): Uint8Array {
  if (data.length < 18 || data[0] !== 0x1f || data[1] !== 0x8b || data[2] !== 8) {
    throw new Error("Файл не является gzip");
  }
  const flags = data[3];
  let pos = 10;
  if (flags & 0x04) {
    if (pos + 2 > data.length) throw new Error("Повреждённый gzip");
    const xlen = data[pos] | (data[pos + 1] << 8);
    pos += 2 + xlen;
  }
  if (flags & 0x08) {
    while (pos < data.length && data[pos] !== 0) pos++;
    pos++;
  }
  if (flags & 0x10) {
    while (pos < data.length && data[pos] !== 0) pos++;
    pos++;
  }
  if (flags & 0x02) pos += 2;
  if (pos > data.length - 8) throw new Error("Повреждённый gzip");
  const reader = new BitReader(data, pos, data.length - 8);
  return inflateDeflate(reader);
}

/** gzip → байты: нативный DecompressionStream, иначе чистый JS-fallback. */
export async function decompressGzip(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== "undefined") {
    const copy = new Uint8Array(bytes);
    const stream = new Blob([copy])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return inflateGzip(bytes);
}
