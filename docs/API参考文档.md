# AI Chrome 翻译插件 — API 参考文档

> 本文档基于实际代码反向梳理，描述各模块的公开接口。

## 1. DeepSeekTranslator (`utils/translator.js`)

与 DeepSeek API 交互的翻译器，支持 SSE 流式响应。

### 构造函数

```javascript
new DeepSeekTranslator(apiKey)
```

| 参数 | 类型 | 说明 |
|------|------|------|
| apiKey | string | DeepSeek API Key，以 `sk-` 开头 |

### 实例方法

#### `translate(text, targetLang, options)`

执行流式翻译，通过回调逐步返回结果。

**参数：**

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| text | string | 是 | 待翻译文本 |
| targetLang | string | 是 | 目标语言名称（如 "中文"、"English"） |
| options | object | 否 | 翻译选项 |

**options 对象：**

| 字段 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| onChunk | function(chunk: string) | 否 | - | 每次收到流式片段时调用，chunk 为增量文本 |
| onComplete | function(fullText: string) | 否 | - | 翻译完成时调用，fullText 为完整译文 |
| onError | function(error: Error) | 否 | - | 翻译出错时调用 |
| signal | AbortSignal | 否 | - | 用于取消翻译的 AbortSignal |

**返回值：** `void`（结果通过回调返回）

**调用示例：**

```javascript
const translator = new DeepSeekTranslator('sk-xxx');
const controller = new AbortController();

translator.translate('Hello world', '中文', {
  onChunk: (chunk) => console.log('收到片段:', chunk),
  onComplete: (fullText) => console.log('翻译完成:', fullText),
  onError: (err) => console.error('翻译失败:', err),
  signal: controller.signal
});

// 取消翻译
controller.abort();
```

### 静态方法

#### `DeepSeekTranslator.validateApiKey(key)`

验证 API Key 格式是否正确。

| 参数 | 类型 | 说明 |
|------|------|------|
| key | string | 待验证的 API Key |

**返回值：** `boolean` — key 非空且以 `sk-` 开头时返回 `true`

---

## 2. ContentExtractor (`utils/content-extractor.js`)

从网页中提取正文内容，返回 Markdown 格式文本。

### 静态方法

#### `ContentExtractor.extract()`

提取当前页面的正文内容。自动识别文章主体区域，保留图片、标题层级、列表等结构。

**返回值：** `object`

```javascript
{
  success: boolean,       // 是否提取成功
  data: {                 // success=true 时存在
    title: string,        // 页面标题
    text: string,         // Markdown 格式正文
    excerpt: string,      // 前 200 字摘要
    textLength: number,   // 正文长度（字符数）
    images: Array<{       // 图片列表
      index: number,
      url: string,
      alt: string,
      title: string
    }>,
    styles: {             // 正文区域样式信息
      fontFamily: string,
      fontSize: string,
      lineHeight: string,
      color: string,
      textAlign: string,
      marginTop: string,
      marginBottom: string,
      paddingTop: string,
      paddingBottom: string
    },
    originalHtml: string  // 原始 HTML 内容（用于双语模式）
  },
  error: string           // success=false 时的错误信息
}
```

#### `ContentExtractor.findContent()`

查找页面中的主要内容容器元素。

**返回值：** `HTMLElement | null` — 内容容器的 DOM 元素

---

## 3. MarkdownParser (`utils/markdown.js`)

Markdown 内容的渲染与导出工具。

### 静态方法

#### `MarkdownParser.renderToHtml(markdown)`

将 Markdown 文本渲染为 HTML。

| 参数 | 类型 | 说明 |
|------|------|------|
| markdown | string | Markdown 格式文本 |

**返回值：** `string` — 渲染后的 HTML 字符串

**特性：**
- 使用 marked v12 解析引擎
- 支持表格、代码块、数学公式等扩展语法
- 代码块自动添加语言标签
- 链接在新标签页打开

#### `MarkdownParser.prepareDownload(title, translatedContent, sourceContent)`

准备纯译文模式的 Markdown 下载内容。

