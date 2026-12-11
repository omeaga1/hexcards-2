// Reads collected games one line at a time. A whole patch of games outgrows the longest string Node
// can hold (about 512 MB: readFileSync fails with ERR_STRING_TOO_LONG around 100k games in a bracket),
// so the files are never read in one piece.

import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

/**
 * Yields each record of an NDJSON file in order, skipping blank lines.
 * @param {string | URL} file
 * @returns {AsyncGenerator<any>}
 */
export async function* readNdjson(file) {
  const lines = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of lines) if (line) yield JSON.parse(line);
}
