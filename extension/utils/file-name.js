/**
 * 文件名生成模块
 * 从标题自动生成规范的文件名
 */

/**
 * 从标题生成文件名
 * @param {string} title - 原始标题
 * @returns {string} 生成的文件名
 */
function generateFileName(title) {
  if (!title) {
    title = 'untitled';
  }

  let name = title
    // 移除首尾空白
    .trim()
    // 移除特殊字符（Windows/macOS/Linux 文件名非法字符）
    .replace(/[/\\:*?"<>|#%&{}!$@`]/g, '')
    // 中文标点替换
    .replace(/[，。！？、；：""''【】《》（）]/g, '')
    // 空格替换为连字符
    .replace(/\s+/g, '-')
    // 合并多个连续的连字符
    .replace(/-+/g, '-')
    // 移除首尾的连字符
    .replace(/^-+|-+$/g, '')
    // 转小写
    .toLowerCase()
    // 长度限制（留出 .md 的空间）
    .substring(0, 245);

  // 如果处理后为空，使用默认值
  if (!name) {
    name = 'untitled';
  }

  return name + '.md';
}

/**
 * 清理文件名
 * @param {string} name - 文件名
 * @returns {string} 清理后的文件名
 */
function sanitizeFileName(name) {
  // 移除或替换所有非法字符
  return name.replace(/[/\\:*?"<>|#%&{}!$@`]/g, '-')
              .replace(/\s+/g, '-')
              .replace(/-+/g, '-')
              .replace(/^-+|-+$/g, '');
}

/**
 * 验证文件名是否有效
 * @param {string} name - 文件名
 * @returns {boolean} 是否有效
 */
function isValidFileName(name) {
  if (!name || name.length === 0) return false;

  // 检查是否包含非法字符
  const invalidChars = /[/\\:*?"<>|#%&{}!$@`]/;
  if (invalidChars.test(name)) return false;

  // 检查是否为保留名称（Windows）
  const reservedNames = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
  if (reservedNames.test(name)) return false;

  return true;
}

// 导出
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    generateFileName,
    sanitizeFileName,
    isValidFileName
  };
}
