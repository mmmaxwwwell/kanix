import type { ExportBundle } from '../editor/types';

/** Maximum encoded payload size in bytes (8KB per FR-602). */
const MAX_ENCODED_BYTES = 8 * 1024;

/** Thrown when encoding or decoding a share URL payload fails. */
export class EncodingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncodingError';
  }
}

/**
 * Encode an ExportBundle for use in a share URL.
 *
 * Pipeline: JSON.stringify → gzip (CompressionStream) → base64url.
 * Throws EncodingError if the encoded result exceeds 8KB.
 */
export async function encode(bundle: ExportBundle): Promise<string> {
  const json = JSON.stringify(bundle);
  const jsonBytes = new TextEncoder().encode(json);

  // Compress with gzip via CompressionStream
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  const reader = cs.readable.getReader();

  // Write and close in one go
  writer.write(jsonBytes);
  writer.close();

  // Collect compressed chunks
  const chunks: Uint8Array[] = [];
  let totalLength = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    totalLength += value.byteLength;
  }

  // Concatenate chunks
  const compressed = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    compressed.set(chunk, offset);
    offset += chunk.byteLength;
  }

  // Encode to base64url
  const encoded = base64urlEncode(compressed);

  if (encoded.length > MAX_ENCODED_BYTES) {
    throw new EncodingError(
      `Encoded payload is ${encoded.length} bytes, exceeding the ${MAX_ENCODED_BYTES}-byte limit. Use file export instead.`,
    );
  }

  return encoded;
}

/** Convert a Uint8Array to a base64url string (no padding). */
function base64urlEncode(bytes: Uint8Array): string {
  // Convert to binary string
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  // btoa → base64 → base64url
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
