/**
 * Markdown 处理模块
 * 简单的 Markdown 解析和渲染
 */

// 简单的 Markdown 转 HTML 解析器
const MarkdownParser = {
  // 转义 HTML 特殊字符
  escapeHtml(text) {
    const map = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
  },

  // 解析 Markdown 为 HTML
  parse(markdown, images = []) {
    let html = markdown;

    // 处理图片引用
    if (images.length > 0) {
      // 替换 [图片 X] 引用为实际图片
      images.forEach((img, index) => {
        const pattern = new RegExp(`\\[图片\\s*${index + 1}\\]`, 'gi');
        html = html.replace(pattern, `![${img.alt || '图片'}](${img.url})`);
      });
    }

    // 转义 HTML
    html = this.escapeHtml(html);

    // 代码块（需要先处理，避免其他规则影响）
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

    // 有序列表
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // 水平线
    html = html.replace(/^---$/gm, '<hr>');
    html = html.replace(/^\*\*\*$/gm, '<hr>');

    // 换行（两个空格+换行）
    html = html.replace(/  \n/g, '<br>\n');

    // 段落（用空行分隔）
    const paragraphs = html.split(/\n\n+/);
    html = paragraphs.map(p => {
      p = p.trim();
      if (!p) return '';

      // 如果已经是块级元素，不包裹
      if (p.match(/^<(h[1-6]|ul|ol|li|blockquote|pre|hr|img)/i)) {
        return p;
      }

      return `<p>${p.replace(/\n/g, '<br>')}</p>`;
    }).join('\n');

    return html;
  },

  // 渲染到容器
  renderTo(container, markdown, images = []) {
    const html = this.parse(markdown, images);
    container.innerHTML = html;
  },

  // 流式追加渲染
  appendRender(container, markdown, images = []) {
    // 找到最后一个段落并更新
    const paragraphs = container.querySelectorAll('p');
    const lastParagraph = paragraphs[paragraphs.length - 1];

    if (lastParagraph) {
      const html = this.parse(markdown, images);
      lastParagraph.innerHTML = html;
    } else {
      container.innerHTML += this.parse(markdown, images);
    }
  },

  // 生成下载用的 Markdown（不转 HTML）
  prepareDownload(translatedContent, images) {
    let markdown = translatedContent;

    // 确保图片被包含
    if (images && images.length > 0) {
      // 检查是否已有图片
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

// 导出
if (typeof module !== 'undefined' && module.exports) {
  module.exports = MarkdownParser;
}
