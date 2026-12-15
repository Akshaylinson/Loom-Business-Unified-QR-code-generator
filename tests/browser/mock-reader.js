// Test-only NDEF adapter installed before the application starts.
const state = { uri: 'https://example.org/', fail: false, locked: false, hold: false };
Object.assign(window, {
  mockNfc: state,
  NDEFReader: class extends EventTarget {
    async write(message, opts) {
      if (state.fail || (state.uri && !opts.overwrite))
        throw new DOMException('Write refused', 'NetworkError');
      if (message.records.length !== 1 || message.records[0]?.recordType !== 'url')
        throw Error('Expected a single URI record');
      state.uri = message.records[0].data;
    }
    async scan(opts) {
      if (state.hold) return;
      setTimeout(() => {
        if (!opts.signal.aborted)
          this.dispatchEvent(
            Object.assign(new Event('reading'), {
              message: {
                records: [
                  { recordType: 'url', data: new DataView(new TextEncoder().encode(state.uri).buffer) },
                ],
              },
            }),
          );
      }, 10);
    }
    async makeReadOnly() {
      state.locked = true;
    }
  },
});
