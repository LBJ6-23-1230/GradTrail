# 研径 GradTrail

研径把考研复习按天组织起来。首页显示下一项计划和当天剩余用时，右侧可直接打卡、计时、读课件或记笔记。复习结束后，在日历中回看当天的学习成果和各科投入。

GradTrail is a local study planner for China's postgraduate entrance exam. Track focus sessions by subject, keep a daily journal with attachments, and review notes alongside course materials. Connect your own model to ask questions, summarize readings, and generate quizzes.

[研习室](docs/kaoyan.png) · [手机布局](docs/center-mobile.png) · [专注场景](docs/focus-rain.png) · [使用手册](docs/kaoyan.md)

![研径首页，展示当天任务、备考工具和学习概览](docs/home.png)

## 快速启动 / Quick start

需要 **Node.js 24+** 和 npm。在终端依次执行以下命令。

Install **Node.js 24+** with npm, then run these commands in a terminal.

```sh
git clone https://github.com/LBJ6-23-1230/GradTrail.git
cd GradTrail
npm ci
npm run build
npm start
```

打开 [GradTrail 本机首页](http://127.0.0.1:4374/)，输入用户名和密码，点击「注册并登录」。按 `Ctrl+C` 停止服务。Windows 也可以在项目根目录双击 `启动研径.cmd`。

Open [localhost on port 4374](http://127.0.0.1:4374/) and create a local account with a username and password. Registration signs you in immediately. The interface is in Chinese. On an existing installation, the first account inherits the original study records. Stop the app before backing up the entire `data/` directory.

The timer, calendar, journal, and notes work without a model API key. Model features use a compatible endpoint that you configure. Check which material will be shared before sending a request.

## 研习室 / Study workspace

![研习室的打卡、专注计时和月历](docs/kaoyan.png)

## 开始备考

1. 在研习室的学习设置中填写考试日期、学习项目和每日目标。开始或结束学习时都可以打卡，打卡和计时分开记录。
2. 打开专注计时，选择正计时或倒计时。雪山晨光、月下静湖、雨天自习室、晨光森林、日落海边均可预览和切换，环境声默认关闭。也能按模板导入其他软件导出的时长，跨午夜按本地日期拆分。
3. 为每门课创建知识库，上传可提取文字的课件或粘贴正文。先核对原文，再提问、总结、出题，选中回答摘录到侧栏笔记。扫描件需要自行提供文字。
4. 用每天的漂流瓶收好图片、文件与心得，在日历里按日期回看。语音识别须先校对，再插入编辑器。
5. 从自测库回看题目和解析。在学情报告中结合近期用时和自测结果调整复习安排。

[操作手册、导入格式和使用限制](docs/kaoyan.md) · [雨天自习室](docs/focus-rain.png) · [知识库与笔记](docs/knowledge.png)

## 登录与个人中心

- 首次打开时注册本机账号。用户名支持 3–32 位中英文、数字、下划线、点或短横线，英文字母忽略大小写。密码为 8–128 位。研径和语径分别注册，各自登录。
- 输入用户名和密码，点击「注册并登录」即可进入首页。账号写入本机 SQLite 数据库。旧版单人档案自动归首个注册账号，其余账号从空白档案开始。已有账号直接登录即可。
- 点击首页右上角的头像打开[个人中心](docs/profile.png)。可修改昵称、头像颜色、个人学习目标和密码，查看学习天数与近七天时长。个人目标用作提醒，计时和备考计划仍按「学习设置」计算。
- 登录有效期为七天。修改密码会退出其他会话。共用电脑请点「退出登录」再交给下一位使用者。当前版本仅支持本机账号。浏览器草稿按账号保存，数据库和本地浏览器存储未加密。
- 备份时关闭程序，复制完整数据目录，包括 accounts.sqlite、首个账号使用的原模块目录，以及后续账号使用的 users 目录。账号凭据和登录会话随数据库一并备份。

## 数据与迁移

默认存储在项目的 data 目录。关闭程序后备份整个目录。升级时把备份复制到新解压的程序目录中，保留旧版直到确认数据可读。不要将 .env 或个人数据上传至代码仓库。

先关闭新旧服务，在新项目根目录运行以下命令。把路径换成旧版的实际 data 目录。

```powershell
node scripts/migrate.ts "D:\Pace-Center\data"
```

仅复制考研档案及其中的课件、附件、计时、笔记和会话。脚本只读打开原库，先校验再备份，已有同名数据库将跳过。它不会合并两个档案，也不会复制旧版密钥、浏览器草稿或场景偏好。若新项目已启动又希望迁移，可在 .env 中指定全新的 YANYU_DATA 目录并重启前执行迁移。两款软件不要共用数据目录。

## 可选配置

将 .env.example 复制为 .env，修改后重启。YANYU_PORT 控制端口，YANYU_DATA 控制数据目录。服务默认只监听 127.0.0.1。语音识别取决于浏览器、麦克风权限与语音服务，部分浏览器可能联网处理音频。

LLM_BASE_URL、LLM_MODEL、LLM_API_KEY 对应 Chat Completions 兼容服务的基础地址、模型标识和密钥。远程服务使用 HTTPS，本机回环地址可使用 HTTP。优先使用 KY_BASE_URL、KY_MODEL、KY_API_KEY。也可以在研习室中配置临时模型，具体授权范围见操作手册。模型回复需核实，注意课件、作答与对话隐私。

## 开发与打包 / Development

`npm test` 运行自动化测试。`npm run verify` 还会重新构建并运行浏览器测试。Windows 如需改用 Chrome，可在 PowerShell 中先执行 `$env:PACE_BROWSER='chrome'`。

Windows 默认使用 Edge 进行浏览器测试。其他平台先运行 `npx playwright install chromium`。执行 `python -X utf8 scripts/package.py` 生成源码包和运行包，打包脚本只收录指定目录并排除个人档案。

前端使用 React、TypeScript 与 Vite。Node.js 提供本地服务，SQLite 存储档案。src 是首页，server 负责路由和访问控制，modules 存放具体学习功能，shared/contract.ts 定义扩展接口。保留部分旧版内部标识和 X-Pace 请求头以兼容已有模块。

本地打包后会生成 `GradTrail-source.zip` 和 `GradTrail-local.zip`。解压运行包后，用 Node.js 24+ 执行 `node server/index.ts` 即可，无需重新安装依赖。

## 相关项目与许可 / Related project and license

[语径 FluencyTrail](https://github.com/LBJ6-23-1230/FluencyTrail) · [MIT License](LICENSE) · [第三方声明 / Third-party notices](THIRD-PARTY-NOTICES.txt)

两款应用分别安装和注册，请为它们保留独立的数据目录。The two apps use separate accounts and data directories.
