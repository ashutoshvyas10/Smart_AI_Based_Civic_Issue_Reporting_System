import sharp from "sharp";

/**
 * Compute 64-bit difference hash (dHash) hex string from an image buffer.
 */
export async function computeImageDhash(buffer: Buffer): Promise<string | null> {
  try {
    const { data } = await sharp(buffer)
      .grayscale()
      .resize(9, 8, { fit: "fill" })
      .raw()
      .toBuffer({ resolveWithObject: true });

    let bits = 0n;
    for (let row = 0; row < 8; row++) {
      const rowOffset = row * 9;
      for (let col = 0; col < 8; col++) {
        bits = (bits << 1n) | (data[rowOffset + col] > data[rowOffset + col + 1] ? 1n : 0n);
      }
    }
    return bits.toString(16).padStart(16, "0");
  } catch {
    return null;
  }
}

export function hammingDistanceHex(hexA?: string | null, hexB?: string | null): number | null {
  if (!hexA || !hexB || hexA.length !== hexB.length) return null;
  let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}