| 参数 | 类型 | 说明 |
|------|------|------|
| title | string | 文章标题 |
| translatedContent | string | 译文 Markdown |
| sourceContent | string | 原文 Markdown |

**返回值：** `string` — 可下载的 Markdown 文本

#### `MarkdownParser.prepareBilingualDownload(title, translatedContent, sourceContent, bilingualBlocks)`

准备双语对照模式的 Markdown 下载内容。

| 参数 | 类型 | 说明 |
|------|------|------|
| title | string | 文章标题 |
| translatedContent | string | 译文 Markdown |
| sourceContent | string | 原文 Markdown |
| bilingualBlocks | Array | 双语块数据数组 |

**返回值：** `string` — 双语对照格式的 Markdown 文本

**格式说明：**
- 若 `bilingualBlocks` 非空：按段落对照输出（原文 → 译文）
- 若 `bilingualBlocks` 为空：整体对照输出（全文原文 → 全文译文）

---

## 4. generateFileName (`utils/file-name.js`)

根据文章标题生成安全的文件名。

### 函数签名

```javascript
generateFileName(title, extension = 'md')
```

| 参数 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| title | string | 是 | - | 文章标题 |
| extension | string | 否 | `'md'` | 文件扩展名 |

**返回值：** `string` — 安全的文件名（移除特殊字符，截断至 100 字符）

**处理逻辑：**
1. 移除 `/\:*?"<>|` 等文件系统非法字符
2. 将连续空格/换行替换为单个空格
3. 截断至 100 字符
4. 追加扩展名后缀

---

## 5. Background Service Worker (`background/background.js`)

### 右键菜单项

| 菜单 ID | 标题 | 上下文 | 条件 |
|---------|------|--------|------|
| `translate-selection` | 翻译选中文本 | selection | 始终可用 |
| `translate-page` | 翻译当前页面 | page | 始终可用 |
| `download-markdown` | 下载 Markdown（动态标题） | page | 翻译完成后可用 |

### 快捷键

| 快捷键 | 命令 | 说明 |
|--------|------|------|
| `Ctrl+Shift+T` / `Cmd+Shift+T` | `translate-selection` | 翻译选中文本 |
| `Ctrl+Shift+P` / `Cmd+Shift+P` | `translate-page` | 翻译当前页面 |
| `Ctrl+Shift+D` / `Cmd+Shift+D` | `download-markdown` | 下载 Markdown |
| `Ctrl+Shift+X` / `Cmd+Shift+X` | `close-translate-ui` | 关闭翻译 UI |

### 消息处理器

Background 通过 `chrome.runtime.onMessage` 监听以下消息：

| action | 参数 | 返回值 | 说明 |
|--------|------|--------|------|
| `getSettings` | - | `{ settings }` | 读取所有设置项 |
| `saveSettings` | `{ settings }` | `{ success }` | 保存设置项 |
| `checkApiKey` | - | `{ exists, valid }` | 检查 API Key 状态 |
| `updateTranslationState` | `{ status, title, progress, hasMarkdown }` | - | 更新标签页翻译状态 |
| `getTranslationState` | - | `{ state }` | 获取当前标签页翻译状态 |

### 内部函数

#### `isRestrictedUrl(url)`

检测 URL 是否为浏览器受限页面。

| 参数 | 类型 | 说明 |
|------|------|------|
| url | string | 待检测的 URL |

**返回值：** `boolean` — 受限返回 `true`

**受限 URL 模式：**
- `chrome://`、`chrome-extension://`
- Chrome Web Store (`chromewebstore.google.com`)
- 空白页 (`about:blank`)

#### `sendToContentTab(action, data)`

向当前活动标签页的 content script 发送消息，自动处理受限页面检测和错误。

| 参数 | 类型 | 说明 |
|------|------|------|
| action | string | 消息动作类型 |
| data | object | 附加数据 |

**返回值：** `Promise<object>` — content script 的响应

---

## 6. Content Script (`content/content.js`)

### 消息处理器

Content script 通过 `chrome.runtime.onMessage` 监听以下消息：

