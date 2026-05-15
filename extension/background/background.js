/**
 * 后台脚本 (Service Worker)
 * 负责消息中转和状态管理
 */

// 监听安装事件
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // 插件首次安装
    console.log('AI Translate 插件已安装');
  } else if (details.reason === 'update') {
    // 插件更新
    console.log('AI Translate 插件已更新');
  }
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
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (tab && tab.id) {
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

// 监听标签页更新，以清理可能的面板
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.active) {
    // 页面加载完成，可以执行一些清理操作
  }
});

console.log('AI Translate 后台脚本已加载');
