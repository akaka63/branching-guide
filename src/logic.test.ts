import { describe, expect, it } from 'vitest';
import { analyze, canReachEnd, enumerateRoutes, reachableFrom, removeNode, type FlowNode } from './logic';

let oid = 100;
const q = (id: number, ...targets: (number | null)[]): FlowNode =>
  ({ id, kind: 'q', title: `Q${id}`, body: '', options: targets.map((t, i) => ({ id: oid++, label: `選択${i + 1}`, target: t })) });
const end = (id: number): FlowNode => ({ id, kind: 'end', title: `E${id}`, body: '', options: [] });

describe('reachableFrom', () => {
  it('選択肢をたどれるステップを集める', () => {
    const nodes = [q(1, 2), q(2, 3), end(3), end(4)];
    expect([...reachableFrom(nodes, 1)].sort()).toEqual([1, 2, 3]);
  });
  it('開始が無ければ空', () => {
    expect(reachableFrom([end(1)], null).size).toBe(0);
  });
});

describe('canReachEnd', () => {
  it('終了へ行けないループを除外する', () => {
    const nodes = [q(1, 2, 3), q(2, 1), end(3), q(4, 5), q(5, 4)];
    expect([...canReachEnd(nodes)].sort()).toEqual([1, 2, 3]);
  });
});

describe('analyze', () => {
  it('問題がなければ空', () => {
    expect(analyze([q(1, 2, 3), end(2), end(3)], 1)).toEqual([]);
  });
  it('未設定の移動先を行き止まりとして報告する', () => {
    const issues = analyze([q(1, 2, null), end(2)], 1);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ level: 'ng', text: expect.stringContaining('選択2') });
  });
  it('選択肢の無い質問を行き止まりにする', () => {
    expect(analyze([q(1)], 1)[0]).toMatchObject({ level: 'ng', text: expect.stringContaining('選択肢がありません') });
  });
  it('開始から届かないステップを注意として報告する', () => {
    const issues = analyze([q(1, 2), end(2), end(3)], 1);
    expect(issues).toEqual([expect.objectContaining({ level: 'warn', text: '開始から到達できません。' })]);
  });
  it('抜け出せないループを検出する', () => {
    const issues = analyze([q(1, 2), q(2, 1)], 1);
    expect(issues.filter(i => i.text.includes('ループ'))).toHaveLength(2);
  });
  it('開始ステップが無いことを報告する', () => {
    expect(analyze([end(1)], null).some(i => i.text.includes('開始ステップ'))).toBe(true);
  });
  it('存在しないステップを指す選択肢も未設定扱い', () => {
    expect(analyze([q(1, 99)], 1).some(i => i.level === 'ng')).toBe(true);
  });
});

describe('enumerateRoutes', () => {
  it('終了・行き止まり・ループの経路を列挙する', () => {
    const nodes = [q(1, 2, 3, null), q(2, 1), end(3)];
    const routes = enumerateRoutes(nodes, 1);
    expect(routes).toHaveLength(3);
    expect(routes[0].loop?.id).toBe(1);
    expect(routes[1].end?.id).toBe(3);
    expect(routes[2].dead).toBe('移動先未設定');
  });
  it('件数の上限で打ち切る', () => {
    // 2択が5段続く → 32経路
    const nodes: FlowNode[] = [];
    for (let i = 1; i <= 5; i++) nodes.push(q(i, i + 1, i + 1));
    nodes.push(end(6));
    expect(enumerateRoutes(nodes, 1)).toHaveLength(32);
    expect(enumerateRoutes(nodes, 1, 10)).toHaveLength(10);
  });
});

describe('removeNode', () => {
  it('削除したステップを指す選択肢を未設定にする', () => {
    const nodes = removeNode([q(1, 2, 3), end(2), end(3)], 2);
    expect(nodes.map(n => n.id)).toEqual([1, 3]);
    expect(nodes[0].options.map(o => o.target)).toEqual([null, 3]);
  });
});
