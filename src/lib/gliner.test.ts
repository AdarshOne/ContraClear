import { describe, it, expect } from 'vitest';
import { vocab, tokenizeWord, splitWords, encode, decode, MAX_WIDTH } from './gliner';
const v = vocab([['[PAD]', 0], ['[CLS]', 0], ['[SEP]', 0], ['[UNK]', 0], ['▁', -3], ['▁sixty', -5], ['▁six', -4], ['ty', -4], ['▁days', -5], ['s', -6], ['▁day', -5]]);
describe('GLiNER helpers', () => {
  it('picks the best-scoring split', () => { expect(tokenizeWord(v, 'sixty')).toEqual([5]); expect(tokenizeWord(v, 'days')).toEqual([8]); });
  it('marks unknown characters', () => { expect(tokenizeWord(v, 'six?')).toEqual([6, 3]); });
  it('splits words like GLiNER', () => { expect(splitWords('sixty (60) days').map(w => w.t)).toEqual(['sixty', '(', '60', ')', 'days']); });
  it('lays out prompt, words and spans', () => {
    const w = splitWords('sixty days'), f = encode(v, ['day'], w);
    expect([...f.inputIds].map(Number)).toEqual([1, 128002, 10, 128003, 5, 8, 2]);
    expect([...f.wordsMask].map(Number)).toEqual([0, 0, 0, 0, 1, 2, 0]);
    expect(f.spans).toBe(2 * MAX_WIDTH); expect([...f.spanMask.slice(0, 3)]).toEqual([1, 1, 0]); expect([...f.spanMask.slice(MAX_WIDTH, MAX_WIDTH + 2)]).toEqual([1, 0]);
  });
  it('keeps the best non-overlapping spans', () => {
    const text = 'sixty days', w = splitWords(text), l = new Float32Array(2 * MAX_WIDTH); l[0] = 1; l[1] = 3; l[MAX_WIDTH] = 2;
    expect(decode(l, ['period'], w, text).map(s => s.text)).toEqual(['sixty days']);
  });
});
