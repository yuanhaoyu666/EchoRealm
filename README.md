# EchoRealm

EchoRealm 是一个基于 Next.js + TypeScript 的中文角色互动游戏。项目包含两个核心玩法：玩家通过提问推理隐藏角色身份的“开始游戏”，以及可以指定角色自由对话的“聊天室（测试版）”。

当前角色库包含 617 位角色，覆盖 52 个番剧、漫画、游戏和小说作品。所有难度现在使用同一套完整角色池，难度只影响 AI 回复线索的直接程度。

## 功能概览

- 首次进入会显示完整游戏介绍，玩家确认后进入主界面。
- 开始游戏支持“全角色池随机”和“指定世界随机”。
- 每局共有 10 次提问机会，猜测不消耗提问次数。
- 简单、普通、困难三档难度共享完整角色池。
- 猜测支持角色本名、别名、简称、常见译名和英文名。
- 聊天室（测试版）支持单角色、多角色、跨作品聊天。
- 多人聊天室支持 `@角色名` 指定角色，也可以直接点击当前角色插入 @。
- 聊天室支持保存聊天记录、删除聊天记录、继续之前的聊天上下文。
- 角色图鉴支持按作品浏览、搜索、查看介绍，猜中过的角色会高光显示。
- 历史记录按难度保存，并支持游戏内确认弹窗删除。
- 后台监控平台用于查看玩家、对局、角色库、作品表现、AI 配置和部署状态。

## 技术栈

- Next.js 16 App Router
- React 18
- TypeScript
- lucide-react
- Netlify + `@netlify/plugin-nextjs`
- Netlify Blobs，用于线上统计存储
- OpenAI 兼容 `/chat/completions` 接口，用于猜角色和聊天室 AI 回复

## 本地运行

安装依赖：

```bash
npm install
```

启动开发服务器：

```bash
npm run dev
```

打开：

```text
http://127.0.0.1:3000
```

常用检查：

```bash
npm run lint
npm run build
```

## 环境变量

复制 `.env.example` 为 `.env.local`，并填写：

```bash
AI_API_KEY=your_api_key_here
AI_API_BASE_URL=https://api.deepseek.com/chat/completions
AI_MODEL=deepseek-v4-flash
GAME_SECRET=change_this_to_a_long_random_string
ADMIN_TOKEN=optional_admin_token
```

说明：

- `AI_API_KEY`：AI 接口密钥，只应保存在服务端环境变量。
- `AI_API_BASE_URL`：OpenAI 兼容的 `/chat/completions` 地址。
- `AI_MODEL`：实际调用的模型名称。
- `GAME_SECRET`：用于加密猜角色游戏会话 cookie。
- `ADMIN_TOKEN`：后台监控平台访问令牌。

## 开始游戏

玩家进入“开始游戏”后，可以选择：

- 全角色池随机
- 指定世界随机
- 简单、普通、困难三档难度

每局游戏有 10 次提问机会。玩家可以在提问区向隐藏角色询问线索，也可以随时在猜测区提交答案。猜测不会消耗提问次数。

难度差异：

- 简单：回答更直观，可能提到世界、同伴或相关人物。
- 普通：正常回答，需要通过细节推理。
- 困难：回答更隐晦，甚至可能误导玩家。

## 聊天室（测试版）

入口位于左侧导航“开始游戏”下方。

流程：

1. 选择单人或多人聊天室。
2. 选择番剧、小说或其他作品。
3. 选择具体角色。
4. 多人模式可以继续选择其他作品的角色。
5. 点击“开始”进入独立聊天室页面。

能力：

- 单角色沉浸式对话。
- 多角色群聊。
- 跨作品角色同时出现。
- 输入 `@` 时显示当前聊天室可选角色。
- 点击左侧当前角色卡片可直接插入 `@角色名`。
- 多角色回复会按顺序出现，上一位角色打字机文本显示完后，下一位才开始。
- 退出时可选择直接退出或保存聊天记录。
- 已保存聊天记录可以从聊天室入口重新打开，并继续聊天。

服务端接口位于：

```text
app/api/role-chat/route.ts
```

该接口会把 AI 回复解析为：

```ts
{
  replies: [
    { speaker: "角色名", content: "角色回复" }
  ]
}
```

如果 AI 首次返回格式不规范，接口会尝试二次修复为可用 JSON，减少“没有有效回复”的概率。

## 角色图鉴

角色图鉴支持：

- 按作品浏览角色。
- 搜索角色名称、别名、作品名、特征和提示词。
- 查看角色介绍。
- 查看已解锁角色。

猜中过的角色会被高光显示。前端图鉴进度保存在浏览器 `localStorage`。

## 历史记录

历史记录按难度独立保存。玩家可以：

- 查看简单、普通、困难三档难度的历史角色。
- 点击历史角色打开角色卡。
- 进入选择模式后批量删除记录。
- 删除当前难度的全部历史记录。

前端玩家进度保存在：

```text
localStorage: guess-anime-player-stats
```

最多保留 120 条历史记录。

## 监控平台

后台页面：

```text
/admin?token=YOUR_ADMIN_TOKEN
```

统计接口：

```text
GET /api/admin/stats?token=YOUR_ADMIN_TOKEN
GET /api/admin/stats?token=YOUR_ADMIN_TOKEN&player=玩家名
```

监控内容：

- 总对局、胜率、平均得分、今日对局。
- AI 接口、AI 模型、统计存储、后台令牌状态。
- 角色总数、作品分类、各难度角色池数量。
- 玩家数据排行。
- 近 14 日对局趋势。
- 难度表现。
- 被猜角色排行。
- 作品表现。
- 最近对局明细。

统计数据来源：

- 本地开发：`.data/game-stats.json`
- Netlify 线上：Netlify Blobs

写入时机：

- 玩家猜对。
- 玩家放弃。
- 玩家用完提问次数。

玩家主动退出游戏页不会写入对局记录。

## 主要目录

```text
app/
  page.tsx                    # 主界面、猜角色、图鉴、历史、聊天室
  globals.css                 # 全局样式
  layout.tsx                  # 根布局和 metadata
  admin/
    page.tsx                  # 监控平台页面
    admin.module.css          # 监控平台样式
  api/
    chat/route.ts             # 猜角色 API 和 AI 调用
    role-chat/route.ts        # 聊天室 AI 接口
    admin/stats/route.ts      # 监控平台统计 API

lib/
  characters.ts               # 角色库、作品分类、难度配置、提示词、角色介绍
  gameSession.ts              # 加密 cookie 会话
  gameStats.ts                # 游戏结果统计存储

docs/
  all-sources.md              # 全部作品名单
  missing-character-descriptions.md

public/
  generated/anime-stage-bg.png
```

## 部署

项目已包含 `netlify.toml`：

```toml
[build]
  command = "npm run build"
  publish = ".next"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

部署前需要在 Netlify 环境变量中配置：

```text
AI_API_KEY
AI_API_BASE_URL
AI_MODEL
GAME_SECRET
ADMIN_TOKEN
```

本地验证：

```bash
npm run lint
npm run build
```
