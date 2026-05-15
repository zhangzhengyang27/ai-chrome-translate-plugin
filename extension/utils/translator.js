/**
 * DeepSeek 翻译器模块
 * 支持流式翻译响应
 */

class DeepSeekTranslator {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.baseUrl = 'https://api.deepseek.com';
    this.model = 'deepseek-v4-flash';
  }

  /**
   * 流式翻译
   * @param {string} text - 要翻译的文本
   * @param {string} targetLang - 目标语言
   * @param {Function} onChunk - 每次接收到数据块时的回调
   * @param {Function} onComplete - 翻译完成时的回调
   * @param {Function} onError - 错误发生时的回调
   */
  async translate(text, targetLang, onChunk, onComplete, onError, options = {}) {
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          messages: options.messages || this.buildMessages(text, targetLang),
          stream: true
        }),
        signal: options.signal
      });

      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(this.formatApiError(response.status, error.error?.message));
      }

      await this.processStream(response, onChunk, onComplete);

    } catch (error) {
      if (error.name === 'AbortError') {
        onError('翻译已取消');
        return;
      }
      console.error('翻译错误:', error);
      onError(this.formatNetworkError(error));
    }
  }

  /**
   * 构建消息
   */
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

  buildBatchMessages(blocks, targetLang) {
    return [
      {
        role: 'system',
        content: `你是一位专业的翻译专家。请将输入 JSON 数组中的 text 翻译成${targetLang}，保持每个 id 不变，只返回严格 JSON 数组，不要输出 Markdown 代码块或解释。返回格式：[{"id":"原 id","translated":"译文"}]。`
      },
      {
        role: 'user',
        content: JSON.stringify(blocks.map(block => ({ id: block.id, text: block.source })))
      }
    ];
  }

  formatApiError(status, detail = '') {
    const suffix = detail ? `（${detail}）` : '';
    if (status === 401 || status === 403) return `API Key 无效或无权限，请检查设置页配置${suffix}`;
    if (status === 402) return `DeepSeek 账户余额不足或计费异常，请检查账户状态${suffix}`;
    if (status === 429) return `请求过于频繁，已触发限流，请稍后重试${suffix}`;
    if (status >= 500) return `DeepSeek 服务暂时不可用，请稍后重试${suffix}`;
    return `API 请求失败：${status}${suffix}`;
  }

  formatNetworkError(error) {
    const message = error?.message || '';
    if (/Failed to fetch|NetworkError|Load failed/i.test(message)) {
      return '网络连接失败，请检查网络或稍后重试';
    }
    return message || '翻译失败';
  }

  /**
   * 处理流式响应
   */
  async processStream(response, onChunk, onComplete) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          // 处理缓冲区中剩余的数据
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
            } catch (e) {
              // 忽略解析错误
            }
          }
        }
      }
    } catch (error) {
      throw error;
    }
  }

  /**
   * 解析单行数据
   */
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

// 导出
if (typeof module !== 'undefined' && module.exports) {
  module.exports = DeepSeekTranslator;
}
