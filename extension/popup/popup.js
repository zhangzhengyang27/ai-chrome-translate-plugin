// 弹窗页面逻辑
let extractedContent = null;
let messageListenerAdded = false;

// 状态常量
const State = {
  READY: 'ready',
  EXTRACTING: 'extracting',
  TRANSLATING: 'translating',
  COMPLETED: 'completed',
  ERROR: 'error'
};

document.addEventListener('DOMContentLoaded', async () => {
  await init();
});

async function init() {
  setupEventListeners();
  setupMessageListener();
  await checkApiKey();
}

// 设置事件监听
function setupEventListeners() {
  // 设置按钮
  document.getElementById('settingsBtn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // 翻译按钮
  document.getElementById('translateBtn').addEventListener('click', startTranslate);
  document.getElementById('targetLang').addEventListener('change', updateCustomLangVisibility);
}

// 消息监听（只注册一次）
function setupMessageListener() {
  if (messageListenerAdded) return;
  messageListenerAdded = true;

  chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'translateStatus') {
      handleTranslateStatus(message);
    }
  });
}

// 检查 API Key
async function checkApiKey() {
  const result = await chrome.storage.local.get(['settings']);
  const settings = result.settings || {};

  if (!settings.apiKey) {
    showNoApiKey();
    return;
  }

  // 加载保存的目标语言
  if (settings.targetLang) {
    document.getElementById('targetLang').value = settings.targetLang;
  }
  if (settings.customTargetLang) {
    document.getElementById('targetLang').value = 'custom';
    document.getElementById('customTargetLang').value = settings.customTargetLang;
  }
  updateCustomLangVisibility();

  if (settings.defaultDisplayMode) {
    document.getElementById('displayMode').value = settings.defaultDisplayMode;
  }

  // 提取当前页面内容
  await extractPageContent();
  await loadTranslationState();
}

// 显示无 API Key 状态
function showNoApiKey() {
  document.getElementById('mainContent').style.display = 'none';
  document.getElementById('noApiKey').style.display = 'block';
  document.getElementById('noContent').style.display = 'none';
}

async function loadTranslationState() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'getTranslationState' });
    if (!response?.success || !response.state) return;

    const state = response.state;
    if (state.status === 'translating' || state.status === 'bilingual') {
      const progress = typeof state.progress === 'number' ? `，进度 ${state.progress}%` : '';
      setState(State.TRANSLATING, `正在翻译${progress}`);
    } else if (state.status === 'completed') {
      setState(State.COMPLETED, `翻译完成，可在右侧查看译文${state.title ? `：${state.title}` : ''}`);
    } else if (state.status === 'error') {
      setState(State.ERROR, state.error || '翻译失败');
    }
  } catch (error) {
    console.warn('读取翻译状态失败:', error.message);
  }
}

// 显示无内容状态
function showNoContent() {
  document.getElementById('mainContent').style.display = 'none';
  document.getElementById('noApiKey').style.display = 'none';
  document.getElementById('noContent').style.display = 'block';
}

// 提取页面内容
async function extractPageContent() {
  setState(State.EXTRACTING, '正在提取文章内容...');

  try {
    // 获取当前活动标签页
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || !tab.id) {
      showNoContent();
      return;
    }

    if (isRestrictedUrl(tab.url)) {
      showNoContent();
      setState(State.ERROR, getRestrictedPageMessage(tab.url));
      return;
    }

    // 向内容脚本发送消息获取页面内容
    const response = await chrome.tabs.sendMessage(tab.id, { action: 'extractContent' });

    if (response && response.success) {
      extractedContent = response.data;
      updatePreview(extractedContent);
      setState(State.READY, '就绪');
    } else {
      showNoContent();
      setState(State.ERROR, '无法提取页面内容');
    }
  } catch (error) {
    console.error('提取页面内容失败:', error);
    showNoContent();
    setState(State.ERROR, '无法提取页面内容');
  }
}

// 更新预览
function updatePreview(content) {
  document.getElementById('articleTitle').textContent = content.title || '无标题';
  document.getElementById('articleExcerpt').textContent = content.excerpt || '无内容摘要';

  const wordCount = content.textLength || 0;
  const imageCount = content.images ? content.images.length : 0;
  document.getElementById('articleMeta').innerHTML = `
    <span>约 ${Math.round(wordCount / 100) * 100 || 0} 字</span>
    ${imageCount > 0 ? `<span>${imageCount} 张图片</span>` : ''}
  `;
}

