/** Saves files from the page to the computer: one as it is, several as an uncompressed zip. */

export function download(name: string, content: BlobPart, type = 'application/json'): void {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

const TABLE = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
});

function crc32(data: Uint8Array): number {
    let crc = 0xffffffff;
    for (const byte of data) crc = TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}

/** Little-endian fields as [value, size in bytes]. */
function record(fields: [number, number][]): Uint8Array<ArrayBuffer> {
    const bytes: number[] = [];
    for (const [value, size] of fields) for (let i = 0; i < size; i++) bytes.push((value >>> (i * 8)) & 255);
    return new Uint8Array(bytes);
}

export function zip(files: { name: string; text: string }[]): Blob {
    const encoder = new TextEncoder();
    const body: Uint8Array<ArrayBuffer>[] = [], directory: Uint8Array<ArrayBuffer>[] = [];
    let offset = 0, size = 0;
    for (const file of files) {
        const name = encoder.encode(file.name), data = encoder.encode(file.text);
        // Version, flags, method (stored), time, date (1980-01-01), checksum, sizes, name and extra lengths.
        const shared: [number, number][] = [[20, 2], [0, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4],
            [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
        const local = record([[0x04034b50, 4], ...shared]);
        const entry = record([[0x02014b50, 4], [20, 2], ...shared, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]);
        body.push(local, name, data);
        directory.push(entry, name);
        offset += local.length + name.length + data.length;
        size += entry.length + name.length;
    }
    const end = record([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2],
        [size, 4], [offset, 4], [0, 2]]);
    return new Blob([...body, ...directory, end], { type: 'application/zip' });
}
