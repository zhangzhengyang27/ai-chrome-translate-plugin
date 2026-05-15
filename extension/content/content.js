/**
 * 内容脚本
 * 负责页面内容提取、翻译面板创建和翻译执行
 */

// ============================================
// 内容脚本主体
// ============================================

// 存储翻译数据
let currentTranslateData = null;
let currentTranslatedContent = null;
let currentTargetLang = null;
let lastRenderTime = 0;
const RENDER_INTERVAL = 100; // 每 100ms 最多渲染一次
let contentScriptInitialized = false;
let selectionButton = null;
let selectionPopover = null;
let currentSelectionText = '';
let currentSelectionRect = null;
let currentSelectionTranslation = '';
let selectionTranslateAbortId = 0;
let selectionHideTimer = null;
let currentSourceContent = '';
let currentDisplayMode = 'panel';
let currentMarkdownMode = 'translated';
let currentBilingualBlocks = [];
let bilingualTranslateRunId = 0;
let pageTranslateController = null;
let selectionTranslateController = null;
let bilingualTranslateController = null;
let lastFileInfoText = '';
let selectionShowTimer = null;
const SELECTION_SHOW_DELAY = 400;
const BILINGUAL_BATCH_SIZE = 8;
const BILINGUAL_MAX_BLOCKS = 200;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initContentScript, { once: true });
} else {
  initContentScript();
}

// 初始化内容脚本
function initContentScript() {
  if (contentScriptInitialized) return;
  contentScriptInitialized = true;

  setupSelectionTranslate();

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.action) {
      case 'extractContent':
        handleExtractContent(sendResponse);
        break;
      case 'startTranslate':
        handleStartTranslate(message, sendResponse);
        break;
      case 'retryTranslate':
        handleRetryTranslate(sendResponse);
        break;
      case 'closePanel':
        handleClosePanel();
        sendResponse({ success: true });
        break;
      case 'closeTranslateUI':
        closeTranslateUI();
        sendResponse({ success: true });
        break;
      case 'translateSelection':
        handleTranslateSelectionMessage(message, sendResponse);
        break;
      case 'translateCurrentPage':
        handleTranslateCurrentPage(sendResponse);
        break;
      case 'downloadMarkdown':
        sendResponse({ success: handleDownload() });
        break;
      case 'renderBilingual':
        renderBilingualContent().then(result => sendResponse(result));
        return true;
      case 'restoreOriginal':
        restoreOriginalContent();
        sendResponse({ success: true });
        break;
      default:
        sendResponse({ success: false, error: 'Unknown action' });
    }
    return true;
  });
}

function setupSelectionTranslate() {
  document.addEventListener('mouseup', () => {
    window.setTimeout(updateSelectionButton, 20);
  });

  document.addEventListener('keyup', () => {
    window.setTimeout(updateSelectionButton, 20);
  });

  document.addEventListener('selectionchange', () => {
    if (selectionHideTimer) clearTimeout(selectionHideTimer);
    selectionHideTimer = window.setTimeout(updateSelectionButton, 120);
  });

  document.addEventListener('scroll', () => {
    hideSelectionButton();
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeTranslateUI();
    }
  });
}

async function updateSelectionButton() {
  const settings = await getSettings();
  if (settings.selectionTranslateEnabled === false) {
    hideSelectionButton();
    return;
  }
  if (isSiteDisabled(settings.disabledSites || [])) {
    hideSelectionButton();
    return;
  }

  const selectionInfo = getCurrentSelectionInfo();
  if (!selectionInfo) {
    hideSelectionButton();
    return;
  }

  currentSelectionText = selectionInfo.text;
  currentSelectionRect = selectionInfo.rect;
  showSelectionButton(selectionInfo.rect);
}

function isSiteDisabled(disabledSites) {
  const hostname = location.hostname;
  return disabledSites.some(site => hostname === site || hostname.endsWith(`.${site}`));
}

async function debugLog(...args) {
  const settings = await getSettings();
  if (settings.debugLoggingEnabled) {
    console.debug('[AI Translate]', ...args);
  }
}

function getCurrentSelectionInfo() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;

  const text = selection.toString().trim();
  if (text.length < 2 || text.length > 5000) return null;

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return null;

  return { text, rect };
}

