import * as v from 'valibot';
import { ExportBundleSchema } from '../editor/schemas';
import type { ExportBundle } from '../editor/types';
import { EncodingError } from './encode';

/**
 * Decode a share URL payload back into an ExportBundle.
 *
 * Pipeline: base64url → gunzip (DecompressionStream) → JSON.parse → valibot validate.
 * Throws EncodingError on any failure (bad base64, decompression error, invalid JSON, schema failure).
 */
export async function decode(encoded: string): Promise<ExportBundle> {
  let compressed: Uint8Array;
  try {
    compressed = base64urlDecode(encoded);
  } catch {
    throw new EncodingError('Invalid base64url encoding in share URL payload.');
  }

  let jsonBytes: Uint8Array;
  try {
    const ds = new DecompressionStream('gzip');
    const writer = ds.writable.getWriter();
    const reader = ds.readable.getReader();

    // Write and close; catch writer errors (e.g. if stream aborts due to bad data)
    const writePromise = writer.write(compressed as unknown as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => {});

    const chunks: Uint8Array[] = [];
    let totalLength = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      totalLength += value.byteLength;
    }

    await writePromise;

    jsonBytes = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of chunks) {
      jsonBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } catch {
    throw new EncodingError('Failed to decompress share URL payload (invalid gzip data).');
  }

  const jsonStr = new TextDecoder().decode(jsonBytes);

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw new EncodingError('Failed to parse share URL payload as JSON.');
  }

  const result = v.safeParse(ExportBundleSchema, parsed);
  if (!result.success) {
    const issues = result.issues.map((i) => i.message).join('; ');
    throw new EncodingError(`Share URL payload failed schema validation: ${issues}`);
  }

  return result.output as ExportBundle;
}

/** Decode a base64url string (no padding) to a Uint8Array. */
function base64urlDecode(str: string): Uint8Array {
  // base64url → base64
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  // Add padding
  const pad = base64.length % 4;
  if (pad === 2) base64 += '==';
  else if (pad === 3) base64 += '=';

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
