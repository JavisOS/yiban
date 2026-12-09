# 译伴 · Yiban

译伴是一个面向 AI 对话的中英双向翻译工具。把 AI 的英文回复粘贴进来读中文，再把你的中文回复译成英文，复制回原对话。

- 原文与译文一起保存，支持对话分类、重命名、删除和导出 Markdown。
- 支持 Markdown 排版和代码块。按 Enter 翻译，按 Shift + Enter 换行。已经写好的英文可以直接存档。
- 可用桌面版 Chrome 的内置翻译，也可以使用自己的 API。支持 OpenAI、Anthropic、DeepSeek、Gemini 及兼容 OpenAI 或 Anthropic 的中转服务。

## 本地运行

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
