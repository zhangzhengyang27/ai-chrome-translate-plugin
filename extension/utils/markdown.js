/**
 * Markdown 渲染模块
 * 基于 marked 库，配置自定义渲染器对接面板 CSS
 */

// ── 自定义渲染器 ──────────────────────────────────────────

const renderer = new marked.Renderer();

// 代码块：包裹 .code-block 容器 + 语言标签
renderer.code = function (code, language) {
  // marked v12: code 可能是对象 { text, lang, escaped }
  if (typeof code === 'object') {
    language = code.lang;
    code = code.text;
  }
  const lang = (language || '').trim();
  const langAttr = lang ? ` class="language-${lang}"` : '';
  const langLabel = lang ? `<span class="code-lang">${lang}</span>` : '';
  const escapedCode = code
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div class="code-block">${langLabel}<pre><code${langAttr}>${escapedCode}</code></pre></div>`;
};

// 行内代码：浅蓝背景 + 边框
renderer.codespan = function (code) {
  return `<code>${code}</code>`;
};

// 链接：新窗口打开
renderer.link = function (href, title, text) {
  const titleAttr = title ? ` title="${title}"` : '';
  return `<a href="${href}"${titleAttr} target="_blank" rel="noopener">${text}</a>`;
};

// 图片：lazy loading + 圆角
renderer.image = function (href, title, text) {
  const titleAttr = title ? ` title="${title}"` : '';
  return `<img src="${href}" alt="${text}"${titleAttr} loading="lazy">`;
};

// ── marked 配置 ──────────────────────────────────────────

marked.setOptions({
  renderer,
  gfm: true,
  breaks: false,
  pedantic: false
});

// ── MarkdownParser 适配层 ──────────────────────────────────
// 保持与 content.js 的调用接口一致

var MarkdownParser = {
  parse(text) {
    if (!text) return '';
    return marked.parse(text);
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
  },

  prepareBilingualDownload(data) {
    const title = data.title || '无标题';
    const url = data.url || location.href;
    const targetLang = data.targetLang || '中文';
    const translatedAt = new Date().toLocaleString('zh-CN');
    const source = data.source || '';
    const translated = data.translated || '';
    const blocks = Array.isArray(data.blocks) ? data.blocks.filter(block => block.source && block.translated) : [];
    const images = Array.isArray(data.images) ? data.images : [];

    if (blocks.length > 0) {
      let markdown = `# ${title}\n\n- 来源：${url}\n- 目标语言：${targetLang}\n- 翻译时间：${translatedAt}\n\n## 双语正文\n\n`;

      blocks.forEach((block, index) => {
        markdown += `### 段落 ${index + 1}\n\n**原文**\n\n${block.source}\n\n**译文**\n\n${block.translated}\n\n`;
      });

      if (images.length > 0) {
        markdown += `---\n\n## 图片\n\n`;
        images.forEach(img => {
          markdown += `![${img.alt || '图片'}](${img.url})\n\n`;
        });
      }

      return markdown;
    }

    return `# ${title}\n\n- 来源：${url}\n- 目标语言：${targetLang}\n- 翻译时间：${translatedAt}\n\n## 原文\n\n${source}\n\n## 译文\n\n${translated}\n`;
  }
};