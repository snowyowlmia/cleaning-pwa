// BYOK direct mode: the user-provided key exists only in this JavaScript realm.
(() => {
  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
  const KEY_STORAGE = 'slowTidyGeminiByokKey';
  const readStoredKey = () => { try { const value = localStorage.getItem(KEY_STORAGE); return typeof value === 'string' && value.length >= 10 && value.length <= 512 ? value : ''; } catch { return ''; } };
  let pageKey = readStoredKey();
  const statusButton = document.querySelector('#visionStatusBtn');
  const oldDialog = document.querySelector('#visionDialog');
  if (oldDialog) oldDialog.remove();
  statusButton.textContent = pageKey ? 'Gemini：本机已启用' : 'Gemini：未启用';
  const dialog = document.createElement('dialog');
  dialog.id = 'byokDialog';
  dialog.innerHTML = '<form method="dialog"><button class="dialog-close" value="cancel" aria-label="关闭">×</button><p class="eyebrow">你的 Gemini Key</p><h2>保存在这台设备的当前站点中</h2><p class="dialog-help">只存于当前浏览器/PWA 的同源本机站点存储，不会写入仓库、服务端、网址、日志或缓存。设备使用者或同站脚本可能读取它；清理站点数据会删除它。Safari 标签页与“添加到主屏幕”的 App 可能各需设置一次。</p><label>Gemini API Key<input id="byokKeyInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="粘贴你自己的 Key"></label><button class="start-button" id="byokEnableBtn" type="button">保存并启用</button><button class="text-button" id="byokClearBtn" type="button">彻底删除本机 Key</button><p class="dialog-help" id="byokStatus" aria-live="polite">'+(pageKey?'已有本机 Key；输入新 Key 会替换它。':'尚未保存 Key。')+'</p></form>';
  document.body.append(dialog);
  const keyInput = dialog.querySelector('#byokKeyInput');
  const keyStatus = dialog.querySelector('#byokStatus');
  const clearKey = () => { let deleted = false; try { localStorage.removeItem(KEY_STORAGE); deleted = localStorage.getItem(KEY_STORAGE) === null; } catch {} if (!deleted) { keyInput.value = ''; keyStatus.textContent = '无法确认本机 Key 已删除；当前状态未改变。'; return; } pageKey = ''; keyInput.value = ''; statusButton.textContent = 'Gemini：未启用'; keyStatus.textContent = '本机 Key 已彻底删除。'; };
  statusButton.onclick = () => { dialog.showModal(); keyInput.focus(); };
  dialog.querySelector('#byokEnableBtn').onclick = () => {
    const candidate = keyInput.value.trim();
    if (candidate.length < 10 || candidate.length > 512) { keyStatus.textContent = '请检查 Key 后再试。'; return; }
    try { localStorage.setItem(KEY_STORAGE, candidate); if (readStoredKey() !== candidate) throw Error('storage'); pageKey = candidate; keyInput.value = ''; statusButton.textContent = 'Gemini：本机已启用'; keyStatus.textContent = '已保存到当前浏览器/PWA 的本机站点存储；下次打开会自动启用。'; dialog.close(); } catch { pageKey = readStoredKey(); keyInput.value = ''; statusButton.textContent = pageKey ? 'Gemini：本机已启用' : 'Gemini：未启用'; keyStatus.textContent = '未能保存 Key；没有改变现有本机 Key。'; }
  };
  dialog.querySelector('#byokClearBtn').onclick = clearKey;
  const safeText = (value, limit) => String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, limit);
  const responsePlan = data => {
    const text = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    if (!text || text.length > 24000) throw Error('invalid-plan');
    const parsed = JSON.parse(text.replace(/^```json\s*|\s*```$/g, ''));
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.groups)) throw Error('invalid-plan');
    const names = new Set(), groups = [], items = [];
    parsed.groups.slice(0, 6).forEach((raw, groupIndex) => {
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) || !['container', 'surface'].includes(raw.kind)) return;
      let name = safeText(raw.name, 40);
      if (raw.kind === 'surface') name = '桌面常用区';
      if (!name) return;
      let unique = name, number = 2;
      while (names.has(unique)) unique = name.slice(0, 36) + number++;
      names.add(unique);
      const group = { id: 'suggestion-' + groupIndex + '-' + uid(), kind: raw.kind, name: unique };
      const groupItems = raw.items.slice(0, 12).filter(item => item && typeof item === 'object').map(item => ({
        name: safeText(item.name, 80), category: cats.includes(item.category) ? item.category : '未分类'
      })).filter(item => item.name);
      if (!groupItems.length) return;
      groups.push(group);
      groupItems.forEach(item => items.push({ id: uid(), ...item, destination: group.kind === 'surface' ? SURFACE : group.name, suggestionGroup: group.id }));
    });
    if (!items.length) throw Error('invalid-plan');
    return { groups, items: items.slice(0, 12) };
  };
  document.querySelector('#analyzeBtn').onclick = async () => {
    if (!working.before) { $('#analysisStatus').textContent = '请先选择一张前照；没有发送照片。'; return; }
    if (!pageKey) { $('#analysisStatus').textContent = '请先点右上角 Gemini，在本页面输入你自己的 Key；没有发送照片。'; return; }
    const button = $('#analyzeBtn');
    button.disabled = true;
    $('#analysisStatus').textContent = '正在发送这张前照给 Google Gemini…';
    try {
      const payload = { contents: [{ role: 'user', parts: [
        { text: '识别这张家庭收拾照片中实际可见、适合收纳的物品或小物品组，并给出可修改的初步摆放建议。只输出 JSON：{"groups":[{"kind":"container或surface","name":"有意义的盒名，如化妆品盒1、电子产品盒1；surface 固定写桌面常用区","items":[{"name":"具体可见物品或小组","category":"衣物配件|化妆护肤|文具纸品|电子配件|厨房用品|玩具杂物|未分类"}]}]}。最多 6 组、12 项。container 表示建议准备一个收纳盒；同类物品多时可给化妆品盒1/2等不同名称。surface 仅表示“可能方便随手取用”的桌面建议；照片不能证明实际使用频率。不要建议丢弃、捐赠、购买，也不要声称已经整理完成。' },
        { inline_data: { mime_type: working.before.split(';', 1)[0].replace('data:', ''), data: working.before.split(',', 2)[1] } }
      ] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } };
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': pageKey }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error('request-failed');
      const plan = responsePlan(data);
      working.items = plan.items;
      working.suggestions = plan.groups;
      working.source = 'gemini-byok';
      renderPlan(); persist();
      $('#analysisStatus').textContent = 'Gemini 已生成可修改的分组和摆放建议；它不是已经整理好的事实。';
    } catch (error) {
      working.source = 'manual'; renderPlan();
      const message = error instanceof TypeError ? '浏览器或网络阻止了直连请求（可能是 CORS）' : 'Gemini 未返回可用的收纳建议';
      $('#analysisStatus').textContent = '未识别：' + message + '。没有虚构结果；请手动添加。';
      toast('Gemini 未识别；已保留手动流程。');
    } finally { button.disabled = false; }
  };
})();
