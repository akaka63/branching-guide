import { describe, expect, it } from 'vitest';
import { esc } from './dom';

describe('esc', () => {
  it('HTML の特殊文字をエスケープする', () => {
    expect(esc('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });
  it('文字列以外も文字列にする', () => {
    expect(esc(42)).toBe('42');
  });
});
