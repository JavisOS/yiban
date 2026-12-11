# 译伴 · Yiban

译伴是一个面向 AI 对话的中英双向翻译工具。把 AI 的英文回复粘贴进来读中文，再把你的中文回复译成英文，复制回原对话。

- 原文与译文一起保存，支持对话分类、重命名、删除和导出 Markdown。
- 支持 Markdown 排版和代码块。按 Enter 翻译，按 Shift + Enter 换行。已经写好的英文可以直接存档。
- 可用桌面版 Chrome 的内置翻译，也可以使用自己的 API。支持 OpenAI、Anthropic、DeepSeek、Gemini 及兼容 OpenAI 或 Anthropic 的中转服务。

## macOS 独立应用

Claude译伴使用 SwiftUI、WebKit 和 Apple 翻译，支持中英互译、英文直存、Markdown 导出、五种外观、字号调整和可收起的侧栏。运行需要 Apple 芯片和 macOS 15 或更高版本。首次使用系统翻译时，按提示下载中英文语言包。

在装有 Xcode 命令行工具（macOS 15 或更新的 SDK）和 Node.js 22+ 的 Mac 上，从仓库根目录运行以下命令构建本机安装包。

```sh
bash macos/build.sh
```

打开 `dist/macos/` 中生成的 DMG，将应用拖进「应用程序」。安装包采用临时签名。界面字体优先使用本机 Claude 桌面版提供的字体，缺少时使用系统字体。

从 2.5 起，应用默认在后台检查更新。也可以在「Claude译伴」菜单手动检查或调整自动检查。找到新版本后，可在应用里安装。2.4 用户需先用 2.5 的 DMG 替换一次应用。

选择「API 翻译」并填写服务商、密钥和必要的中转地址后，可以读取该接口提供的模型列表并选择模型。也可直接输入服务商提供的模型 ID。

在 Mac 菜单栏选择「帮助 → Claude译伴使用帮助」，可以查看翻译快捷键、API 模型设置、对话导出和应用更新说明。应用左侧的「翻译与使用帮助」也能打开同一份帮助。

桌面版将聊天记录和偏好设置保存在本机，聊天文件位于 `~/Library/Application Support/Yiban Desktop/Chats.json`。网页版记录和桌面版记录分别保存。选择记住 API 密钥时，应用使用 macOS 钥匙串。API 翻译会把当条原文发送给配置的服务商。

### 发布应用内更新

构建时递增 `CFBundleVersion`。使用 Sparkle 2.10.1 工具和发布机钥匙串中的 `local.javisos.yiban.desktop.updates` 签名密钥生成更新清单。

```sh
bash macos/prepare-update.sh ./Sparkle-2.10.1 dist/macos/ClaudeYiban-2.5.1-macOS-arm64.zip ./update-assets
```

将 DMG、ZIP 和签名后的 `appcast.xml` 附加到对应版本的 GitHub Release。应用通过仓库最新 Release 读取更新清单。

## 本地运行网页版

需要 Node.js 22 或更新版本。

```sh
git clone https://github.com/JavisOS/yiban.git
cd yiban
npm start
```

在浏览器打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)。启动命令会先构建网页和后端，服务只监听本机。可用 `PORT=8080 npm start` 更换端口。单独构建可运行 `npm run build`，产物位于 `dist/`。

使用内置翻译时，桌面版 Chrome 可能会在首次使用时下载语言包。选择「API 翻译」时，请在翻译设置中填入自己的密钥和模型 ID。使用中转商还需填写它提供的 HTTPS 地址。

对话记录保存在当前浏览器，可按对话导出。选择「在此浏览器记住密钥」后，密钥加密存放在浏览器中，连续 30 天没有成功调用 API 会过期。API 翻译会把当条原文发给你配置的服务商。

## 许可

[MIT](LICENSE)。浏览器内置的第三方代码及其许可证见 [第三方许可声明](public/vendor/markdown-it.LICENSE.txt)。