| action | 参数 | 返回值 | 说明 |
|--------|------|--------|------|
| `extractContent` | - | `ContentExtractor.extract()` 结果 | 提取页面内容 |
| `startTranslate` | `{ content, targetLang, apiKey, displayMode }` | `{ success }` | 开始页面翻译 |
| `retryTranslate` | - | `{ success }` | 重试上次翻译 |
| `closePanel` | - | `{ success }` | 关闭翻译面板 |
| `closeTranslateUI` | - | `{ success }` | 关闭所有翻译 UI |
| `translateSelection` | `{ text, apiKey, targetLang }` | `{ success }` | 翻译选中文本 |
| `translateCurrentPage` | `{ apiKey, targetLang, displayMode }` | `{ success }` | 翻译当前页面 |
| `downloadMarkdown` | `{ markdownMode }` | `{ success }` | 下载 Markdown |
| `renderBilingual` | `{ apiKey, targetLang }` | `{ success }` | 渲染双语模式 |
| `restoreOriginal` | - | `{ success }` | 恢复原文 |

### 内部核心函数

#### `createTranslationPanel()`

创建右侧翻译面板，包含标题栏、内容区、工具栏。

**面板结构：**
```
┌─────────────────────────────────────┐
│ [原文/译文切换] [标题]    [×关闭]    │ ← 标题栏
├─────────────────────────────────────┤
│                                     │
│  流式渲染的译文内容                   │ ← 内容区 (可滚动)
│  (Markdown → HTML 渲染)             │
│                                     │
├─────────────────────────────────────┤
│ [双] [原文/译文] [下载MD] [重试]     │ ← 工具栏
└─────────────────────────────────────┘
```

#### `renderStreamingContent(translatedContent, isComplete)`

节流渲染流式翻译内容。使用 100ms 间隔控制渲染频率。

| 参数 | 类型 | 说明 |
|------|------|------|
| translatedContent | string | 当前累计译文 |
| isComplete | boolean | 翻译是否已完成 |

#### `getTranslatableBlocks()`

提取页面中可翻译的段落节点，用于双语模式。

**返回值：** `Array<{ node, source, id }>`

**筛选规则：**
- 标签名：p, li, blockquote, h1-h6, td, th, dd, dt, figcaption, summary
- 排除容器节点（包含其他可翻译子节点的）
- 排除空文本节点
- 最多 200 个块

#### `translateBlockBatch(blocks, targetLang, apiKey)`

批量翻译双语块。优先使用 JSON 格式批量翻译，失败时回退逐段翻译。

| 参数 | 类型 | 说明 |
|------|------|------|
| blocks | Array | 待翻译的双语块数组 |
| targetLang | string | 目标语言 |
| apiKey | string | API Key |

**批量翻译 Prompt 格式：**

```
请将以下 JSON 数组中的每个 "source" 翻译为{targetLang}，
保持 JSON 结构不变，只替换 "translation" 字段的值。

[{"id":"block-1","source":"原文1","translation":""},{"id":"block-2","source":"原文2","translation":""}]
```

#### `insertBilingualBlock(block, translatedText)`

在原文段落节点后插入双语译文节点。

| 参数 | 类型 | 说明 |
|------|------|------|
| block | object | 双语块数据（含 node, id） |
| translatedText | string | 译文文本 |

**样式模式：**
- `compact`：译文紧跟原文，灰色小字
- `highlight`：译文带浅色背景，视觉分隔

#### `restoreOriginalContent()`

移除所有双语译文节点，恢复页面原始状态。通过 `data-ai-translate-bilingual="true"` 属性定位并移除插入的节点。

#### `wouldCollide(rect)`

检测指定矩形区域是否与页面上的 fixed/absolute 定位元素重叠。

| 参数 | 类型 | 说明 |
|------|------|------|
| rect | DOMRect | 待检测的矩形区域 |

**返回值：** `boolean` — 存在碰撞返回 `true`

**检测逻辑：**
- 遍历页面所有 fixed/absolute 定位元素
- 排除插件自身元素（`ai-translate-` 前缀）
- 检测矩形是否重叠
- 忽略 z-index < 10 的元素

