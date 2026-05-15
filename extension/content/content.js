/**
 * 内容脚本
 * 负责页面内容提取、翻译面板创建和翻译执行
 */

// ============================================
// 工具模块（内联）
// ============================================

// ---------- 文件名生成 ----------
function generateFileName(title) {
  if (!title) title = 'untitled';
  let name = title
    .trim()
    .replace(/[/\\:*?"<>|#%&{}!$@`]/g, '')
    .replace(/[，。！？、；：""''【】《》（）]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .substring(0, 245);
  if (!name) name = 'untitled';
  return name + '.md';
}

// ---------- Markdown 解析 ----------
const MarkdownParser = {
  escapeHtml(text) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return text.replace(/[&<>"']/g, m => map[m]);
  },

  parse(markdown, images = []) {
    let html = markdown;

    // 处理图片引用
    if (images.length > 0) {
      images.forEach((img, index) => {
        const pattern = new RegExp(`\\[图片\\s*${index + 1}\\]`, 'gi');
        html = html.replace(pattern, `![${img.alt || '图片'}](${img.url})`);
      });
    }

    html = this.escapeHtml(html);

    // 代码块
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (match, lang, code) => {
      return `<pre><code class="language-${lang}">${code.trim()}</code></pre>`;
    });

    // 行内代码
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

    // 标题
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // 加粗和斜体
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    html = html.replace(/__(.+?)__/g, '<strong>$1</strong>');
    html = html.replace(/_(.+?)_/g, '<em>$1</em>');

    // 删除线
    html = html.replace(/~~(.+?)~~/g, '<del>$1</del>');

    // 图片
    html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">');

    // 链接
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

    // 引用
    html = html.replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>');

    // 列表
    html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // 水平线
    html = html.replace(/^---$/gm, '<hr>');
    html = html.replace(/^\*\*\*$/gm, '<hr>');

    // 换行
    html = html.replace(/  \n/g, '<br>\n');

    // 段落
    const paragraphs = html.split(/\n\n+/);
    html = paragraphs.map(p => {
      p = p.trim();
      if (!p) return '';
      if (p.match(/^<(h[1-6]|ul|ol|li|blockquote|pre|hr|img)/i)) return p;
      return `<p>${p.replace(/\n/g, '<br>')}</p>`;
    }).join('\n');

    return html;
  },

  prepareDownload(translatedContent, images) {
    let markdown = translatedContent;
    if (images && images.length > 0) {
      const hasImages = /!\[.+\]\(.+\)/.test(markdown);
      if (!hasImages) {
        markdown += '\n\n---\n\n## 图片\n\n';
        images.forEach(img => {
          markdown += `![${img.alt || '图片'}](${img.url})\n\n`;
        });
      }
    }
    return markdown;
  }
};

// ---------- 内容提取 ----------
class ContentExtractor {
  constructor() {
    this.contentSelectors = [
      'article', '[role="main"]', 'main', '.post-content', '.article-content',
      '.entry-content', '.content', '.post', '.article', '#content',
      '.story-body', '.article-body', '.node-content', '.field-name-body'
    ];
    this.excludeSelectors = [
      'script', 'style', 'nav', 'header', 'footer', 'aside', '.sidebar',
      '.navigation', '.menu', '.comments', '.comment', '.ads', '.advertisement',
      '.social-share', '.related-posts', '.author-bio', '[role="navigation"]',
      '[role="complementary"]'
    ];
  }

  extract(doc) {
    const title = this.extractTitle(doc);
    const content = this.findContent(doc);
    if (!content) {
      return { success: false, error: '无法找到页面内容' };
    }
    const text = this.extractText(content);
    const images = this.extractImages(content);
    const styles = this.extractStyles(content);
    return {
      success: true,
      data: {
        title: title,
        text: text,
        excerpt: text.substring(0, 200) + (text.length > 200 ? '...' : ''),
        textLength: text.length,
        images: images,
        styles: styles,
        originalHtml: content.innerHTML
      }
    };
  }

  extractTitle(doc) {
    const selectors = ['article h1', 'post-title', '.article-title', '.entry-title',
                       'h1.title', 'h1', '[itemprop="headline"]', 'title'];
    for (const selector of selectors) {
      const element = doc.querySelector(selector);
      if (element) return element.textContent.trim();
    }
    return doc.title || '无标题';
  }

  findContent(doc) {
    for (const selector of this.contentSelectors) {
      const element = doc.querySelector(selector);
      if (element && this.hasSubstantialContent(element)) return element;
    }
    const readabilityContent = this.readabilityFallback(doc);
    if (readabilityContent) return readabilityContent;
    return this.findLargestTextBlock(doc);
  }

  readabilityFallback(doc) {
    if (!doc.body) return null;
    const excludeSelectors = this.excludeSelectors.join(',');
    const candidates = [];
    const elements = doc.body.querySelectorAll('div, section, article');
    elements.forEach(el => {
      if (this.isExcludedElement(el)) return;
      const clone = el.cloneNode(true);
      clone.querySelectorAll(excludeSelectors).forEach(node => node.remove());
      const paragraphs = clone.querySelectorAll('p');
      const text = clone.textContent || '';
      if (paragraphs.length >= 3 && text.length > 500) {
        candidates.push({ element: el, score: paragraphs.length * 20 + text.length * 0.1 });
      }
    });
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0].element;
    }
    return null;
  }

  hasSubstantialContent(element) {
    const paragraphs = element.querySelectorAll('p');
    const text = element.textContent || '';
    return paragraphs.length >= 2 && text.length > 300;
  }

  findLargestTextBlock(doc) {
    const elements = doc.body.querySelectorAll('div, section');
    let largest = null;
    let maxLength = 0;
    elements.forEach(el => {
      const text = el.textContent || '';
      if (text.length > maxLength && !this.isExcludedElement(el)) {
        maxLength = text.length;
        largest = el;
      }
    });
    return largest;
  }

  isExcludedElement(element) {
    const excludeSelectors = this.excludeSelectors.join(',');
    return element.matches(excludeSelectors) || element.closest(excludeSelectors);
  }

  extractText(element) {
    const container = document.createElement('div');
    container.innerHTML = element.innerHTML;
    container.querySelectorAll('script, style, noscript').forEach(el => el.remove());
    const paragraphs = container.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre');
    const texts = [];
    if (paragraphs.length > 0) {
      paragraphs.forEach(p => {
        const text = p.textContent.trim();
        if (text) {
          if (/^h[1-6]$/i.test(p.tagName)) {
            texts.push(`\n## ${text}\n`);
          } else {
            texts.push(text);
          }
        }
      });
    } else {
      texts.push(container.textContent.trim());
    }
    return texts.join('\n\n');
  }

  extractImages(element) {
    const images = [];
    const imgElements = element.querySelectorAll('img');
    imgElements.forEach((img, index) => {
      let src = img.src;
      if (src && !src.startsWith('http') && !src.startsWith('//')) {
        src = new URL(src, window.location.href).href;
      }
      if (src && src.startsWith('http')) {
        images.push({ index: index, url: src, alt: img.alt || '', title: img.title || '' });
      }
    });
    return images;
  }

  extractStyles(element) {
    const style = window.getComputedStyle(element);
    return {
      fontFamily: style.fontFamily, fontSize: style.fontSize, lineHeight: style.lineHeight,
      color: style.color, textAlign: style.textAlign, marginTop: style.marginTop,
      marginBottom: style.marginBottom, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom
    };
  }
}

// ---------- DeepSeek 翻译器 ----------
class DeepSeekTranslator {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.baseUrl = 'https://api.deepseek.com';
    this.model = 'deepseek-v4-flash';
  }

  async translate(text, targetLang, onChunk, onComplete, onError) {
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          messages: this.buildMessages(text, targetLang),
          stream: true
        })
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error?.message || `API 请求失败: ${response.status}`);
      }

      await this.processStream(response, onChunk, onComplete);
    } catch (error) {
      console.error('翻译错误:', error);
      onError(error.message || '翻译失败');
    }
  }

  buildMessages(text, targetLang) {
    return [
      {
        role: 'system',
        content: `你是一位专业的翻译专家，擅长将文章翻译成流畅自然的${targetLang}。请保持原文的格式和结构，包括标题、段落、列表、代码块等。使用 Markdown 格式输出翻译结果。图片不需要翻译，保持原文格式。`
      },
      {
        role: 'user',
        content: `请将以下文章翻译成${targetLang}，保持原有的格式和结构，使用 Markdown 格式输出：\n\n${text}`
      }
    ];
  }

  async processStream(response, onChunk, onComplete) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          if (buffer.trim()) {
            const chunk = this.parseLine(buffer);
            if (chunk) {
              fullContent += chunk;
              onChunk(chunk, fullContent);
            }
          }
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6).trim();
            if (data === '[DONE]') {
              onComplete(fullContent);
              return;
            }
            try {
              const parsed = JSON.parse(data);
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) {
                fullContent += content;
                onChunk(content, fullContent);
              }
            } catch (e) {}
          }
        }
      }
    } catch (error) {
      throw error;
    }
  }

  parseLine(line) {
    if (!line.startsWith('data: ')) return null;
    const data = line.slice(6).trim();
    if (data === '[DONE]') return null;
    try {
      const parsed = JSON.parse(data);
      return parsed.choices?.[0]?.delta?.content || null;
    } catch (e) {
      return null;
    }
  }
}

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

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initContentScript, { once: true });
} else {
  initContentScript();
}