function showSelectionButton(rect) {
  if (isTouchLikeDevice()) return;

  if (!selectionButton) {
    selectionButton = document.createElement('button');
    selectionButton.id = 'ai-translate-selection-button';
    selectionButton.type = 'button';
    selectionButton.textContent = '译';
    selectionButton.title = '翻译选中文本';
    selectionButton.addEventListener('mousedown', event => event.preventDefault());
    selectionButton.addEventListener('click', () => {
      if (currentSelectionText) {
        startSelectionTranslate(currentSelectionText, currentSelectionRect);
      }
    });
    document.body.appendChild(selectionButton);
  }

  const buttonSize = 34;
  const top = rect.top > buttonSize + 8
    ? window.scrollY + rect.top - buttonSize - 8
    : window.scrollY + rect.bottom + 8;
  const left = Math.min(
    window.scrollX + rect.right + 8,
    window.scrollX + document.documentElement.clientWidth - buttonSize - 12
  );

  const targetTop = `${top}px`;
  const targetLeft = `${Math.max(window.scrollX + 12, left)}px`;

  // Collision detection: check if button would overlap with fixed/absolute elements
  if (wouldCollide(top, Math.max(window.scrollX + 12, left), buttonSize)) {
    hideSelectionButton();
    return;
  }

  selectionButton.style.top = targetTop;
  selectionButton.style.left = targetLeft;

  // Delayed show to avoid flickering
  if (selectionShowTimer) clearTimeout(selectionShowTimer);
  selectionButton.style.display = 'none';
  selectionShowTimer = window.setTimeout(() => {
    selectionButton.style.display = 'flex';
  }, SELECTION_SHOW_DELAY);
}

function wouldCollide(top, left, size) {
  const testEl = document.createElement('div');
  testEl.style.cssText = `position:absolute;top:${top}px;left:${left}px;width:${size}px;height:${size}px;pointer-events:none;visibility:hidden;`;
  document.body.appendChild(testEl);
  const rect = testEl.getBoundingClientRect();
  document.body.removeChild(testEl);

  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const elementsAtPoint = document.elementsFromPoint(centerX, centerY);

  for (const el of elementsAtPoint) {
    if (el === selectionButton || el === document.documentElement || el === document.body) continue;
    const style = getComputedStyle(el);
    if ((style.position === 'fixed' || style.position === 'absolute') && style.zIndex !== 'auto' && parseInt(style.zIndex) > 100) {
      return true;
    }
  }
  return false;
}

function isTouchLikeDevice() {
  return window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}

function hideSelectionButton() {
  if (selectionShowTimer) {
    clearTimeout(selectionShowTimer);
    selectionShowTimer = null;
  }
  if (selectionButton) {
    selectionButton.style.display = 'none';
  }
}

async function handleTranslateSelectionMessage(message, sendResponse) {
  const text = (message.text || currentSelectionText || window.getSelection()?.toString() || '').trim();
  if (!text) {
    showSelectionError('请先选中要翻译的文本');
    sendResponse({ success: false, error: '请先选中要翻译的文本' });
    return;
  }

  await startSelectionTranslate(text, currentSelectionRect);
  sendResponse({ success: true });
}

async function handleTranslateCurrentPage(sendResponse) {
  try {
    const settings = await getSettings();
    if (!settings.apiKey) {
      showSelectionError('请先在设置页配置 API Key');
      sendResponse({ success: false, error: '请先配置 API Key' });
      return;
    }

    const extractor = new ContentExtractor();
    const result = extractor.extract(document);
    if (!result.success) {
      showSelectionError('当前页面无法提取正文内容');
      sendResponse({ success: false, error: result.error });
      return;
    }

    await handleStartTranslate({
      content: result.data,
      targetLang: settings.targetLang || '中文',
      apiKey: settings.apiKey,
      displayMode: settings.defaultDisplayMode || 'panel'
    }, sendResponse);
  } catch (error) {
    showSelectionError(error.message || '翻译当前页面失败');
    sendResponse({ success: false, error: error.message || '翻译当前页面失败' });
  }
}