#### `getCurrentSelectionInfo()`

获取当前选中文本及其位置信息。

**返回值：** `object | null`

```javascript
{
  text: string,           // 选中文本
  rect: DOMRect,          // 选区位置矩形
  range: Range            // 选区 Range 对象
}
```

**过滤规则：**
- 文本长度 < 2 或 > 5000 字符时返回 `null`
- 无选区时返回 `null`

---

## 7. Popup (`popup/popup.js`)

### UI 状态机

Popup 根据翻译状态显示不同界面：

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│   初始状态    │────►│   翻译中     │────►│   翻译完成   │
│  [开始翻译]   │     │  进度条+状态  │     │  [查看面板]   │
│  [提取内容]   │     │  [取消翻译]   │     │  [重新翻译]   │
└──────────────┘     └──────────────┘     └──────────────┘
```

### 核心函数

#### `startTranslate()`

触发页面翻译的主入口。流程：
1. 检查 API Key 是否存在
2. 获取页面内容（通过 `extractContent` 消息）
3. 长文确认检查（超过阈值弹窗确认）
4. 发送 `startTranslate` 消息到 content script
5. 监听翻译状态更新

#### `updateUIFromState(state)`

根据翻译状态更新 Popup 界面。

| 参数 | 类型 | 说明 |
|------|------|------|
| state | object | 翻译状态对象（来自 background） |

#### `checkApiKey()`

检查 API Key 配置状态，未配置时显示提示。

---

## 8. Options (`options/options.js`)

### 设置项管理

Options 页面提供所有设置项的可视化编辑界面。

#### 核心函数

##### `loadSettings()`

从 `chrome.storage.local` 加载所有设置项并填充表单。

##### `saveSettings()`

将表单值保存到 `chrome.storage.local`，并显示保存成功提示。

##### `addDisabledSite()`

向禁用站点列表添加新站点。自动提取当前域名格式。

##### `removeDisabledSite(index)`

从禁用站点列表中移除指定索引的站点。

### 设置项与表单元素映射

| 设置项 | 表单元素 | 类型 |
|--------|---------|------|
| apiKey | `#apiKey` | text input |
| targetLang | `#targetLang` | select |
| customTargetLang | `#customTargetLang` | text input |
| panelWidth | `#panelWidth` | select |
| defaultDisplayMode | `#defaultDisplayMode` | select |
| markdownMode | `#markdownMode` | select |
| bilingualStyle | `#bilingualStyle` | select |
| longTextConfirmThreshold | `#longTextConfirmThreshold` | select |
| selectionTranslateEnabled | `#selectionTranslateEnabled` | checkbox |
| debugLoggingEnabled | `#debugLoggingEnabled` | checkbox |
| disabledSites | 动态列表 | list |

---

## 9. Chrome Extension API 使用清单

本插件使用的 Chrome Extension API 及其权限：

| API | 权限 | 使用位置 |
|-----|------|---------|
| `chrome.runtime.sendMessage` | - | popup, options, content |
| `chrome.runtime.onMessage` | - | background, content |
| `chrome.tabs.sendMessage` | - | background, popup |
| `chrome.tabs.query` | tabs | background, popup |
| `chrome.storage.local.get` | storage | background, popup, options, content |
| `chrome.storage.local.set` | storage | background, options |
| `chrome.contextMenus.create` | contextMenus | background |
| `chrome.contextMenus.update` | contextMenus | background |
| `chrome.contextMenus.onClicked` | contextMenus | background |
| `chrome.commands.onCommand` | - | background |
| `chrome.notifications.create` | notifications | background |
| `chrome.scripting.executeScript` | scripting | background (受限页面检测) |
| `chrome.downloads.download` | downloads | content |

### manifest.json 权限声明

```json
{
  "permissions": [
    "storage",
    "activeTab",
    "contextMenus",
    "notifications",
    "downloads"
  ],
  "optional_permissions": ["scripting"],
  "commands": { ... }
}
```