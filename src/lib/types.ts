export type K = 'g' | 'y' | 'o' | 'a' | 'u' | 'r';
/** Repeats that can be put on a calendar. */
export type Recur = 'monthly' | 'quarterly' | 'semiannual' | 'yearly';
export interface Seg { x: string; q: number; qid: string }
export interface Para { lead: string; segs: Seg[] }
export interface Page { n: number; file: string; h: string; paras: Para[] }
export interface Side { by: string; v: string; quote: string; ref: string; qid: string; note: string }
export interface Item {
  id: number; k: K; kind: 'money' | 'date' | 'duty';
  sentence: string; value: string; who: string; due: string;
  rules: string; ai?: string; quote: string; ref: string; qid: string; page: number; cal: 0 | 1;
  formula?: string[]; conf?: Side[];
  iso?: string; recur?: Recur; amt?: number;
  /** How often it repeats, in words ("Every quarter"), when the clause says so. */
  every?: string;
  /** What the rules check read, in a form the AI check can be compared against. */
  fact?: Fact;
  /** Why the on-device check could not vouch for this item, when it couldn't. */
  aiNote?: string;
  /** The clause this item came from (`clauseId#occurrence`, see src/anchor). */
  anchor?: string;
}
export type Cls = 'payment' | 'late' | 'tax' | 'term' | 'renewal' | 'cancel' | 'deadline' | 'notice' | 'insurance' | 'duty' | 'other';
/** Which way notice works: it stops an automatic renewal, or it's how you renew. */
export type RenewDir = 'auto' | 'option' | 'unclear';
export interface Fact { cls: Cls; dir?: RenewDir; /** Notice period of a renewal. */ span?: { n: number; unit: 'day' | 'week' | 'month' | 'year'; biz: boolean }; /** End of the term a renewal counts back from. */ end?: string; /** Length of the term, when the end date is worked out from it. */ months?: number; amt?: number; /** What the amount covers: 'once', 'monthly', 'quarterly', 'yearly' or a label ("Every 6 months"). */ freq?: string; /** How it's split up, when that differs ("annual fee … in monthly instalments"). */ paid?: string; iso?: string; days?: number; biz?: boolean; pct?: number; tax?: boolean; methods?: string[]; /** How often a duty repeats, and whether a date came with it. */ every?: string; dated?: boolean }
export type DateKind = 'Due' | 'Renewal' | 'Conditional';
/** Review-panel fields. trigger/condition/action are always exact text from the clause, or empty. */
export interface Edits { type?: string; dateKind?: DateKind; date?: string; value?: string; who?: string; trigger?: string; condition?: string; action?: string; /** The quote, when the user moved its ends. */ quote?: string; /** Plain-language line and fixed date (ISO), as the user set them. */ title?: string; iso?: string }
export interface NotFound { t: string; d: string; s: string }
export interface Tracked { id: number; kind: string; title: string; who: string; rem: string; txt: string; page: number; anchor?: string }
export interface Contract {
  id: string; name: string; cp: string; type: string; year: string; src: string; files: string[];
  pages: Page[]; items: Item[]; nf: NotFound[]; added: string; sample?: boolean; lines?: boolean;
  /** True once saved: only the clauses that items or tracked text come from are kept, not the whole text. */
  slim?: boolean;
  /** A scan still being read in the background: pages read so far (and the total, when known). Never saved. */
  scanning?: { done: number; of: number };
  /** Document family (stable across versions), this version's hash and its number, from clause anchoring. */
  docId?: string; versionId?: string; version?: number;
  /** What the user changed on an item in the review panel. */
  edits?: Record<number, Edits>;
  /** When the user marked a clause's hand-marked triggers as happened: item id → trigger index → ISO date. */
  fired?: Record<number, Record<number, string>>;
  /** The text was read from a scan by OCR, so wording should be checked carefully. */
  ocr?: boolean;
  /** OCR confidence per page (0–1), for scanned files. */
  ocrQuality?: number[];
  conf: Record<number, { v: string; how: 'confirmed' | 'edited' }>; dis: Record<number, boolean>;
  hist: Record<number, string[]>; pick: Record<number, number>; accepted: boolean; tracked: Tracked[];
}
export interface Settings { prov: string; rem: string; lock: string; copies: boolean; eng: 'rules' | 'device' | 'gliner' | 'llm' | 'cloud' }
export interface Db { contracts: Contract[]; settings: Settings; cpo: Record<string, string>; calPrompt: boolean; recent: string[] }
export const emptyDb = (): Db => ({ contracts: [], settings: { prov: 'Ontario', rem: '2 weeks and 2 days before', lock: '15 minutes', copies: false, eng: 'device' }, cpo: {}, calPrompt: true, recent: [] });
export const COL: Record<K, [string, string, string]> = {
  a: ['#A66F00', '#FFF4D6', 'AI check only: please confirm'],
  u: ['#A66F00', '#FFF4D6', 'Added by you: please confirm'],
  g: ['#1E7B3A', '#EAF5EE', 'Both checks agree'], y: ['#A66F00', '#FFF4D6', 'Checks disagree: please confirm'],
  o: ['#A66F00', '#FFF4D6', 'Rules check only: please confirm'], r: ['#C62828', '#FCE9E8', 'Couldn’t verify'],
};
/** Status that drives the UI. One check alone never counts as agreed. */
export const eff = (it: Item): K => (it.ai === undefined ? (it.k === 'r' || it.k === 'u' ? it.k : 'o') : it.k);
/** Both readings agreed on this item, so it counts as verified without the user. */
export const agreed = (it: Item) => eff(it) === 'g';
/** Needs review: the readings didn't agree (or there was only one) and the user hasn't confirmed or dismissed it. */
export const isNeed = (c: Contract, id: number) => { if (c.conf[id] !== undefined || c.dis[id]) return false; const it = c.items.find(i => i.id === id); return !it || !agreed(it); };