// 开始翻译
async function startTranslate() {
  if (!extractedContent) {
    setState(State.ERROR, '请先提取页面内容');
    return;
  }

  // 获取设置
  const result = await chrome.storage.local.get(['settings']);
  const settings = result.settings || {};

  if (!settings.apiKey) {
    setState(State.ERROR, '请先配置 API Key');
    return;
  }

  const targetLang = getSelectedTargetLang();
  const displayMode = document.getElementById('displayMode').value;

  const threshold = Number(settings.longTextConfirmThreshold ?? 5000);
  if (threshold > 0 && extractedContent.textLength > threshold) {
    const estimatedParagraphs = Math.ceil(extractedContent.textLength / 200);
    const displayMode = document.getElementById('displayMode').value;
    const bilingualNote = displayMode === 'bilingual' ? `\n双语模式预计需要 ${estimatedParagraphs} 次分段翻译请求。` : '';
    const ok = window.confirm(`当前页面约 ${extractedContent.textLength} 字，翻译会消耗更多 API 请求。${bilingualNote}\n是否继续？`);
    if (!ok) {
      setState(State.READY, '已取消翻译');
      return;
    }
  }

  setState(State.TRANSLATING, '正在翻译，请稍候...');

  try {
    // 获取当前活动标签页
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) {
      setState(State.ERROR, '无法找到活动标签页');
      return;
    }

    if (isRestrictedUrl(tab.url)) {
      setState(State.ERROR, getRestrictedPageMessage(tab.url));
      return;
    }

    // 向内容脚本发送翻译请求
    chrome.tabs.sendMessage(tab.id, {
      action: 'startTranslate',
      content: extractedContent,
      targetLang: targetLang,
      apiKey: settings.apiKey,
      displayMode: displayMode
    });

  } catch (error) {
    console.error('翻译失败:', error);
    setState(State.ERROR, '翻译失败，请重试');
  }
}

function getSelectedTargetLang() {
  const value = document.getElementById('targetLang').value;
  if (value === 'custom') {
    return document.getElementById('customTargetLang').value.trim() || '中文';
  }
  return value;
}

function updateCustomLangVisibility() {
  const select = document.getElementById('targetLang');
  const input = document.getElementById('customTargetLang');
  input.style.display = select.value === 'custom' ? 'block' : 'none';
}

function isRestrictedUrl(url = '') {
  if (!url) return true;
  return /^(chrome|chrome-extension|edge|about|devtools):/i.test(url)
    || /^https:\/\/chromewebstore\.google\.com\//i.test(url)
    || /^https:\/\/chrome\.google\.com\/webstore\//i.test(url);
}

function getRestrictedPageMessage(url = '') {
  if (!url) return '当前页面不支持内容脚本翻译';
  if (/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i.test(url)) {
    return 'Chrome Web Store 页面不支持内容脚本翻译';
  }
  const scheme = url.split(':')[0] || '当前';
  return `${scheme}:// 页面不支持内容脚本翻译`;
}

// 处理翻译状态
function handleTranslateStatus(message) {
  switch (message.status) {
    case 'completed':
      setState(State.COMPLETED, '翻译完成，可在右侧查看译文');
      break;
    case 'error':
      setState(State.ERROR, message.error || '翻译失败');
      break;
    case 'streaming':
      setState(State.TRANSLATING, '正在翻译，已接收 ' + message.progress + '%');
      break;
  }
}

// 设置状态
function setState(state, statusMessage) {
  const btn = document.getElementById('translateBtn');
  const btnIcon = btn.querySelector('.btn-icon');
  const btnText = btn.querySelector('.btn-text');
  const status = document.getElementById('status');
  const statusDot = status.querySelector('.status-dot');
  const statusTextEl = status.querySelector('.status-text');

  // 重置状态类
  status.className = 'status';
  btn.className = 'action-btn primary';

  switch (state) {
    case State.READY:
      btnIcon.textContent = '🚀';
      btnText.textContent = '开始翻译';
      btn.disabled = false;
      statusTextEl.textContent = statusMessage || '就绪';
      break;

    case State.EXTRACTING:
      btnIcon.textContent = '⏳';
      btnText.textContent = '提取中...';
      btn.disabled = true;
      statusDot.style.background = '#f59e0b';
      statusTextEl.textContent = '正在提取文章内容...';
      status.classList.add('loading');
      break;

    case State.TRANSLATING:
      btnIcon.textContent = '⏳';
      btnText.textContent = '翻译中...';
      btn.disabled = true;
      statusDot.style.background = '#f59e0b';
      statusTextEl.textContent = statusMessage || '正在翻译，请稍候...';
      status.classList.add('loading');
      break;

    case State.COMPLETED:
      btnIcon.textContent = '✅';
      btnText.textContent = '翻译完成';
      btn.classList.add('success');
      btn.disabled = false;
      statusDot.style.background = '#16a34a';
      statusTextEl.textContent = statusMessage || '翻译完成';
      status.classList.add('success');
      break;

    case State.ERROR:
      btnIcon.textContent = '🔄';
      btnText.textContent = '重试';
      btn.classList.add('error');
      btn.disabled = false;
      statusDot.style.background = '#dc2626';
      statusTextEl.textContent = statusMessage || '翻译失败';
      status.classList.add('error');
      break;
  }
}