async function startSelectionTranslate(text, rect) {
  const settings = await getSettings();
  if (!settings.apiKey) {
    showSelectionError('请先在设置页配置 API Key');
    return;
  }

  hideSelectionButton();
  currentSelectionText = text;
  currentSelectionTranslation = '';
  const translateId = ++selectionTranslateAbortId;
  abortSelectionTranslate();
  selectionTranslateController = new AbortController();
  const targetLang = settings.targetLang || '中文';
  const popover = createSelectionPopover(rect);
  setSelectionPopoverState('translating', '正在翻译...');
  updateSelectionSource(text, targetLang);
  updateSelectionResult('', true);

  const translator = new DeepSeekTranslator(settings.apiKey);
  await translator.translate(
    text,
    targetLang,
    (chunk, fullContent) => {
      if (translateId !== selectionTranslateAbortId) return;
      currentSelectionTranslation = fullContent;
      updateSelectionResult(fullContent, true);
    },
    (finalContent) => {
      if (translateId !== selectionTranslateAbortId) return;
      currentSelectionTranslation = finalContent;
      updateSelectionResult(finalContent, false);
      setSelectionPopoverState('completed', '翻译完成');
    },
    (errorMessage) => {
      if (translateId !== selectionTranslateAbortId) return;
      updateSelectionResult(errorMessage, false, true);
      setSelectionPopoverState('error', errorMessage);
    },
    { signal: selectionTranslateController.signal }
  );

  return popover;
}

function createSelectionPopover(rect) {
  if (!selectionPopover) {
    selectionPopover = document.createElement('div');
    selectionPopover.id = 'ai-translate-selection-popover';
    selectionPopover.innerHTML = `
      <div class="selection-popover-header">
        <div>
          <strong>AI 翻译</strong>
          <span id="ai-translate-selection-lang">→ 中文</span>
        </div>
        <button type="button" id="ai-translate-selection-close" title="关闭">✕</button>
      </div>
      <div class="selection-source" id="ai-translate-selection-source"></div>
      <div class="selection-status" id="ai-translate-selection-status">就绪</div>
      <div class="selection-result" id="ai-translate-selection-result"></div>
      <div class="selection-actions">
        <button type="button" id="ai-translate-selection-copy" disabled>复制译文</button>
        <button type="button" id="ai-translate-selection-retry">重试</button>
      </div>
    `;
    document.body.appendChild(selectionPopover);

    document.getElementById('ai-translate-selection-close').addEventListener('click', closeSelectionPopover);
    document.getElementById('ai-translate-selection-copy').addEventListener('click', () => {
      copyText(currentSelectionTranslation, 'ai-translate-selection-status');
    });
    document.getElementById('ai-translate-selection-retry').addEventListener('click', () => {
      if (currentSelectionText) {
        startSelectionTranslate(currentSelectionText, currentSelectionRect);
      }
    });
  }

  positionSelectionPopover(rect);
  selectionPopover.style.display = 'block';
  return selectionPopover;
}

function positionSelectionPopover(rect) {
  const width = 380;
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = document.documentElement.clientHeight;
  const fallbackRect = rect || { top: viewportHeight / 2, left: viewportWidth / 2, width: 0, height: 0 };
  const top = window.scrollY + Math.min(fallbackRect.bottom + 10, viewportHeight - 220);
  const left = window.scrollX + Math.min(
    Math.max(12, fallbackRect.left),
    Math.max(12, viewportWidth - width - 12)
  );

  selectionPopover.style.top = `${Math.max(12, top)}px`;
  selectionPopover.style.left = `${left}px`;
}

function updateSelectionSource(text, targetLang) {
  const source = document.getElementById('ai-translate-selection-source');
  const lang = document.getElementById('ai-translate-selection-lang');
  if (source) {
    source.textContent = text.length > 240 ? `${text.slice(0, 240)}...` : text;
  }
  if (lang) {
    lang.textContent = `→ ${targetLang}`;
  }
}

