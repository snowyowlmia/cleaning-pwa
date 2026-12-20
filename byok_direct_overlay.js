// BYOK direct mode: the user-provided key exists only in this JavaScript realm.
(() => {
  const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';
  let pageKey = '';
  const statusButton = document.querySelector('#visionStatusBtn');
  const oldDialog = document.querySelector('#visionDialog');
  if (oldDialog) oldDialog.remove();
  statusButton.textContent = 'Gemini：本页未启用';
  const dialog = document.createElement('dialog');
  dialog.id = 'byokDialog';
  dialog.innerHTML = '<form method="dialog"><button class="dialog-close" value="cancel" aria-label="关闭">×</button><p class="eyebrow">你的 Gemini Key</p><h2>仅在这次打开的页面中使用</h2><p class="dialog-help">不会写入浏览器存储、Cookie、网址、文件或日志。页面脚本、浏览器扩展或恶意脚本仍可能读取页面内存；请只在你信任的 HTTPS 页面使用。</p><label>Gemini API Key<input id="byokKeyInput" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="粘贴你自己的 Key"></label><button class="start-button" id="byokEnableBtn" type="button">仅本页面启用</button><button class="text-button" id="byokClearBtn" type="button">取消并清除本页 Key</button><p class="dialog-help" id="byokStatus" aria-live="polite">尚未输入 Key。</p></form>';
  document.body.append(dialog);
  const keyInput = dialog.querySelector('#byokKeyInput');
  const keyStatus = dialog.querySelector('#byokStatus');
  const clearKey = message => { pageKey = ''; keyInput.value = ''; statusButton.textContent = 'Gemini：本页未启用'; keyStatus.textContent = message || '本页 Key 已清除。'; };
  statusButton.onclick = () => { dialog.showModal(); keyInput.focus(); };
  dialog.querySelector('#byokEnableBtn').onclick = () => {
    const candidate = keyInput.value.trim();
    if (candidate.length < 10 || candidate.length > 512) { keyStatus.textContent = '请检查 Key 后再试。'; return; }
    pageKey = candidate;
    keyInput.value = '';
    statusButton.textContent = 'Gemini：仅本页已启用';
    keyStatus.textContent = 'Key 只在当前页面内存中；刷新、关闭或点击清除后会消失。';
    dialog.close();
  };
  dialog.querySelector('#byokClearBtn').onclick = () => clearKey();
  addEventListener('pagehide', () => clearKey('页面已离开，本页 Key 已清除。'));
  const responseItems = data => {
    const text = data?.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    const parsed = JSON.parse(text.replace(/^```json\s*|\s*```$/g, ''));
    if (!Array.isArray(parsed.items)) throw Error('Gemini 未返回可用物品列表');
    return parsed.items.slice(0, 12).filter(item => item && String(item.name || '').trim()).map(item => ({
      name: String(item.name).trim().slice(0, 80), category: cats.includes(item.category) ? item.category : '未分类'
    }));
  };
  document.querySelector('#analyzeBtn').onclick = async () => {
    if (!working.before) { $('#analysisStatus').textContent = '请先选择一张前照；没有发送照片。'; return; }
    if (!pageKey) { $('#analysisStatus').textContent = '请先点右上角 Gemini，在本页面输入你自己的 Key；没有发送照片。'; return; }
    const button = $('#analyzeBtn');
    button.disabled = true;
    $('#analysisStatus').textContent = '正在发送这张前照给 Google Gemini…';
    try {
      const payload = { contents: [{ role: 'user', parts: [
        { text: '识别这张家庭收拾照片中实际可见、适合收纳的物品或小物品组。只输出 JSON：{"items":[{"name":"具体可见物品或小组","category":"衣物配件|化妆护肤|文具纸品|电子配件|厨房用品|玩具杂物|未分类"}]}。最多 12 项；不要建议丢弃、捐赠或购买。' },
        { inline_data: { mime_type: working.before.split(';', 1)[0].replace('data:', ''), data: working.before.split(',', 2)[1] } }
      ] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } };
      const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': pageKey }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { const error = Error(data?.error?.message || 'Gemini 图片识别不可用'); error.code = response.status; throw error; }
      working.items = responseItems(data).map(item => ({ id: uid(), ...item, destination: destFor(item) }));
      working.source = 'gemini-byok';
      renderPlan(); persist();
      $('#analysisStatus').textContent = 'Gemini 已返回候选物品；请逐项编辑确认。';
    } catch (error) {
      working.source = 'manual'; renderPlan();
      const message = error instanceof TypeError ? '浏览器或网络阻止了直连请求（可能是 CORS）；没有识别结果。' : String(error.message || '识别失败').replace(/[。.]$/, '');
      $('#analysisStatus').textContent = '未识别：' + message + '。没有虚构结果；请手动添加。';
      toast('Gemini 未识别；已保留手动流程。');
    } finally { button.disabled = false; }
  };
})();
