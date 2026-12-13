// Runs GLiNER small v2.1 (int8, ~183 MB) with ONNX Runtime Web on WebAssembly. The model and its tokenizer are
// downloaded once from Hugging Face and kept in the browser's cache. Clause text never leaves this worker.
import * as ort from 'onnxruntime-web';
import { vocab, splitWords, encode, decode, type Vocab } from './gliner';
declare const __ORT_VERSION__: string;
ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${__ORT_VERSION__}/dist/`;
ort.env.wasm.numThreads = 1;
const BASE = 'https://huggingface.co/onnx-community/gliner_small-v2.1/resolve/main/';
let session: ort.InferenceSession | null = null, voc: Vocab | null = null;
async function get(url: string, size: number, progress: (got: number) => void): Promise<Uint8Array> {
  const cache = await caches.open('contraclear-models').catch(() => null);
  const hit = await cache?.match(url); if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); progress(b.length); return b; }
  const r = await fetch(url); if (!r.ok || !r.body) throw new Error(`reader download failed (HTTP ${r.status})`);
  const parts: Uint8Array[] = []; let got = 0; const rd = r.body.getReader();
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; progress(Math.min(got, size)); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  await cache?.put(url, new Response(buf.slice().buffer)).catch(() => {}); return buf;
}
self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'load') {
      if (!session) {
        const TOK = 8.7e6, MOD = 183.4e6; let a = 0, b = 0; const tell = () => postMessage({ type: 'progress', mb: (a + b) / 1e6, of: (TOK + MOD) / 1e6 });
        const [tj, model] = await Promise.all([get(BASE + 'tokenizer.json', TOK, g => { a = g; tell(); }), get(BASE + 'onnx/model_int8.onnx', MOD, g => { b = g; tell(); })]);
        voc = vocab(JSON.parse(new TextDecoder().decode(tj)).model.vocab);
        session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
      }
      postMessage({ type: 'ready', id: m.id });
    } else if (m.type === 'run') {
      const out = [];
      for (const { text, labels } of m.jobs as { text: string; labels: string[] }[]) {
        const w = splitWords(text).slice(0, 380); if (!w.length) { out.push([]); continue; }
        const f = encode(voc!, labels, w), T = (d: BigInt64Array, s: number[]) => new ort.Tensor('int64', d, s);
        const r = await session!.run({ input_ids: T(f.inputIds, [1, f.seq]), attention_mask: T(f.attention, [1, f.seq]), words_mask: T(f.wordsMask, [1, f.seq]), text_lengths: T(f.textLen, [1, 1]), span_idx: T(f.spanIdx, [1, f.spans, 2]), span_mask: new ort.Tensor('bool', f.spanMask, [1, f.spans]) });
        out.push(decode(r.logits.data as Float32Array, labels, w, text, 0.3));
      }
      postMessage({ type: 'run', id: m.id, out });
    }
  } catch (err: any) { postMessage({ type: 'error', id: m.id, message: String(err?.message || err) }); }
};
