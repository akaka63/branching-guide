import { $, esc } from './dom';
import { analyze, enumerateRoutes, nodeLabel, removeNode, type FlowNode, type NodeKind } from './logic';

type View = 'Edit' | 'Trial' | 'Check';

// ---- 状態（メモリのみ） ----
let seq = 1;
const uid = () => seq++;
let nodes: FlowNode[] = [];
let startId: number | null = null;
let selectedId: number | null = null;
/** 試行中の状態。dead は行き止まりになった選択肢の文言（行き止まりでなければ null） */
let trial: { current: number | null; path: { nodeId: number; optionLabel: string }[]; dead: string | null } | null = null;

const byId = (id: number | null) => nodes.find(n => n.id === id);

function makeNode(kind: NodeKind, title = '', body = ''): FlowNode {
  const n: FlowNode = { id: uid(), kind, title, body, options: [] };
  nodes.push(n);
  if (startId == null && kind === 'q') startId = n.id;
  return n;
}

// サンプル：パソコンが起動しない
{
  const q1 = makeNode('q', '電源ランプは点きますか？', 'パソコンの電源ボタンを押して、本体の電源ランプを確認してください。');
  const q2 = makeNode('q', '電源ケーブルは接続されていますか？', 'コンセントと本体の両方を確認してください。');
  const q3 = makeNode('q', '画面に何か表示されますか？', 'メーカーのロゴやエラーメッセージが出ていないか確認してください。');
  const e1 = makeNode('end', 'ケーブルを接続して再起動', '電源ケーブルをしっかり差し込み、もう一度電源ボタンを押してください。');
  const e2 = makeNode('end', '修理窓口へ連絡', '電源まわりの故障が考えられます。購入店またはメーカーの修理窓口に連絡してください。');
  const e3 = makeNode('end', 'モニターの接続を確認', 'モニターの電源と映像ケーブルを確認してください。');
  const o = (label: string, target: FlowNode | null) => ({ id: uid(), label, target: target?.id ?? null });
  q1.options = [o('点く', q3), o('点かない', q2)];
  q2.options = [o('接続されていない', e1), o('接続されている', e2)];
  q3.options = [o('何も表示されない', e3), o('エラーが表示される', null)]; // 行き止まりの例
  selectedId = q1.id;
}

// ---- 画面切り替え ----
function show(view: View): void {
  for (const v of ['Edit', 'Trial', 'Check'] as const) {
    $('view' + v).hidden = v !== view;
    $('tab' + v).classList.toggle('active', v === view);
  }
  if (view === 'Trial') {
    if (!trial) startTrial();
    renderTrial();
  }
  if (view === 'Check') renderCheck();
}
$('tabEdit').onclick = () => show('Edit');
$('tabTrial').onclick = () => { trial = null; show('Trial'); };
$('tabCheck').onclick = () => show('Check');

// ---- 編集 ----
function renderNodeList(): void {
  $('nodeList').innerHTML = nodes.map(n => {
    const unset = n.kind === 'q' ? n.options.filter(o => o.target == null).length : 0;
    return `<button class="node-item ${n.id === selectedId ? 'sel' : ''}" data-id="${n.id}">
      <div class="row" style="gap:4px;margin-bottom:2px">
        ${n.id === startId ? '<span class="badge ok">開始</span>' : ''}
        <span class="badge">${n.kind === 'q' ? '質問' : '終了'}</span>
        ${n.kind === 'q' ? `<span class="badge">選択肢 ${n.options.length}</span>` : ''}
        ${unset ? `<span class="badge warn">未設定 ${unset}</span>` : ''}
      </div>
      <div class="t">${esc(nodeLabel(n))}</div></button>`;
  }).join('') || '<p class="muted small">ステップがありません。</p>';
}
$('nodeList').addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-id]');
  if (b) { selectedId = Number(b.dataset.id); renderEdit(); }
});

const targetText = (n: FlowNode) => `${n.kind === 'q' ? '質問' : '終了'}：${nodeLabel(n)}`;
function targetOptions(cur: number | null, selfId: number): string {
  return '<option value="">（未設定）</option>' +
    nodes.filter(n => n.id !== selfId).map(n => `<option value="${n.id}" ${n.id === cur ? 'selected' : ''}>${esc(targetText(n))}</option>`).join('') +
    `<option value="${selfId}" data-self ${cur === selfId ? 'selected' : ''}>（この質問に戻る）</option>` +
    '<option value="new-q">＋ 新しい質問を作成</option><option value="new-end">＋ 新しい終了の案内を作成</option>';
}