function updateSelectionResult(content, isStreaming, isError = false) {
  const result = document.getElementById('ai-translate-selection-result');
  const copyBtn = document.getElementById('ai-translate-selection-copy');
  if (!result) return;

  if (isError) {
    result.textContent = content;
    result.classList.add('error');
  } else {
    result.classList.remove('error');
    result.innerHTML = MarkdownParser.parse(content || '');
    if (isStreaming) {
      result.insertAdjacentHTML('beforeend', '<span class="streaming-cursor">▊</span>');
    }
  }

  if (copyBtn) {
    copyBtn.disabled = !currentSelectionTranslation || isStreaming || isError;
  }
}

function setSelectionPopoverState(state, message) {
  const status = document.getElementById('ai-translate-selection-status');
  const retryBtn = document.getElementById('ai-translate-selection-retry');
  if (status) {
    status.textContent = message;
    status.className = `selection-status ${state}`;
  }
  if (retryBtn) {
    retryBtn.disabled = state === 'translating';
  }
}

function showSelectionError(message) {
  createSelectionPopover(currentSelectionRect);
  updateSelectionSource(currentSelectionText || '', '中文');
  updateSelectionResult(message, false, true);
  setSelectionPopoverState('error', message);
}

function closeSelectionPopover() {
  selectionTranslateAbortId += 1;
  abortSelectionTranslate();
  if (selectionPopover) {
    selectionPopover.style.display = 'none';
  }
}

function abortSelectionTranslate() {
  if (selectionTranslateController) {
    selectionTranslateController.abort();
    selectionTranslateController = null;
  }
}

function abortPageTranslate() {
  if (pageTranslateController) {
    pageTranslateController.abort();
    pageTranslateController = null;
  }
}

function abortBilingualTranslate() {
  if (bilingualTranslateController) {
    bilingualTranslateController.abort();
    bilingualTranslateController = null;
  }
}

// 提取页面内容
async function handleExtractContent(sendResponse) {
  try {
    const extractor = new ContentExtractor();
    const result = extractor.extract(document);
    if (result.success) {
      debugLog('内容提取成功', result.data.title, result.data.textLength);
      sendResponse({ success: true, data: result.data });
    } else {
      sendResponse({ success: false, error: result.error });
    }
  } catch (error) {
    console.error('提取内容失败:', error);
    sendResponse({ success: false, error: error.message || '提取内容失败' });
  }
}

// 开始翻译
async function handleStartTranslate(message, sendResponse) {
    const { content, targetLang, apiKey, displayMode } = message;
    abortPageTranslate();
    abortBilingualTranslate();
    pageTranslateController = new AbortController();
    currentTranslateData = content;
    currentTargetLang = targetLang;
    currentTranslatedContent = null;
    currentSourceContent = content.text || '';
    currentDisplayMode = displayMode || 'panel';
    currentBilingualBlocks = [];
    bilingualTranslateRunId += 1;
    const settings = await getSettings();
    currentMarkdownMode = settings.markdownMode || 'translated';
    lastRenderTime = 0;
    debugLog('开始页面翻译', content.title, content.textLength);

    try {
      await createTranslationPanel();
      updatePanelStatus('translating', '正在翻译...');
      updateBackgroundTranslationState('translating', {
        title: content.title,
        targetLang,
        progress: 0,
        hasMarkdown: false
      });

    const translator = new DeepSeekTranslator(apiKey);
    const panelBody = document.getElementById('ai-translate-panel-body');
    const panelTitle = document.getElementById('ai-translate-panel-title');
    panelTitle.textContent = content.title;

    // 更新语言标签
    const langLabel = document.getElementById('ai-translate-panel-lang');
    if (langLabel) {
      langLabel.textContent = `→ ${targetLang}`;
    }

    panelBody.innerHTML = '';
    applyOriginalStyles(panelBody, content.styles);

    const contentContainer = document.createElement('div');
    contentContainer.className = 'translation-content';
    applyOriginalStyles(contentContainer, content.styles);
    panelBody.appendChild(contentContainer);

    let fullContent = '';

    await translator.translate(
      content.text,
      targetLang,
      (chunk, currentContent) => {
        fullContent = currentContent;
        currentTranslatedContent = fullContent;
        renderStreamingContent(contentContainer, fullContent, content.images);
        const progress = Math.min(Math.round((currentContent.length / content.text.length) * 100), 99);
        chrome.runtime.sendMessage({ action: 'translateStatus', status: 'streaming', progress: progress });
        updateBackgroundTranslationState('translating', {
          title: content.title,
          targetLang,
          progress,
          hasMarkdown: false
        });
      },
      (finalContent) => {
        fullContent = finalContent;
        currentTranslatedContent = fullContent;
        renderCompleteContent(contentContainer, fullContent, content.images);
        if (currentDisplayMode === 'bilingual') {
          renderBilingualContent();
        }
        updatePanelStatus('completed', '翻译完成');
        enableDownloadButton(fullContent, content.title);
        chrome.runtime.sendMessage({ action: 'translateStatus', status: 'completed' });
        updateBackgroundTranslationState('completed', {
          title: content.title,
          targetLang,
          progress: 100,
          hasMarkdown: true
        });
      },
      (errorMessage) => {
        contentContainer.innerHTML = `
          <div class="error-message">
            <div class="error-icon">❌</div>
            <div class="error-text">${errorMessage}</div>
          </div>
        `;
        updatePanelStatus('error', errorMessage);
        chrome.runtime.sendMessage({ action: 'translateStatus', status: 'error', error: errorMessage });
        updateBackgroundTranslationState('error', {
          title: content.title,
          targetLang,
          error: errorMessage,
          hasMarkdown: false
        });
      },
      { signal: pageTranslateController.signal }
    );

    sendResponse({ success: true });
  } catch (error) {
    console.error('翻译失败:', error);
    sendResponse({ success: false, error: error.message || '翻译失败' });
  }
}