// 初始化内容脚本
function initContentScript() {
  if (contentScriptInitialized) return;
  contentScriptInitialized = true;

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
      default:
        sendResponse({ success: false, error: 'Unknown action' });
    }
    return true;
  });
}

// 提取页面内容
async function handleExtractContent(sendResponse) {
  try {
    const extractor = new ContentExtractor();
    const result = extractor.extract(document);
    if (result.success) {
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
    const { content, targetLang, apiKey } = message;
    currentTranslateData = content;
    currentTargetLang = targetLang;
    currentTranslatedContent = null;
    lastRenderTime = 0;

    try {
      await createTranslationPanel();
      updatePanelStatus('translating', '正在翻译...');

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
      },
      (finalContent) => {
        fullContent = finalContent;
        currentTranslatedContent = fullContent;
        renderCompleteContent(contentContainer, fullContent, content.images);
        updatePanelStatus('completed', '翻译完成');
        enableDownloadButton(fullContent, content.title);
        chrome.runtime.sendMessage({ action: 'translateStatus', status: 'completed' });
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
      }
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
      apiKey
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
  document.getElementById('ai-translate-close').addEventListener('click', handleClosePanel);
  document.getElementById('ai-translate-download').addEventListener('click', handleDownload);

  requestAnimationFrame(() => {
    panel.classList.add('visible');
  });
}

// 关闭面板
function handleClosePanel() {
  const panel = document.getElementById('ai-translate-panel');
  if (panel) {
    panel.classList.remove('visible');
    setTimeout(() => {
      panel.remove();
    }, 300);
  }
}

// 更新面板状态
function updatePanelStatus(status, text) {
  const progressBar = document.getElementById('ai-translate-progress');
  const downloadBtn = document.getElementById('ai-translate-download');
  const retryBtn = document.getElementById('ai-translate-retry');

  if (progressBar) {
    progressBar.style.display = status === 'translating' ? 'block' : 'none';
  }
  if (downloadBtn) {
    downloadBtn.disabled = status !== 'completed';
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
  if (fileInfo) {
    const fileName = generateFileName(title);
    fileInfo.textContent = `文件将保存为: ${fileName}`;
  }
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
  if (!currentTranslatedContent) return;

  const images = currentTranslateData?.images || [];
  const title = currentTranslateData?.title || 'untitled';
  const markdown = MarkdownParser.prepareDownload(currentTranslatedContent, images);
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
