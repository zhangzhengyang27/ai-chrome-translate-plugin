// 设置页面逻辑
document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  setupEventListeners();
});

// 加载保存的设置
async function loadSettings() {
  const result = await chrome.storage.local.get(['settings']);
  const settings = result.settings || {};

  // 填充 API Key
  if (settings.apiKey) {
    document.getElementById('apiKey').value = settings.apiKey;
  }

  // 填充默认语言
  if (settings.targetLang) {
    document.getElementById('defaultLang').value = settings.targetLang;
  }
  document.getElementById('customTargetLang').value = settings.customTargetLang || '';

  // 填充面板宽度
  if (settings.panelWidth) {
    document.getElementById('panelWidth').value = settings.panelWidth;
  }

  if (settings.defaultDisplayMode) {
    document.getElementById('defaultDisplayMode').value = settings.defaultDisplayMode;
  }

  if (settings.markdownMode) {
    document.getElementById('markdownMode').value = settings.markdownMode;
  }

  if (settings.bilingualStyle) {
    document.getElementById('bilingualStyle').value = settings.bilingualStyle;
  }

  if (settings.longTextConfirmThreshold !== undefined) {
    document.getElementById('longTextConfirmThreshold').value = String(settings.longTextConfirmThreshold);
  }

  document.getElementById('disabledSites').value = (settings.disabledSites || []).join('\n');
  document.getElementById('selectionTranslateEnabled').checked = settings.selectionTranslateEnabled !== false;
  document.getElementById('debugLoggingEnabled').checked = settings.debugLoggingEnabled === true;
}

// 设置事件监听
function setupEventListeners() {
  // API Key 显示/隐藏切换
  document.getElementById('toggleVisibility').addEventListener('click', () => {
    const input = document.getElementById('apiKey');
    const button = document.getElementById('toggleVisibility');

    if (input.type === 'password') {
      input.type = 'text';
      button.textContent = '🙈';
    } else {
      input.type = 'password';
      button.textContent = '👁️';
    }
  });

  // 保存 API Key
  document.getElementById('saveApiKey').addEventListener('click', saveApiKey);

  // 删除 API Key
  document.getElementById('deleteApiKey').addEventListener('click', deleteApiKey);

  // 保存设置
  document.getElementById('saveSettings').addEventListener('click', saveSettings);

  // 快捷键设置链接
  const shortcutLink = document.getElementById('shortcutLink');
  if (shortcutLink) {
    shortcutLink.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs?.create({ url: 'chrome://extensions/shortcuts' });
    });
  }
}

// 保存 API Key
async function saveApiKey() {
  const apiKeyInput = document.getElementById('apiKey');
  const apiKey = apiKeyInput.value.trim();
  const statusEl = document.getElementById('apiStatus');
  const btn = document.getElementById('saveApiKey');

  // 验证 API Key 格式
  if (!apiKey) {
    showStatus(statusEl, '请输入 API Key', 'error');
    return;
  }

  if (!apiKey.startsWith('sk-')) {
    showStatus(statusEl, 'API Key 格式不正确，应以 sk- 开头', 'error');
    return;
  }

  // 禁用按钮，显示加载状态
  btn.disabled = true;
  btn.innerHTML = '<span>⏳</span><span>保存中...</span>';

  try {
    // 获取现有设置
    const result = await chrome.storage.local.get(['settings']);
    const settings = result.settings || {};

    // 更新 API Key
    settings.apiKey = apiKey;

    // 保存设置
    await chrome.storage.local.set({ settings });

    // 显示成功状态
    showStatus(statusEl, '✓ API Key 保存成功', 'success');
    btn.innerHTML = '<span>✓</span><span>已保存</span>';
    btn.classList.add('success');

    // 3秒后恢复按钮
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = '<span>💾</span><span>保存 API Key</span>';
      btn.classList.remove('success');
    }, 3000);

  } catch (error) {
    showStatus(statusEl, '✗ 保存失败，请重试', 'error');
    btn.disabled = false;
    btn.innerHTML = '<span>💾</span><span>保存 API Key</span>';
  }
}

// 删除 API Key
async function deleteApiKey() {
  const statusEl = document.getElementById('apiStatus');
  const btn = document.getElementById('deleteApiKey');

  btn.disabled = true;
  btn.innerHTML = '<span>⏳</span><span>删除中...</span>';

  try {
    const result = await chrome.storage.local.get(['settings']);
    const settings = result.settings || {};
    delete settings.apiKey;
    await chrome.storage.local.set({ settings });

    document.getElementById('apiKey').value = '';
    showStatus(statusEl, '✓ API Key 已删除', 'success');
  } catch (error) {
    showStatus(statusEl, '✗ 删除失败，请重试', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span>🗑️</span><span>删除 API Key</span>';
  }
}

// 保存翻译设置
async function saveSettings() {
  const targetLang = document.getElementById('defaultLang').value;
  const customTargetLang = document.getElementById('customTargetLang').value.trim();
  const panelWidth = document.getElementById('panelWidth').value;
  const defaultDisplayMode = document.getElementById('defaultDisplayMode').value;
  const markdownMode = document.getElementById('markdownMode').value;
  const bilingualStyle = document.getElementById('bilingualStyle').value;
  const longTextConfirmThreshold = Number(document.getElementById('longTextConfirmThreshold').value);
  const disabledSites = document.getElementById('disabledSites').value
    .split('\n')
    .map(item => item.trim())
    .filter(Boolean);
  const selectionTranslateEnabled = document.getElementById('selectionTranslateEnabled').checked;
  const debugLoggingEnabled = document.getElementById('debugLoggingEnabled').checked;
  const statusEl = document.getElementById('settingsStatus');
  const btn = document.getElementById('saveSettings');

  // 禁用按钮
  btn.disabled = true;
  btn.innerHTML = '<span>⏳</span><span>保存中...</span>';

  try {
    // 获取现有设置
    const result = await chrome.storage.local.get(['settings']);
    const settings = result.settings || {};

    // 更新设置
    settings.targetLang = targetLang;
    settings.customTargetLang = customTargetLang;
    settings.panelWidth = panelWidth;
    settings.defaultDisplayMode = defaultDisplayMode;
    settings.markdownMode = markdownMode;
    settings.bilingualStyle = bilingualStyle;
    settings.longTextConfirmThreshold = longTextConfirmThreshold;
    settings.disabledSites = disabledSites;
    settings.selectionTranslateEnabled = selectionTranslateEnabled;
    settings.debugLoggingEnabled = debugLoggingEnabled;

    // 保存设置
    await chrome.storage.local.set({ settings });

    // 显示成功状态
    showStatus(statusEl, '✓ 设置保存成功', 'success');
    btn.innerHTML = '<span>✓</span><span>已保存</span>';
    btn.classList.add('success');

    // 3秒后恢复按钮
    setTimeout(() => {
      btn.disabled = false;
      btn.innerHTML = '<span>💾</span><span>保存设置</span>';
      btn.classList.remove('success');
    }, 3000);

  } catch (error) {
    showStatus(statusEl, '✗ 保存失败，请重试', 'error');
    btn.disabled = false;
    btn.innerHTML = '<span>💾</span><span>保存设置</span>';
  }
}

// 显示状态消息
function showStatus(element, message, type) {
  element.textContent = message;
  element.className = `status-msg show ${type}`;

  // 5秒后自动隐藏
  setTimeout(() => {
    element.classList.remove('show');
  }, 5000);
}