// 重新翻译
async function handleRetryTranslate(sendResponse) {
  if (!currentTranslateData || !currentTargetLang) {
    sendResponse?.({ success: false, error: '没有可重试的翻译内容' });
    return;
  }

  try {
    const result = await chrome.storage.local.get(['settings']);
    const apiKey = result.settings?.apiKey;
    if (!apiKey) {
      updatePanelStatus('error', '请先配置 API Key');
      sendResponse?.({ success: false, error: '请先配置 API Key' });
      return;
    }

    await handleStartTranslate({
      content: currentTranslateData,
      targetLang: currentTargetLang,
      apiKey,
      displayMode: currentDisplayMode
    }, sendResponse || (() => {}));
  } catch (error) {
    sendResponse?.({ success: false, error: error.message || '重试失败' });
  }
}

// 创建翻译面板
async function createTranslationPanel() {
  let panel = document.getElementById('ai-translate-panel');
  if (panel) {
    panel.style.display = 'flex';
    return;
  }

  const result = await chrome.storage.local.get(['settings']);
  const panelWidth = (result.settings?.panelWidth || 50) + '%';

  panel = document.createElement('div');
  panel.id = 'ai-translate-panel';
  panel.className = 'ai-translate-panel';
  panel.style.setProperty('--panel-width', panelWidth);

  panel.innerHTML = `
    <div class="panel-header">
      <div class="panel-header-left">
        <div class="panel-icon">🤖</div>
        <span class="panel-title" id="ai-translate-panel-title">AI 翻译</span>
        <span class="panel-lang" id="ai-translate-panel-lang">→ ZH</span>
      </div>
      <div class="panel-header-right">
        <button class="panel-btn" id="ai-translate-retry" title="重新翻译">↻</button>
        <button class="panel-btn" id="ai-translate-bilingual" title="网页内双语">双</button>
        <button class="panel-btn" id="ai-translate-restore" title="恢复原文">原</button>
        <button class="panel-btn" id="ai-translate-close" title="关闭">✕</button>
      </div>
    </div>
    <div class="panel-body" id="ai-translate-panel-body">
      <div class="loading-state">
        <div class="loading-spinner"></div>
        <div class="loading-text">正在加载...</div>
      </div>
    </div>
    <div class="panel-footer">
      <button class="copy-btn" id="ai-translate-copy" disabled>
        <span>📋</span>
        <span>复制译文</span>
      </button>
      <button class="download-btn" id="ai-translate-download" disabled>
        <span>📥</span>
        <span>下载 Markdown</span>
      </button>
      <div class="progress-bar" id="ai-translate-progress">
        <div class="progress-bar-fill"></div>
      </div>
      <div class="file-info" id="ai-translate-filename"></div>
    </div>
  `;

  document.body.appendChild(panel);

  document.getElementById('ai-translate-retry').addEventListener('click', () => {
    handleRetryTranslate();
  });
  document.getElementById('ai-translate-bilingual').addEventListener('click', () => {
    renderBilingualContent();
  });
  document.getElementById('ai-translate-restore').addEventListener('click', restoreOriginalContent);
  document.getElementById('ai-translate-close').addEventListener('click', handleClosePanel);
  document.getElementById('ai-translate-copy').addEventListener('click', () => {
    copyText(currentTranslatedContent, 'ai-translate-filename');
  });
  document.getElementById('ai-translate-download').addEventListener('click', handleDownload);

  requestAnimationFrame(() => {
    panel.classList.add('visible');
  });
}

