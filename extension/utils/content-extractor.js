/**
 * 页面内容提取模块
 * 从网页中提取正文内容和元信息
 */

class ContentExtractor {
  constructor() {
    // 常见的内容容器选择器
    this.contentSelectors = [
      'article',
      '[role="main"]',
      'main',
      '.post-content',
      '.article-content',
      '.entry-content',
      '.content',
      '.post',
      '.article',
      '#content',
      '.story-body',
      '.article-body',
      '.node-content',
      '.field-name-body'
    ];

    // 要排除的元素
    this.excludeSelectors = [
      'script',
      'style',
      'nav',
      'header',
      'footer',
      'aside',
      '.sidebar',
      '.navigation',
      '.menu',
      '.comments',
      '.comment',
      '.ads',
      '.advertisement',
      '.social-share',
      '.related-posts',
      '.author-bio',
      '[role="navigation"]',
      '[role="complementary"]'
    ];
  }

  /**
   * 提取页面内容
   * @param {Document} doc - 文档对象
   * @returns {Object} 提取的内容
   */
  extract(doc) {
    const title = this.extractTitle(doc);
    const content = this.findContent(doc);

    if (!content) {
      return {
        success: false,
        error: '无法找到页面内容'
      };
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

  /**
   * 提取页面标题
   */
  extractTitle(doc) {
    // 尝试多种方式获取标题
    const selectors = [
      'article h1',
      'post-title',
      '.article-title',
      '.entry-title',
      'h1.title',
      'h1',
      '[itemprop="headline"]',
      'title'
    ];

    for (const selector of selectors) {
      const element = doc.querySelector(selector);
      if (element) {
        return element.textContent.trim();
      }
    }

    // 如果都没找到，使用 document.title
    return doc.title || '无标题';
  }

  /**
   * 查找主要内容区域
   */
  findContent(doc) {
    // 尝试常见选择器
    for (const selector of this.contentSelectors) {
      const element = doc.querySelector(selector);
      if (element && this.hasSubstantialContent(element)) {
        return element;
      }
    }

    // 使用克隆节点做降级分析，避免修改真实页面 DOM
    const readabilityContent = this.readabilityFallback(doc);
    if (readabilityContent) {
      return readabilityContent;
    }

    // 降级方案：查找最大的文本块
    return this.findLargestTextBlock(doc);
  }

  /**
   * Readability 降级实现
   */
  readabilityFallback(doc) {
    if (!doc.body) {
      return null;
    }

    // 移除无关元素
    const excludeSelectors = this.excludeSelectors.join(',');

    // 查找包含段落和足够文本的元素
    const candidates = [];
    const elements = doc.body.querySelectorAll('div, section, article');

    elements.forEach(el => {
      if (this.isExcludedElement(el)) {
        return;
      }

      const clone = el.cloneNode(true);
      clone.querySelectorAll(excludeSelectors).forEach(node => node.remove());
      const paragraphs = clone.querySelectorAll('p');
      const text = clone.textContent || '';

      if (paragraphs.length >= 3 && text.length > 500) {
        candidates.push({
          element: el,
          score: paragraphs.length * 20 + text.length * 0.1
        });
      }
    });

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0].element;
    }

    return null;
  }

  /**
   * 检查元素是否有足够的内容
   */
  hasSubstantialContent(element) {
    const paragraphs = element.querySelectorAll('p');
    const text = element.textContent || '';

    return paragraphs.length >= 2 && text.length > 300;
  }

  /**
   * 查找最大的文本块
   */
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

  /**
   * 检查是否是排除元素
   */
  isExcludedElement(element) {
    const excludeSelectors = this.excludeSelectors.join(',');
    return element.matches(excludeSelectors) || element.closest(excludeSelectors);
  }

  /**
   * 提取纯文本
   */
  extractText(element) {
    // 创建临时容器
    const container = document.createElement('div');
    container.innerHTML = element.innerHTML;

    // 移除脚本和样式
    container.querySelectorAll('script, style, noscript').forEach(el => el.remove());

    // 获取文本，保留段落结构
    const paragraphs = container.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre');
    const texts = [];

    if (paragraphs.length > 0) {
      paragraphs.forEach(p => {
        const text = p.textContent.trim();
        if (text) {
          // 为标题添加标记
          if (/^h[1-6]$/i.test(p.tagName)) {
            texts.push(`\n## ${text}\n`);
          } else {
            texts.push(text);
          }
        }
      });
    } else {
      // 如果没有段落，直接获取所有文本
      texts.push(container.textContent.trim());
    }

    return texts.join('\n\n');
  }

  /**
   * 提取图片
   */
  extractImages(element) {
    const images = [];
    const imgElements = element.querySelectorAll('img');

    imgElements.forEach((img, index) => {
      // 获取图片 URL
      let src = img.src;

      // 处理相对路径
      if (src && !src.startsWith('http') && !src.startsWith('//')) {
        src = new URL(src, window.location.href).href;
      }

      if (src && src.startsWith('http')) {
        images.push({
          index: index,
          url: src,
          alt: img.alt || '',
          title: img.title || ''
        });
      }
    });

    return images;
  }

  /**
   * 提取样式信息
   */
  extractStyles(element) {
    const style = window.getComputedStyle(element);

    return {
      fontFamily: style.fontFamily,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      color: style.color,
      textAlign: style.textAlign,
      marginTop: style.marginTop,
      marginBottom: style.marginBottom,
      paddingTop: style.paddingTop,
      paddingBottom: style.paddingBottom
    };
  }
}

// 导出
if (typeof module !== 'undefined' && module.exports) {
  module.exports = ContentExtractor;
}
