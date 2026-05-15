/**
 * 后台脚本 (Service Worker)
 * 负责消息中转和状态管理
 */

const translationStates = new Map();

// 监听安装事件
chrome.runtime.onInstalled.addListener((details) => {
  createContextMenus();

  if (details.reason === 'install') {
    // 插件首次安装
    console.log('AI Translate 插件已安装');
  } else if (details.reason === 'update') {
    // 插件更新
    console.log('AI Translate 插件已更新');
  }
});

// 浏览器启动时确保右键菜单存在
chrome.runtime.onStartup?.addListener(() => {
  createContextMenus();
});

function createContextMenus() {
  if (!chrome.contextMenus) return;

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'translate-selection',
      title: '翻译选中文本',
      contexts: ['selection']
    });

    chrome.contextMenus.create({
      id: 'translate-page',
      title: '翻译当前页面正文',
      contexts: ['page']
    });

    chrome.contextMenus.create({
      id: 'download-markdown',
      title: '下载 Markdown',
      contexts: ['page']
    });
  });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const actionMap = {
    'translate-selection': 'translateSelection',
    'translate-page': 'translateCurrentPage',
    'download-markdown': 'downloadMarkdown'
  };

  const action = actionMap[info.menuItemId];
  if (!action) return;

  await sendActionToTab(tab, action, { text: info.selectionText || '' }, '右键菜单');
});

createContextMenus();

chrome.commands?.onCommand.addListener(async (command) => {
  const actionMap = {
    'translate-selection': 'translateSelection',
    'translate-page': 'translateCurrentPage',
    'close-translate-ui': 'closeTranslateUI'
  };
  const action = actionMap[command];
  if (!action) return;

  const tab = await getActiveTab();
  await sendActionToTab(tab, action, {}, '快捷键');
});

// 监听来自 popup 或 content script 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.action) {
    case 'getSettings':
      handleGetSettings(sendResponse);
      return true;

    case 'saveSettings':
      handleSaveSettings(message.settings, sendResponse);
      return true;

    case 'checkApiKey':
      handleCheckApiKey(sendResponse);
      return true;

    case 'updateTranslationState':
      handleUpdateTranslationState(message, sender, sendResponse);
      return true;

    case 'getTranslationState':
      handleGetTranslationState(sendResponse);
      return true;

    default:
      // 转发消息到内容脚本
      forwardToContentScript(message, sendResponse);
      return true;
  }
});

// 获取设置
async function handleGetSettings(sendResponse) {
  try {
    const result = await chrome.storage.local.get(['settings']);
    sendResponse({
      success: true,
      settings: result.settings || {}
    });
  } catch (error) {
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

async function handleUpdateTranslationState(message, sender, sendResponse) {
  const tabId = sender.tab?.id;
  if (!tabId) {
    sendResponse({ success: false, error: '无法识别标签页' });
    return;
  }

  translationStates.set(tabId, {
    ...(translationStates.get(tabId) || {}),
    ...(message.state || {}),
    tabId
  });

  // 动态更新右键菜单：下载 Markdown 根据翻译状态启用/禁用
  updateDownloadContextMenu(tabId);

  sendResponse({ success: true });
}

function updateDownloadContextMenu(tabId) {
  if (!chrome.contextMenus) return;

  const state = translationStates.get(tabId);
  const hasMarkdown = state?.hasMarkdown === true;

  chrome.contextMenus.update('download-markdown', {
    title: hasMarkdown ? '下载 Markdown' : '下载 Markdown（请先完成页面翻译）',
    enabled: hasMarkdown
  }).catch(() => {});
}

async function handleGetTranslationState(sendResponse) {
  const tab = await getActiveTab();
  if (!tab?.id) {
    sendResponse({ success: false, error: '无法找到活动标签页' });
    return;
  }

  sendResponse({
    success: true,
    state: translationStates.get(tab.id) || { status: 'idle', hasMarkdown: false }
  });
}

// 保存设置
async function handleSaveSettings(settings, sendResponse) {
  try {
    await chrome.storage.local.set({ settings });
    sendResponse({
      success: true
    });
  } catch (error) {
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

// 检查 API Key
async function handleCheckApiKey(sendResponse) {
  try {
    const result = await chrome.storage.local.get(['settings']);
    const apiKey = result.settings?.apiKey;

    if (apiKey && apiKey.startsWith('sk-')) {
      sendResponse({
        success: true,
        hasApiKey: true
      });
    } else {
      sendResponse({
        success: true,
        hasApiKey: false
      });
    }
  } catch (error) {
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

// 转发消息到内容脚本
async function forwardToContentScript(message, sendResponse) {
  try {
    // 获取当前活动标签页
    const tab = await getActiveTab();

    if (tab && tab.id) {
      if (isRestrictedUrl(tab.url)) {
        sendResponse({
          success: false,
          error: getRestrictedPageMessage(tab.url)
        });
        return;
      }

      const response = await chrome.tabs.sendMessage(tab.id, message);
      sendResponse(response);
    } else {
      sendResponse({
        success: false,
        error: '无法找到活动标签页'
      });
    }
  } catch (error) {
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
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

async function sendActionToTab(tab, action, payload = {}, source = '操作') {
  if (!tab?.id) {
    console.warn(`${source}动作执行失败: 无法找到活动标签页`);
    return;
  }

  if (isRestrictedUrl(tab.url)) {
    const message = getRestrictedPageMessage(tab.url);
    console.warn(`${source}动作执行失败: ${message}`);
    showRestrictedPageNotification(message);
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(tab.id, { action, ...payload });
    if (response && response.success === false) {
      showRestrictedPageNotification(response.error || '操作未完成');
    }
  } catch (error) {
    console.warn(`${source}动作执行失败:`, error.message);
    showRestrictedPageNotification('当前页面暂不支持翻译，请确认页面已加载完成且允许扩展访问');
  }
}

function showRestrictedPageNotification(message) {
  if (!chrome.notifications) return;

  try {
    const result = chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'AI Translate',
      message
    });
    if (result && typeof result.catch === 'function') {
      result.catch(() => {});
    }
  } catch (error) {
    console.warn('受限页面通知展示失败:', error.message);
  }
}

// 监听标签页更新，以清理可能的面板
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    // 页面加载完成，可以执行一些清理操作
  }
});

chrome.tabs.onRemoved?.addListener((tabId) => {
  translationStates.delete(tabId);
});

// 标签页切换时更新右键菜单状态
chrome.tabs.onActivated.addListener((activeInfo) => {
  updateDownloadContextMenu(activeInfo.tabId);
});

console.log('AI Translate 后台脚本已加载');