// 关闭面板
function handleClosePanel() {
  abortPageTranslate();
  const panel = document.getElementById('ai-translate-panel');
  if (panel) {
    panel.classList.remove('visible');
    setTimeout(() => {
      panel.remove();
    }, 300);
  }
}

function closeTranslateUI() {
  closeSelectionPopover();
  hideSelectionButton();
  abortPageTranslate();
  abortBilingualTranslate();
  restoreOriginalContent();
  handleClosePanel();
  updateBackgroundTranslationState('idle', { hasMarkdown: !!currentTranslatedContent });
}

function getTranslatableBlocks() {
  const extractor = new ContentExtractor();
  const content = extractor.findContent(document);
  if (!content) return [];

  return Array.from(content.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dd, dt, figcaption, summary'))
    .filter(node => !node.closest('[data-ai-translate-bilingual="true"]'))
    .filter(node => {
      const text = node.textContent.trim();
      if (text.length < 2) return false;
      // Skip nodes that are just containers for other translatable children
      const translatableChildren = node.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dd, dt, figcaption, summary');
      if (translatableChildren.length > 0) return false;
      return true;
    })
    .map((node, index) => {
      return {
        id: `block-${Date.now()}-${index}`,
        node,
        source: getBlockSourceMarkdown(extractor, node),
        translated: ''
      };
    })
    .filter(block => block.source.length >= 2)
    .slice(0, BILINGUAL_MAX_BLOCKS);
}

function normalizeBlockText(text = '') {
  return text.replace(/\s+/g, ' ').trim();
}

function getBlockSourceMarkdown(extractor, node) {
  const source = extractor.extractMarkdownText(node).replace(/\s+/g, ' ').trim();
  return source || normalizeBlockText(node.textContent);
}

async function renderBilingualContent() {
  restoreOriginalContent();
  const blocks = getTranslatableBlocks();
  if (blocks.length === 0) {
    showSelectionError('当前页面无法渲染双语内容');
    return { success: false, error: '当前页面无法渲染双语内容' };
  }

  const settings = await getSettings();
  if (!settings.apiKey) {
    showSelectionError('请先在设置页配置 API Key');
    return { success: false, error: '请先配置 API Key' };
  }

  const runId = ++bilingualTranslateRunId;
  abortBilingualTranslate();
  bilingualTranslateController = new AbortController();
  currentBilingualBlocks = blocks;
  updateBilingualButtonState(true);

  try {
    const translator = new DeepSeekTranslator(settings.apiKey);
    for (let index = 0; index < blocks.length; index += BILINGUAL_BATCH_SIZE) {
      if (runId !== bilingualTranslateRunId) {
        return { success: false, error: '双语翻译已取消' };
      }

      const batch = blocks.slice(index, index + BILINGUAL_BATCH_SIZE);
      batch.forEach(block => insertBilingualBlock(block, '正在翻译...'));
      const translatedMap = await translateBlockBatch(
        translator,
        batch,
        currentTargetLang || settings.targetLang || '中文',
        bilingualTranslateController.signal
      );

      batch.forEach(block => {
        block.translated = translatedMap.get(block.id) || '';
        updateBilingualBlock(block, block.translated || '翻译为空');
      });
      updateBackgroundTranslationState('bilingual', {
        title: currentTranslateData?.title,
        targetLang: currentTargetLang || settings.targetLang || '中文',
        progress: Math.min(100, Math.round(((index + batch.length) / blocks.length) * 100)),
        hasMarkdown: !!currentTranslatedContent
      });
    }

    return { success: true, blocks: currentBilingualBlocks.length };
  } catch (error) {
    showSelectionError(error.message || '双语翻译失败');
    return { success: false, error: error.message || '双语翻译失败' };
  } finally {
    if (runId === bilingualTranslateRunId) {
      updateBilingualButtonState(false);
    }
  }
}

function translateBlock(translator, source, targetLang) {
  return translateText(translator, source, targetLang, bilingualTranslateController?.signal);
}

async function translateBlockBatch(translator, blocks, targetLang, signal) {
  try {
    const content = await translateText(
      translator,
      '',
      targetLang,
      signal,
      { messages: translator.buildBatchMessages(blocks, targetLang) }
    );
    const parsed = parseTranslatedBatch(content);
    if (parsed.size > 0) return parsed;
  } catch (error) {
    if (signal?.aborted) throw error;
    console.warn('批量双语翻译失败，回退逐段翻译:', error.message);
  }

  const fallback = new Map();
  for (const block of blocks) {
    const translated = await translateText(translator, block.source, targetLang, signal);
    fallback.set(block.id, translated);
  }
  return fallback;
}

function translateText(translator, text, targetLang, signal, options = {}) {
  return new Promise((resolve, reject) => {
    let finalText = '';
    translator.translate(
      text,
      targetLang,
      (chunk, currentContent) => {
        finalText = currentContent;
      },
      (completedText) => {
        resolve((completedText || finalText).trim());
      },
      (errorMessage) => {
        reject(new Error(errorMessage || '翻译失败'));
      },
      { ...options, signal }
    );
  });
}

function parseTranslatedBatch(content) {
  const map = new Map();
  const jsonText = extractJsonArray(content);
  if (!jsonText) return map;

  try {
    const items = JSON.parse(jsonText);
    if (!Array.isArray(items)) return map;
    items.forEach(item => {
      if (item?.id && item.translated) {
        map.set(String(item.id), String(item.translated).trim());
      }
    });
  } catch (error) {
    console.warn('批量译文 JSON 解析失败:', error.message);
  }
  return map;
}

function extractJsonArray(content = '') {
  const trimmed = content.trim().replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
  const start = trimmed.indexOf('[');
  const end = trimmed.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) return '';
  return trimmed.slice(start, end + 1);
}

