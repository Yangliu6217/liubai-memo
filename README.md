# 留白 · 备忘录

> 留一点白，给思绪安放。

「留白」是一款以书写体验为中心的个人备忘录。它把深钴蓝、荧光绿和纸张感收进安静、克制的界面里，让记录、整理和回看都保持轻巧。

[打开在线体验](https://regal-cassata-827145.netlify.app/) · [查看更新记录](CHANGELOG.md)

## 项目概览

| 项目 | 说明 |
| --- | --- |
| 产品形态 | 无账号、无后端的单页备忘录 |
| 技术栈 | 原生 HTML、CSS、JavaScript |
| 数据位置 | 当前浏览器的本地存储 |
| 在线部署 | Netlify，发布目录为 `dist/` |
| 离线使用 | 下载 `dist/index.html` 后可在现代浏览器中本地打开 |

## 设计与功能

- **专注书写**：自动保存标题与正文；需要时进入沉浸书写，暂时收起侧栏。
- **轻量整理**：按标题、正文或标签搜索；支持置顶、归档、按日期回看、排序和最近删除，删除后可撤销。
- **顺手表达**：标签、清单和 Markdown 格式工具都在需要时出现，可导出 Markdown 文件。
- **安静定制**：六套配色与空白纸、横线纸、方格纸三种纸面；窄屏下主题卡片可横向浏览。
- **首次引导**：首次进入时提供六步教学；之后可从侧栏底部的「更多工具」重新打开。
- **数据自主管理**：支持明文或加密备份、导入预览与冲突处理，也可启用本机隐私锁。

### 键盘操作

| 快捷键 | 操作 |
| --- | --- |
| `Ctrl / ⌘ + K` | 打开搜索 |
| `Ctrl / ⌘ + N` | 新建记录 |
| `Ctrl / ⌘ + S` | 立即保存 |
| `Ctrl / ⌘ + Shift + F` | 进入或退出沉浸书写 |
| `Ctrl / ⌘ + B`、`Ctrl / ⌘ + I` | 在正文中加粗或斜体 |
| `Esc` | 关闭搜索或面板；沉浸模式下返回常规布局 |

## 开始使用

### 直接使用

打开[在线体验](https://regal-cassata-827145.netlify.app/)即可开始记录。网页首次加载需要网络连接。

### 离线使用

1. 下载仓库中的 [`dist/index.html`](dist/index.html)。
2. 使用现代浏览器打开这个文件，即可离线记录。
3. 如需固定在桌面，可为该 HTML 文件创建桌面快捷方式。

也可以克隆仓库后直接打开 `dist/index.html`。项目没有构建步骤，也不需要安装前端依赖。若希望通过本机 HTTP 地址运行，可在仓库根目录执行：

```bash
python -m http.server 4173 --directory dist
```

然后访问 `http://localhost:4173`。

## 数据与隐私

- 记录保存在当前浏览器配置中的 `localStorage`，应用没有账号系统、云端数据库或自动同步服务。
- 在线网页、下载后的桌面文件、不同浏览器和不同设备拥有各自独立的本地数据空间；复制应用文件不会复制记录。
- 公开网站和仓库公开的是应用本身。备忘录内容不会因为访问网站或公开源码而上传到 GitHub 或 Netlify。
- 普通记录默认保存在浏览器本地，**并非默认加密**。隐私锁启用后，记录会使用 Web Crypto API 加密；密码派生采用 PBKDF2-SHA-256，数据加密采用 AES-GCM-256。
- 隐私锁的恢复码和加密备份密码需要由使用者另行保管。明文备份文件不加密；清除浏览器数据前请先确认备份文件已保存。

## 项目结构

```text
.
├── dist/
│   └── index.html          # 可直接运行和部署的单文件应用
├── tests/
│   └── data-foundation.cjs # 数据、导入导出与加密流程的回归检查
├── CHANGELOG.md            # 版本更新记录
└── netlify.toml            # Netlify 发布目录配置
```

### 本地检查

需要安装 Node.js，然后在仓库根目录运行：

```bash
node tests/data-foundation.cjs
```

## 部署

仓库中的 `netlify.toml` 已将 `dist/` 配置为发布目录。将 GitHub 仓库连接到 Netlify 后，推送到主分支即可触发站点更新；也可以直接把 `dist/` 作为静态站点发布。

## 当前边界

- 当前版本没有账号、云同步、跨设备合并或服务端存储。
- 在线站点需要联网完成首次访问；项目没有 Service Worker。需要离线时，请预先下载 `dist/index.html`。
- GitHub 仓库目前未附带开源许可证。源码公开用于作品展示；如需在其他项目中复用或发布，请先联系作者取得许可。

## English

**Liubai Memo** is a quiet, offline-friendly personal memo app built with plain HTML, CSS, and JavaScript. It stores notes in the current browser's local storage and includes search, tags, checklists, Markdown tools, archive and timeline views, themes, encrypted backups, and an optional local vault. There is no account, backend, or cloud sync. Download [`dist/index.html`](dist/index.html) for offline use.
