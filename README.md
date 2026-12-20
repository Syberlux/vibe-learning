# Vibe Learning

想学什么，写一句话。AI 回答你的时候，会一边讲一边把背后的道理画成一张图：有哪几样东西、它们怎么连、背后是哪条规律。看懂了图，你就能自己往下推。

Windows 版使用本机已登录的 Codex。macOS 版使用 Claude Code。

![首页：写一句想学的](docs/images/home.png)

![一步步翻的图：每页出一个变化，讲它的话就画在旁边](docs/images/step.png)

![翻到最后，整张图连起来](docs/images/answer.png)

## 能做什么

- **每个回答一张 AI 自己画的图**。图上写真名字（术语），每个跟一句大白话。讲的是有先后的事，图会一页一页翻：每页出一个变化，讲它的那句话就画在旁边，像老师在白板上边讲边画。
- **哪段没看懂，选中它接着问**。问答挂在旁边的备注里，备注还能展开成一整页，里面再选中再问。
- **记着你一路是怎么问下来的**。左边的目录、顶上的地图，重点的页可以标颜色。
- **复述**：想看看自己是不是真懂了，用自己的话讲一遍。AI 把你讲的画出来，和正确的对比，改掉想错的地方。改好的图可以收进首页的「思维模型」。
- 学习记录保存在本机，提问使用已登录账户的额度。

## Windows 安装

准备 Node.js 22.12 或更新版本，以及已登录的 [Codex CLI](https://developers.openai.com/codex/cli/)。可在 PowerShell 运行 `codex login status` 检查登录状态，需要登录时运行 `codex login`。

在项目目录运行下面的命令。它会创建桌面快捷方式，并打开独立的 Vibe Learning 窗口。

```powershell
npm ci
node setup.mjs
```

以后双击桌面的 **Vibe Learning** 即可打开，也可以在项目目录运行 `node serve.mjs`。拖动窗口上沿可以移动窗口，右上角可以最小化、最大化和关闭。浏览器也可以直接访问 `http://127.0.0.1:4178/`。

移动项目目录后，重新运行 `node setup.mjs` 可更新快捷方式。运行 `node serve.mjs stop` 可关闭本机服务。

Windows 版沿用 Codex 的默认模型，以较高的推理力度回答。可以用环境变量 `VIBE_LEARNING_CODEX_MODEL` 指定模型，或用 `VIBE_LEARNING_CODEX_EXE` 指定 `codex.exe` 的绝对路径。

## macOS 安装

需要一台 Mac，装好并登录了 [Claude Code](https://claude.com/claude-code)。

**方法一（推荐）**：打开 Claude Code，把这句话发给它：

```
帮我安装 Vibe Learning：https://github.com/Tasihi89/vibe-learning
```

一两分钟就装好。装好后浏览器会自己打开首页，桌面上多一个「Vibe Learning」图标，Claude 会告诉你怎么用。

**方法二**：打开「终端」，粘贴这一行，按回车：

```
curl -fsSL https://raw.githubusercontent.com/Tasihi89/vibe-learning/main/install.sh | bash
```

### 给 Claude 看：帮用户安装时照这个做

1. 在终端运行 `curl -fsSL https://raw.githubusercontent.com/Tasihi89/vibe-learning/main/install.sh | bash`。它会确认装了 Claude Code，把程序放到 `~/.claude/skills/vibe-learning/`（同时是一个 skill，以后用户打 `/vibe-learning` 就能用），没有 18 版以上的 Node 就下载一份只给它用的（放在 `~/.vibe-learning/_node/`），再在「应用程序」里做图标、桌面放快捷方式、打开首页。不需要管理员密码。
2. 中途出错，照报错的话处理。多半是网络：上 GitHub 或 nodejs.org 要开代理的，请用户打开代理再运行一次。
3. 跑完，把最后「装好了」那一段原样转告用户。

## 怎么用

- **打开**：双击桌面的「Vibe Learning」。macOS 也可以在 Claude Code 中运行 `/vibe-learning`。
- **学**：在首页写一句想学的东西，按回车。有先后的事，图会分几页，点「下一步」往下翻。
- **追问**：选中要追问的文字，Windows 上点「问 Codex」，macOS 上点「问 Claude」。
- **复述**：鼠标移到回答上，点右上角的复述图标，用自己的话讲一遍。

## 要知道的

- 学习记录保存在 `~/.vibe-learning/`，Windows 上对应 `%USERPROFILE%\.vibe-learning`。
- Codex 可以搜索网页、读取当前项目和授权资料中的 UTF-8 文本，并在项目的 `files/` 中新建 Markdown 文件。授权路径的格式见[数据说明](schema.md)。

## macOS 更新和卸载

- **更新**：在 Claude Code 里说「更新 Vibe Learning」，或者再运行一次上面那行安装命令。学习记录不动。
- **卸载**：在 Claude Code 里说「卸载 Vibe Learning」。

## 它是怎么运转的

```
浏览器  ⇄  serve.mjs（127.0.0.1:4178）  ⇄  Codex（Windows）或 Claude Code（macOS）
                         │
                  ~/.vibe-learning/<项目>/：问答、资料
```

本机服务把问题和当前页面的上下文交给 AI，并把回答逐段送回浏览器。页面收到文字或图块后就开始显示。回答格式见 `answer-spec.md`，维护说明见 `AGENTS.md`。

## 协议

[MIT](LICENSE)。页面用到的开源库（marked、DOMPurify、KaTeX）和它们的协议见 [`vendor/`](vendor/README.md)。