function insertBilingualBlock(block, content) {
  if (!block?.node) return null;
  let wrapper = document.querySelector(`[data-ai-translate-block-id="${block.id}"]`);
  if (!wrapper) {
    wrapper = document.createElement('div');
    wrapper.className = 'ai-translate-bilingual-block';
    applyBilingualStyleClass(wrapper);
    wrapper.dataset.aiTranslateBilingual = 'true';
    wrapper.dataset.aiTranslateBlockId = block.id;
    block.node.insertAdjacentElement('afterend', wrapper);
  }
  wrapper.innerHTML = MarkdownParser.parse(content);
  return wrapper;
}

function applyBilingualStyleClass(wrapper) {
  getSettings().then(settings => {
    wrapper.classList.toggle('ai-translate-bilingual-block-highlight', settings.bilingualStyle === 'highlight');
  });
}

function updateBilingualBlock(block, translated) {
  insertBilingualBlock(block, translated || '翻译为空');
}

function updateBilingualButtonState(isTranslating) {
  const btn = document.getElementById('ai-translate-bilingual');
  if (!btn) return;
  btn.disabled = isTranslating;
  btn.textContent = isTranslating ? '译' : '双';
  btn.title = isTranslating ? '正在渲染网页内双语' : '网页内双语';
}

function restoreOriginalContent() {
  bilingualTranslateRunId += 1;
  abortBilingualTranslate();
  document.querySelectorAll('[data-ai-translate-bilingual="true"]').forEach(node => {
    node.remove();
  });
  updateBilingualButtonState(false);
}