function renderEditor(): void {
  const editor = $('editor');
  const n = byId(selectedId);
  if (!n) {
    editor.innerHTML = '<p class="muted">左の一覧からステップを選択するか、追加してください。</p>';
    return;
  }
  const isQ = n.kind === 'q';
  editor.innerHTML = `
    <div class="row between" style="margin-bottom:10px">
      <h2 style="margin:0">${isQ ? '質問を編集' : '終了の案内を編集'}</h2>
      <div class="row">
        ${isQ ? `<button class="small" id="setStart" ${n.id === startId ? 'disabled' : ''}>${n.id === startId ? '開始ステップ' : '開始に設定'}</button>` : ''}
        <button class="small danger" id="delNode">削除</button>
      </div>
    </div>
    <div class="field"><label for="nTitle">${isQ ? '質問文' : '案内の見出し'}</label><input type="text" id="nTitle" value="${esc(n.title)}"></div>
    <div class="field"><label for="nBody">${isQ ? '補足説明（任意）' : '終了時の案内'}</label><textarea id="nBody" rows="3">${esc(n.body)}</textarea></div>
    ${isQ ? `
      <label>選択肢と移動先</label>
      <div id="opts">${n.options.map(o => `
        <div class="opt-row" data-oid="${o.id}">
          <input type="text" data-f="label" value="${esc(o.label)}" placeholder="選択肢の文言">
          <select data-f="target" class="${o.target == null ? 'unset' : ''}" aria-label="移動先">${targetOptions(o.target, n.id)}</select>
          <button class="small danger" data-f="del" aria-label="選択肢を削除">×</button>
        </div>`).join('') || '<p class="muted small">選択肢がありません。</p>'}</div>
      <button class="small" id="addOpt" style="margin-top:4px">＋ 選択肢を追加</button>` : ''}
  `;
  $<HTMLInputElement>('nTitle').oninput = e => {
    n.title = (e.target as HTMLInputElement).value;
    renderNodeList();
    refreshTargetLabels();
    updateBadge();
  };
  $<HTMLTextAreaElement>('nBody').oninput = e => { n.body = (e.target as HTMLTextAreaElement).value; };
  $('delNode').onclick = () => {
    if (!confirm(`「${nodeLabel(n)}」を削除しますか？\nこのステップを移動先にしている選択肢は「未設定」になります。`)) return;
    nodes = removeNode(nodes, n.id);
    if (startId === n.id) startId = nodes.find(x => x.kind === 'q')?.id ?? null;
    selectedId = nodes[0]?.id ?? null;
    renderEdit();
  };
  if (!isQ) return;

  const opts = $('opts');
  const optionOf = (el: Element) => n.options.find(o => o.id === Number(el.closest<HTMLElement>('.opt-row')?.dataset.oid));
  $('setStart').onclick = () => { startId = n.id; renderEdit(); };
  $('addOpt').onclick = () => {
    n.options.push({ id: uid(), label: '', target: null });
    renderEdit();
    $('opts').lastElementChild?.querySelector('input')?.focus();
  };
  opts.addEventListener('input', e => {
    const input = e.target as HTMLInputElement;
    const o = optionOf(input);
    if (o && input.dataset.f === 'label') o.label = input.value;
  });
  opts.addEventListener('change', e => {
    const sel = e.target as HTMLSelectElement;
    const o = optionOf(sel);
    if (!o || sel.dataset.f !== 'target') return;
    if (sel.value === 'new-q' || sel.value === 'new-end') {
      const created = makeNode(sel.value === 'new-q' ? 'q' : 'end');
      o.target = created.id;
      selectedId = created.id;   // 作ったステップの編集へ移る
      renderEdit();
      $('nTitle').focus();
      return;
    }
    o.target = sel.value === '' ? null : Number(sel.value);
    sel.classList.toggle('unset', o.target == null);
    renderNodeList();
    updateBadge();
  });
  opts.addEventListener('click', e => {
    const b = e.target as HTMLElement;
    if (b.dataset.f !== 'del') return;
    n.options = n.options.filter(o => o !== optionOf(b));
    renderEdit();
  });
}

/** 質問名を変えたときに移動先プルダウンの表示を更新する（入力欄のフォーカスを失わないよう option の文字だけ） */
function refreshTargetLabels(): void {
  document.querySelectorAll<HTMLOptionElement>('#opts select option').forEach(op => {
    const n = byId(Number(op.value));
    if (n && !op.hasAttribute('data-self')) op.textContent = targetText(n);
  });
}
function renderEdit(): void { renderNodeList(); renderEditor(); updateBadge(); }
$('addQ').onclick = () => { selectedId = makeNode('q').id; renderEdit(); $('nTitle').focus(); };
$('addEnd').onclick = () => { selectedId = makeNode('end').id; renderEdit(); $('nTitle').focus(); };

// ---- 試行モード ----
function startTrial(): void { trial = { current: startId, path: [], dead: null }; }

