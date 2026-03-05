# 词条翻译工具

一个基于 Electron + Vue 3 的 Android/iOS 字符串翻译工具，支持多语言批量翻译。

## 功能特性

- 📁 **目录选择**：选择 Android res 目录或 iOS .xcstrings 文件
- 🌐 **多语言支持**：自动识别 base 和各语言文件夹（Android）、各语言区域（iOS）
- 🔄 **批量翻译**：一键翻译所有空值，支持并发请求
- ✏️ **手动编辑**：点击单元格可手动编辑翻译内容
- 🔍 **搜索过滤**：支持按词条名或内容搜索，可筛选空值
- ⚙️ **语言映射**：自定义文件夹名与翻译 API 语言代码的映射关系
- ⚙️ **API 配置**：支持自定义翻译 API URL、请求方式、请求参数、JSON 路径解析
- 📤 **导出功能**：导出翻译结果到对应的 strings.xml 文件或 .xcstrings 文件
- 🚫 **智能跳过**：自动跳过 `translatable="false"` 的词条
- 📥 **配置导入导出**：支持导入导出语言映射和 API 配置

## 技术栈

- **前端**：Vue 3 + Element Plus + Vite
- **桌面**：Electron
- **翻译 API**：支持任意翻译 API（可自定义配置）

## 安装与运行

### 环境要求

- Node.js 18+
- npm 或 yarn

### 安装依赖

```bash
npm install
```

如果 Electron 下载超时，可设置国内镜像：

```bash
$env:electron_mirror="https://npmmirror.com/mirrors/electron/"
npm install
```

### 开发模式

**Web 模式**（仅前端）：
```bash
npm run dev
```
访问 http://localhost:3000

**Electron 模式**（桌面应用）：
```bash
npm run electron:dev
```

### 构建打包

```bash
npm run electron:build
```

打包后的应用位于 `build` 目录。

## 使用说明

### 1. 选择项目目录

点击「选择res目录」或「选择xcstrings文件」按钮：
- **Android**：选择项目的 `res` 目录，自动扫描所有 values-* 文件夹
- **iOS**：选择 .xcstrings 文件（String Catalog）

### 2. 翻译操作

| 操作 | 说明 |
|------|------|
| 一键翻译空值 | 翻译所有语言的空值词条 |
| 列头「自动」 | 翻译该列所有空值 |
| 行「自动」 | 翻译该行所有空值 |
| 单元格点击 | 打开编辑对话框，可手动编辑或翻译 |
| 全部清空 | 清空除 base 外的所有语言值 |

### 3. 语言映射设置

点击右上角「设置」按钮，配置语言代码映射：

| 文件夹 | 翻译 API 代码 |
|-------|--------------|
| zh-rCN, zh-cn | zh |
| zh-rTW, zh-tw | zh-tw |
| zh-Hans | zh |
| zh-Hant | zh-tw |
| ja | ja |
| ko | ko |
| en, en-rUS | en |
| ... | ... |

可根据需要添加自定义映射。

### 4. 翻译 API 配置

在设置界面中可以配置翻译 API：

| 配置项 | 说明 |
|--------|------|
| API URL | 翻译接口地址 |
| 请求方式 | POST 或 GET |
| 请求参数 | JSON 格式，支持 `{text}`、`{sourceLang}`、`{targetLang}` 通配符 |
| 响应 JSON 路径 | 解析翻译结果的路径，如 `data.translated` |
| 并发限制 | 最大同时请求数 |
| 请求延迟 | 每次请求之间的延迟(ms) |

**请求参数示例**：
```json
{
  "text": "{text}",
  "source_lang": "{sourceLang}",
  "target_lang": "{targetLang}",
  "access_token": "your-token"
}
```

**响应 JSON 路径示例**：
- 响应为 `{"translated_text": "结果"}` → 填写 `translated_text`
- 响应为 `{"data": {"result": "结果"}}` → 填写 `data.result`

### 5. 导入/导出配置

- **导出**：将当前配置导出为 JSON 文件
- **导入**：从 JSON 文件导入配置

### 6. 导出

点击「导出全部」将翻译结果写入各语言的 `strings.xml` 文件或更新 .xcstrings 文件。

## 目录结构

```
translate_tools/
├── electron/
│   ├── main.cjs      # Electron 主进程
│   └── preload.cjs   # 预加载脚本
├── src/
│   ├── App.vue       # 主组件
│   └── main.js       # 入口文件
├── index.html        # HTML 模板
├── vite.config.js    # Vite 配置
├── package.json      # 项目配置
└── README.md         # 说明文档
```

## 注意事项

1. **translatable 属性**：带有 `translatable="false"` 的词条会被自动跳过（Android）
2. **数组词条**：`string-array` 类型词条支持编辑，多个元素用换行分隔
3. **文件覆盖**：导出时会覆盖原有的文件，请提前备份
4. **网络要求**：翻译需要网络连接，请确保 API 服务可访问
5. **非语言目录**：Android 的 values-night 等非语言目录会被自动忽略

## License

MIT
