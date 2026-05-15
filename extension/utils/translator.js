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