function renderTrial(): void {
  if (!trial) return;
  const t = trial;
  const n = byId(t.current);
  const main = $('trialMain');
  if (!n) {
    main.innerHTML = '<p class="notice warn">開始ステップがありません。編集画面で質問を追加してください。</p>';
  } else if (t.dead != null) {
    main.innerHTML = `<div class="notice ng"><strong>行き止まりです。</strong><br>「${esc(nodeLabel(n))}」の選択肢「${esc(t.dead || '（無題）')}」に移動先が設定されていません。</div>
      <div class="row"><button id="tBack">1つ戻る</button><button id="tFix" class="primary">この質問を編集</button></div>`;
  } else if (n.kind === 'end') {
    main.innerHTML = `<div class="badge ok" style="margin-bottom:8px">到達した案内</div>
      <div class="trial-node"><strong>${esc(nodeLabel(n))}</strong><div class="body">${esc(n.body)}</div></div>
      <div class="row"><button id="tBack">1つ戻る</button><button id="tRestart" class="primary">最初から試す</button></div>`;
  } else {
    main.innerHTML = `<div class="muted small">ステップ ${t.path.length + 1}</div>
      <div class="trial-node"><strong>${esc(nodeLabel(n))}</strong>${n.body ? `<div class="body">${esc(n.body)}</div>` : '<div style="height:12px"></div>'}</div>
      <div class="trial-opts">${n.options.map(o => `<button data-oid="${o.id}">${esc(o.label || '（無題の選択肢）')}${o.target == null ? ' <span class="badge warn">移動先未設定</span>' : ''}</button>`).join('')}</div>
      ${n.options.length ? '' : '<p class="notice ng">この質問には選択肢がありません（行き止まり）。</p>'}
      ${t.path.length ? '<div class="row" style="margin-top:12px"><button id="tBack">1つ戻る</button></div>' : ''}`;
  }

  // 選んだ経路
  const items = t.path.map(p => `<li><div>${esc(nodeLabel(byId(p.nodeId)))}</div><div class="choice">→ ${esc(p.optionLabel || '（無題）')}</div></li>`);
  if (n) {
    const cls = t.dead != null ? 'dead' : n.kind === 'end' ? 'end' : '';
    items.push(`<li class="${cls}"><div><strong>${esc(nodeLabel(n))}</strong></div>${t.dead != null ? `<div class="choice" style="color:var(--ng)">→ ${esc(t.dead || '（無題）')}（行き止まり）</div>` : ''}</li>`);
  }
  $('trialPath').innerHTML = items.join('');

  main.querySelectorAll<HTMLButtonElement>('[data-oid]').forEach(b => b.onclick = () => {
    const o = n!.options.find(o => o.id === Number(b.dataset.oid))!;
    if (o.target == null || !byId(o.target)) {
      t.dead = o.label;
    } else {
      t.path.push({ nodeId: n!.id, optionLabel: o.label });
      t.current = o.target;
    }
    renderTrial();
  });
  document.getElementById('tBack')?.addEventListener('click', () => {
    if (t.dead != null) t.dead = null;
    else {
      const p = t.path.pop();
      if (p) t.current = p.nodeId;
    }
    renderTrial();
  });
  document.getElementById('tRestart')?.addEventListener('click', () => { startTrial(); renderTrial(); });
  document.getElementById('tFix')?.addEventListener('click', () => {
    selectedId = n!.id;
    show('Edit');
    renderEdit();
  });
}
$('restart').onclick = () => { startTrial(); renderTrial(); };

// ---- チェック ----
function updateBadge(): void {
  const c = analyze(nodes, startId).filter(i => i.level === 'ng').length;
  const badge = $('issueBadge');
  badge.textContent = c ? String(c) : '✓';
  badge.className = 'badge ' + (c ? 'ng' : 'ok');
}

function renderCheck(): void {
  const issues = analyze(nodes, startId);
  $('issues').innerHTML = issues.length ? issues.map(i => `<div class="issue row between">
      <div><span class="badge ${i.level}">${i.level === 'ng' ? '行き止まり' : '注意'}</span> ${i.node ? `<strong>${esc(nodeLabel(i.node))}</strong>：` : ''}${esc(i.text)}</div>
      ${i.node ? `<button class="small" data-goto="${i.node.id}">編集</button>` : ''}</div>`).join('')
    : '<p class="notice ok">問題は見つかりませんでした。すべての選択肢から次へ進めます。</p>';

  const LIMIT = 200;
  const allRoutes = enumerateRoutes(nodes, startId, LIMIT);
  const problemsOnly = $<HTMLInputElement>('problemRoutes').checked;
  const routes = problemsOnly ? allRoutes.filter(route => !route.end) : allRoutes;
  $('routes').innerHTML = routes.length ? routes.map(r => `<div class="route">
    ${r.steps.map(s => `${esc(nodeLabel(s.node))}${s.label != null ? ` <span class="muted">［${esc(s.label || '無題')}］</span>` : ''}`).join(' → ')}
    → ${r.end ? `<span class="badge ok">終了：${esc(nodeLabel(r.end))}</span>`
      : r.loop ? `<span class="badge warn">「${esc(nodeLabel(r.loop))}」に戻る</span>`
      : `<span class="badge ng">行き止まり（${r.dead}）</span>`}
  </div>`).join('') + (allRoutes.length >= LIMIT ? `<p class="muted small">${LIMIT}件で打ち切りました。</p>` : '')
    : '<p class="muted">' + (problemsOnly ? '表示対象の問題経路はありません。' : '経路がありません。') + '</p>';
}
$('problemRoutes').addEventListener('change', renderCheck);
$('issues').addEventListener('click', e => {
  const id = (e.target as HTMLElement).dataset.goto;
  if (id) { selectedId = Number(id); show('Edit'); renderEdit(); }
});

renderEdit();
