import { languageCodes, languages } from './catalog';
import type { TranslationClient } from './translation';

export type MlKitModule = {
  getSupportedLanguages(): Promise<string[]>;
  translate(id: string, source: string, target: string, lines: string[]): Promise<string[]>;
  cancel(id: string): Promise<void>;
};

let requestSequence = 0;
export function createMlKitTranslationClient(native: MlKitModule | null): TranslationClient {
  const unavailable = 'ML Kit is missing from this build. Install the Verse test APK; Expo Go cannot run this translator.';
  return {
    configured: native !== null,
    onDevice: true,
    async languages(signal) {
      if (signal?.aborted) throw new Error('Checking translation models was cancelled.');
      if (!native) throw new Error(unavailable);
      const supported = await native.getSupportedLanguages();
      if (signal?.aborted) throw new Error('Checking translation models was cancelled.');
      const codes = languageCodes.filter(code => supported.includes(code));
      return codes.map(code => ({ code, name: languages[code].name, targets: codes.filter(target => target !== code) }));
    },
    async translate(request, signal) {
      if (signal?.aborted) throw new Error('Translation cancelled.');
      if (!native) throw new Error(unavailable);
      if (!languageCodes.includes(request.source) || !languageCodes.includes(request.target) || request.source === request.target ||
        !Array.isArray(request.lines) || !request.lines.length || request.lines.length > 2000 ||
        request.lines.some(line => typeof line !== 'string' || line.length > 2000) ||
        request.lines.reduce((size, line) => size + line.length, 0) > 1_000_000) {
        throw new Error('Choose different supported source and translation languages and valid lyrics.');
      }
      const id = `verse-${Date.now()}-${++requestSequence}`;
      return new Promise<string[]>((resolve, reject) => {
        let settled = false;
        let timer: ReturnType<typeof setTimeout>;
        const finish = (error?: Error, values?: string[]) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
          if (error) reject(error); else resolve(values!);
        };
        const stop = (message: string) => {
          finish(new Error(message));
          // ML Kit may finish an in-progress model download, but no subsequent
          // lines are translated or saved after cancellation.
          void native.cancel(id).catch(() => {});
        };
        const abort = () => stop('Translation cancelled.');
        timer = setTimeout(() => stop('Translation timed out. Connect to Wi-Fi to download language models, then retry.'), 300_000);
        signal?.addEventListener('abort', abort, { once: true });
        native.translate(id, request.source, request.target, request.lines).then(values => {
          if (!Array.isArray(values) || values.length !== request.lines.length || values.some((value, i) =>
            typeof value !== 'string' || value.length > 8000 || (request.lines[i].trim() && !value.trim()))) {
            finish(new Error('The translation response did not match your lyrics. Please retry.'));
          } else finish(undefined, values);
        }, error => finish(error instanceof Error ? error : new Error('On-device translation failed. Please retry.')));
      });
    },
  };
}