// 更新面板状态
function updatePanelStatus(status, text) {
  const progressBar = document.getElementById('ai-translate-progress');
  const downloadBtn = document.getElementById('ai-translate-download');
  const copyBtn = document.getElementById('ai-translate-copy');
  const retryBtn = document.getElementById('ai-translate-retry');

  if (progressBar) {
    progressBar.style.display = status === 'translating' ? 'block' : 'none';
  }
  if (downloadBtn) {
    downloadBtn.disabled = status !== 'completed';
  }
  if (copyBtn) {
    copyBtn.disabled = status !== 'completed';
  }
  if (retryBtn) {
    retryBtn.disabled = status === 'translating';
  }
}

// 启用下载按钮
function enableDownloadButton(content, title) {
  const downloadBtn = document.getElementById('ai-translate-download');
  const fileInfo = document.getElementById('ai-translate-filename');

  if (downloadBtn) {
    downloadBtn.disabled = false;
  }
  const copyBtn = document.getElementById('ai-translate-copy');
  if (copyBtn) {
    copyBtn.disabled = false;
  }
  if (fileInfo) {
    const fileName = generateFileName(title);
    fileInfo.textContent = `文件将保存为: ${fileName}`;
  }
}

async function getSettings() {
  const result = await chrome.storage.local.get(['settings']);
  return result.settings || {};
}

function updateBackgroundTranslationState(status, data = {}) {
  chrome.runtime.sendMessage({
    action: 'updateTranslationState',
    state: {
      status,
      url: location.href,
      updatedAt: Date.now(),
      ...data
    }
  }).catch?.(() => {});
}

async function copyText(text, statusElementId) {
  const statusEl = statusElementId ? document.getElementById(statusElementId) : null;
  const previousText = statusEl?.textContent || '';
  if (!text) {
    if (statusEl) statusEl.textContent = '暂无可复制内容';
    restoreStatusText(statusEl, previousText);
    return false;
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
    if (statusEl) statusEl.textContent = '已复制译文';
    restoreStatusText(statusEl, previousText);
    return true;
  } catch (error) {
    if (statusEl) statusEl.textContent = '复制失败，请手动选择复制';
    restoreStatusText(statusEl, previousText);
    return false;
  }
}

function restoreStatusText(element, text) {
  if (!element || !text) return;
  window.setTimeout(() => {
    element.textContent = text;
  }, 2000);
}

function applyOriginalStyles(element, styles = {}) {
  if (!element || !styles) return;

  const supportedStyles = [
    'fontFamily',
    'fontSize',
    'lineHeight',
    'color',
    'textAlign'
  ];

  supportedStyles.forEach(key => {
    if (styles[key]) {
      element.style[key] = styles[key];
    }
  });
}

// 处理下载
function handleDownload() {
  if (!currentTranslatedContent) {
    showSelectionError('请先完成页面翻译，再下载 Markdown');
    updateBackgroundTranslationState('idle', { hasMarkdown: false });
    return false;
  }

  const images = currentTranslateData?.images || [];
  const title = currentTranslateData?.title || 'untitled';
  const markdown = currentMarkdownMode === 'bilingual'
    ? MarkdownParser.prepareBilingualDownload({
        title,
        url: location.href,
        targetLang: currentTargetLang,
        source: currentSourceContent,
        translated: currentTranslatedContent,
        blocks: currentBilingualBlocks,
        images
      })
    : MarkdownParser.prepareDownload(currentTranslatedContent, images);
  const fileName = generateFileName(title);

  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);

  return true;
}

// 流式渲染内容（带节流）
function renderStreamingContent(container, content, images) {
  const now = Date.now();
  if (now - lastRenderTime < RENDER_INTERVAL) {
    return; // 节流：跳过此次渲染
  }
  lastRenderTime = now;

  container.querySelectorAll('.streaming-cursor').forEach(el => el.remove());
  const html = MarkdownParser.parse(content, images);
  container.innerHTML = html + '<span class="streaming-cursor">▊</span>';

  const panelBody = document.getElementById('ai-translate-panel-body');
  if (panelBody) {
    panelBody.scrollTop = panelBody.scrollHeight;
  }
}

// 完成渲染内容
function renderCompleteContent(container, content, images) {
  const html = MarkdownParser.parse(content, images);
  container.innerHTML = html;
}
