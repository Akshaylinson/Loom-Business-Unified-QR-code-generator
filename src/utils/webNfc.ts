export interface NfcRecord {
  recordType: string;
  data?: DataView;
}
export interface NfcReader extends EventTarget {
  scan(options: { signal: AbortSignal }): Promise<void>;
  write(
    message: { records: { recordType: 'url'; data: string }[] },
    options: { signal: AbortSignal; overwrite: boolean },
  ): Promise<void>;
  makeReadOnly?(options: { signal: AbortSignal }): Promise<void>;
}
export function readerClass() {
  if (typeof window === 'undefined' || !window.isSecureContext) return undefined;
  return (window as Window & { NDEFReader?: new () => NfcReader }).NDEFReader;
}
export function readUri(reader: NfcReader, signal: AbortSignal): Promise<string | null> {
  const scan = new AbortController();
  return new Promise((resolve, reject) => {
    const finish = () => {
      scan.abort();
      reader.removeEventListener('reading', read);
      reader.removeEventListener('readingerror', failed);
      signal.removeEventListener('abort', aborted);
    };
    const read = (event: Event) => {
      const { records } = (event as Event & { message: { records: NfcRecord[] } }).message;
      const record = records[0];
      finish();
      resolve(
        records.length === 1 && record?.recordType === 'url' && record.data
          ? new TextDecoder().decode(record.data)
          : null,
      );
    };
    const failed = () => {
      finish();
      reject(new Error('Could not read this tag. Hold one compatible NDEF tag still and retry.'));
    };
    const aborted = () => {
      finish();
      reject(signal.reason);
    };
    if (signal.aborted) return aborted();
    reader.addEventListener('reading', read);
    reader.addEventListener('readingerror', failed);
    signal.addEventListener('abort', aborted, { once: true });
    reader.scan({ signal: scan.signal }).catch((error) => {
      finish();
      reject(error);
    });
  });
}
export async function verifyUri(reader: NfcReader, expected: string, signal: AbortSignal) {
  const actual = await readUri(reader, signal);
  if (actual !== expected)
    throw new Error(
      'Read-back mismatch. Check that this is the selected tag and it contains exactly the expected URL.',
    );
  return actual;
}
export async function writeUri(
  reader: NfcReader,
  destination: string,
  overwrite: boolean,
  signal: AbortSignal,
) {
  await reader.write({ records: [{ recordType: 'url', data: destination }] }, { signal, overwrite });
}
export function nfcMessage(error: unknown) {
  if (!(error instanceof Error)) return 'NFC operation failed. Try reading the tag again.';
  switch (error.name) {
    case 'NotAllowedError':
      return 'NFC permission was denied. Allow access in browser settings.';
    case 'NotSupportedError':
      return 'This phone, browser, or tag does not support the operation. Use manual programming.';
    case 'NotReadableError':
      return 'Enable NFC, unlock the phone, and hold one tag near its antenna.';
    case 'NetworkError':
      return 'Contact was interrupted or the tag is read-only, too small, or already contains data. Inspect it before overwriting.';
    case 'AbortError':
      return 'Operation cancelled.';
    case 'TimeoutError':
      return 'Timed out waiting for the tag. Hold it near the antenna and try again.';
    default:
      return error.message;
  }
}
