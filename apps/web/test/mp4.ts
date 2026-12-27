type Box = { type: string; body: Buffer };

/** Pudełka MP4: 4 bajty długości, 4 litery typu, treść. */
export function boxes(data: Buffer): Box[] {
  const found: Box[] = [];
  for (let at = 0; at + 8 <= data.length; ) {
    let size = data.readUInt32BE(at);
    let header = 8;
    if (size === 1) {
      size = Number(data.readBigUInt64BE(at + 8));
      header = 16;
    } else if (size === 0) size = data.length - at;
    if (size < header) throw new Error(`Uszkodzone pudełko w bajcie ${at}`);
    found.push({
      type: data.toString('latin1', at + 4, at + 8),
      body: data.subarray(at + header, at + size),
    });
    at += size;
  }
  return found;
}

/** Treść wszystkich pudełek pod ścieżką typów. */
export function all(data: Buffer, [type, ...rest]: readonly string[]): Buffer[] {
  if (!type) return [data];
  return boxes(data)
    .filter((box) => box.type === type)
    .flatMap(({ body }) => all(body, rest));
}

/** Jak `all`, ale pudełko musi być dokładnie jedno. */
export function one(data: Buffer, ...path: string[]): Buffer {
  const [found, ...others] = all(data, path);
  if (!found || others.length > 0) throw new Error(`Oczekiwano jednego ${path.join('/')}`);
  return found;
}

/** Napis `codecs` (RFC 6381) odczytany z konfiguracji kodeka jedynej ścieżki pliku. */
export function codecs(data: Buffer): string {
  const sample = one(data, 'moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd');
  const format = sample.toString('latin1', 12, 16);
  // 8 bajtów nagłówka stsd, 8 nagłówka wpisu i 78 bajtów stałych pól obrazu.
  const settings = sample.subarray(94, 8 + sample.readUInt32BE(8));
  if (format === 'avc1') {
    return `avc1.${one(settings, 'avcC').toString('hex', 1, 4).toUpperCase()}`;
  }
  if (format !== 'av01') throw new Error(`Nieznany format ${format}`);
  const config = one(settings, 'av1C');
  const [levels, flags] = [config.readUInt8(1), config.readUInt8(2)];
  const level = String(levels & 0x1f).padStart(2, '0');
  const tier = flags & 0x80 ? 'H' : 'M';
  const depth = flags & 0x40 ? (flags & 0x20 ? '12' : '10') : '08';
  return `av01.${levels >> 5}.${level}${tier}.${depth}`;
}
