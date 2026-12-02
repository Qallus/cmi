// What kind of image these bytes really are, from the file itself rather than
// its name. SVG is left out: it can carry scripts.
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function imageType(b: Uint8Array): { mime: string; ext: string } | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b.length < 12) return null;
  if (b[0] === 0x89 && text(1, 4) === "PNG") return { mime: "image/png", ext: "png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (text(0, 6) === "GIF87a" || text(0, 6) === "GIF89a") return { mime: "image/gif", ext: "gif" };
  return null;
}
