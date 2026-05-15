# AI Translate

基于 DeepSeek API 的 Chrome 翻译插件，支持网页正文一键翻译、选区翻译、网页内双语对照、Markdown 下载。

## 功能

- **页面翻译** — 提取网页正文，流式输出译文到右侧面板
- **选区翻译** — 选中文本后点击按钮或使用快捷键，弹窗显示译文
- **双语对照** — 译文直接插入网页原文下方，支持轻量/明显两种样式
- **Markdown 下载** — 一键下载译文或原文+译文双语 Markdown 文件
- **流式输出** — 基于 SSE 实时显示翻译进度
- **长文确认** — 超过阈值时弹窗提醒，显示预估段落数
- **右键菜单** — 翻译选区 / 翻译页面 / 下载 Markdown（翻译完成后自动启用）
- **快捷键** — Alt+T 翻译选区 / Alt+Shift+T 翻译页面 / Alt+Shift+X 关闭翻译 UI

## 安装

1. 克隆仓库
   ```bash
   git clone https://github.com/your-username/ai-chrome-translate-plugin.git
   ```
2. 打开 Chrome，访问 `chrome://extensions/`
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择 `extension` 目录

## 使用

1. 打开插件设置页，填入 [DeepSeek API Key](https://platform.deepseek.com/api_keys)
2. 在任意网页上：
   - 点击工具栏图标，选择目标语言后点击翻译
   - 选中文本后点击出现的翻译按钮
   - 右键菜单选择翻译操作
   - 使用快捷键快速翻译

## 项目结构

```
extension/
├── manifest.json              # 插件清单
├── background/
│   └── background.js          # Service Worker：右键菜单、消息转发、下载
├── content/
│   ├── content.js             # 内容脚本：面板/浮窗/双语 UI、流式渲染
│   └── panel.css              # 面板与浮窗样式
├── popup/
│   ├── popup.html             # 弹窗页面
│   └── popup.js               # 弹窗逻辑：翻译触发、状态同步
├── options/
│   ├── options.html           # 设置页面
│   ├── options.js             # 设置逻辑
│   └── options.css            # 设置页样式
├── utils/
│   ├── marked.min.js          # marked v12 Markdown 解析库
│   ├── markdown.js            # 自定义渲染器 + 下载辅助
│   ├── content-extractor.js   # 网页正文提取（标题/段落/代码/图片等）
│   ├── translator.js          # DeepSeek API 调用、流式解析、分批翻译
│   └── file-name.js           # 文件名生成
└── icons/                     # 插件图标
```

## 设置项

| 设置 | 说明 | 默认值 |
|------|------|--------|
| API Key | DeepSeek API 密钥 | — |
| 默认目标语言 | 翻译目标语言 | 中文 |
| 自定义目标语言 | 输入任意语言名称 | — |
| 翻译面板宽度 | 右侧面板占页面宽度 | 50% |
| 默认显示模式 | 右侧面板 / 网页内双语 | 右侧面板 |
| Markdown 导出模式 | 仅译文 / 原文+译文 | 仅译文 |
| 网页内双语样式 | 轻量 / 明显 | 轻量 |
| 长文确认阈值 | 不提醒 / 5K / 10K / 20K | 5000 字 |
| 禁用选区按钮的网站 | 按域名匹配 | — |
| 启用选中文本翻译按钮 | 开关 | 开启 |
| 启用调试日志 | 开关 | 关闭 |

## 技术栈

- Chrome Extension Manifest V3
- DeepSeek Chat API（SSE 流式）
- [marked](https://github.com/markedjs/marked) v12 — Markdown 解析
- GFM（GitHub Flavored Markdown）支持

## 隐私

- API Key 仅存储在本地浏览器
- 用户主动翻译的文本会发送到 DeepSeek API
- 不保存翻译历史，不缓存译文内容
- chrome://、Chrome Web Store、内置 PDF 等受限页面不支持内容脚本翻译

## License

MIT
