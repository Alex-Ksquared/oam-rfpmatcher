import type { Brand } from "@/lib/types";

/** Reads an uploaded PNG or JPEG data URL. Anything else falls back to the typographic wordmark. */
export function logoImage(logo: Brand["logo"]): { type: "png" | "jpg"; data: Buffer; dataUrl: string; fit: (maxW: number, maxH: number) => { width: number; height: number } } | null {
  const m = /^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/.exec(logo ?? "");
  if (!m) return null;
  const data = Buffer.from(m[2]!, "base64");
  const type = m[1] === "png" ? "png" : "jpg";
  const size = type === "png" ? pngSize(data) : jpegSize(data);
  if (!size || !size.width || !size.height) return null;
  return {
    type, data, dataUrl: m[0],
    fit: (maxW, maxH) => { const k = Math.min(maxW / size.width, maxH / size.height); return { width: Math.round(size.width * k), height: Math.round(size.height * k) }; },
  };
}
const pngSize = (b: Buffer) => (b.length > 24 && b.toString("latin1", 1, 4) === "PNG" ? { width: b.readUInt32BE(16), height: b.readUInt32BE(20) } : null);
function jpegSize(b: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
