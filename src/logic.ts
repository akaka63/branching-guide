export type NodeKind = 'q' | 'end';

export interface Option {
  id: number;
  label: string;
  /** 移動先のステップID。未設定は null */
  target: number | null;
}

export interface FlowNode {
  id: number;
  /** q = 質問、end = 終了の案内 */
  kind: NodeKind;
  title: string;
  body: string;
  options: Option[];
}

export interface Issue {
  /** ng = 行き止まり（先へ進めない）、warn = 注意 */
  level: 'ng' | 'warn';
  node?: FlowNode;
  text: string;
}

export function nodeLabel(n: FlowNode | undefined): string {
  if (!n) return '（削除済み）';
  return n.title || (n.kind === 'q' ? '（無題の質問）' : '（無題の案内）');
}

/** 開始ステップから選択肢をたどって到達できるステップIDの集合 */
export function reachableFrom(nodes: FlowNode[], startId: number | null): Set<number> {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const reach = new Set<number>();
  const stack = startId != null ? [startId] : [];
  while (stack.length) {
    const id = stack.pop()!;
    const n = byId.get(id);
    if (reach.has(id) || !n) continue;
    reach.add(id);
    for (const o of n.options) if (o.target != null) stack.push(o.target);
  }
  return reach;
}

/** いずれかの終了の案内にたどり着けるステップIDの集合（終了から逆向きに広げる） */
export function canReachEnd(nodes: FlowNode[]): Set<number> {
  const ok = new Set(nodes.filter(n => n.kind === 'end').map(n => n.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of nodes) {
      if (!ok.has(n.id) && n.options.some(o => o.target != null && ok.has(o.target))) {
        ok.add(n.id);
        changed = true;
      }
    }
  }
  return ok;
}

/** 手順書の問題点（行き止まり・未入力・到達不能・ループ）を列挙する */
export function analyze(nodes: FlowNode[], startId: number | null): Issue[] {
  const issues: Issue[] = [];
  const ids = new Set(nodes.map(n => n.id));
  if (startId == null || !ids.has(startId)) issues.push({ level: 'ng', text: '開始ステップ（質問）がありません。' });
  for (const n of nodes) {
    if (!n.title.trim()) issues.push({ level: 'warn', node: n, text: `${n.kind === 'q' ? '質問文' : '案内の見出し'}が空です。` });
    if (n.kind !== 'q') continue;
    if (!n.options.length) issues.push({ level: 'ng', node: n, text: '選択肢がありません（行き止まり）。' });
    for (const o of n.options) {
      if (o.target == null || !ids.has(o.target)) {
        issues.push({ level: 'ng', node: n, text: `選択肢「${o.label || '（無題）'}」の移動先が未設定です（行き止まり）。` });
      }
      if (!o.label.trim()) issues.push({ level: 'warn', node: n, text: '文言が空の選択肢があります。' });
    }
  }
  const reach = reachableFrom(nodes, startId);
  for (const n of nodes) if (!reach.has(n.id)) issues.push({ level: 'warn', node: n, text: '開始から到達できません。' });
  // 全選択肢の移動先は設定済みなのに終了へ行けない質問 = 抜け出せないループ
  const endOk = canReachEnd(nodes);
  for (const n of nodes) {
    if (n.kind === 'q' && reach.has(n.id) && !endOk.has(n.id) && n.options.length && n.options.every(o => o.target != null && ids.has(o.target))) {
      issues.push({ level: 'warn', node: n, text: 'どの選択肢を選んでも終了の案内にたどり着けません（ループ）。' });
    }
  }
  return issues;
}

export interface RouteStep { node: FlowNode; label: string | null }

export interface Route {
  steps: RouteStep[];
  /** 到達した終了の案内 */
  end?: FlowNode;
  /** 戻ってしまったステップ（ループ） */
  loop?: FlowNode;
  /** 行き止まりの理由 */
  dead?: '選択肢なし' | '移動先未設定';
}

/** 開始から終了・行き止まり・ループまでの全経路を列挙する（limit 件で打ち切り） */
export function enumerateRoutes(nodes: FlowNode[], startId: number | null, limit = 200): Route[] {
  const byId = new Map(nodes.map(n => [n.id, n]));
  const routes: Route[] = [];
  const walk = (id: number, steps: RouteStep[], seen: Set<number>) => {
    if (routes.length >= limit) return;
    const n = byId.get(id)!;
    if (n.kind === 'end') { routes.push({ steps, end: n }); return; }
    if (!n.options.length) { routes.push({ steps: [...steps, { node: n, label: null }], dead: '選択肢なし' }); return; }
    for (const o of n.options) {
      if (routes.length >= limit) return;
      const next = [...steps, { node: n, label: o.label }];
      const target = o.target != null ? byId.get(o.target) : undefined;
      if (!target) routes.push({ steps: next, dead: '移動先未設定' });
      else if (seen.has(target.id)) routes.push({ steps: next, loop: target });
      else walk(target.id, next, new Set([...seen, target.id]));
    }
  };
  if (startId != null && byId.has(startId)) walk(startId, [], new Set([startId]));
  return routes;
}

/** ステップを削除し、そこを指していた選択肢を未設定に戻した新しい配列を返す */
export function removeNode(nodes: FlowNode[], id: number): FlowNode[] {
  return nodes
    .filter(n => n.id !== id)
    .map(n => ({ ...n, options: n.options.map(o => (o.target === id ? { ...o, target: null } : o)) }));
}
