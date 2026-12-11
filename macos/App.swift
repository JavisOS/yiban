import SwiftUI
import WebKit
import Translation
import Security
import UniformTypeIdentifiers

typealias Reply = (Any?, String?) -> Void

struct Job: Identifiable {
    let id: String
    let source: Locale.Language
    let target: Locale.Language
    let lines: [String]
    let reply: Reply
}

@main
struct TranslatorApp: App {
    @StateObject var bridge = Desktop()
    @StateObject private var updates = DesktopUpdates()
    var body: some Scene {
        Window("Claude译伴", id: "main") {
            WebPanel(bridge: bridge)
                .frame(minWidth: 760, minHeight: 560)
                .background {
                    if let job = bridge.jobs.first {
                        Color.clear
                            .translationTask(source: job.source, target: job.target) { session in
                                do {
                                    let requests = job.lines.map { TranslationSession.Request(sourceText: $0) }
                                    let answers = try await session.translations(from: requests)
                                    let texts = answers.map(\.targetText)
                                    guard texts.count == job.lines.count,
                                          texts.allSatisfy({ !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty })
                                    else { throw CocoaError(.fileReadUnknown) }
                                    bridge.finish(job.id, texts, nil)
                                } catch {
                                    bridge.finish(job.id, nil, "系统翻译未完成。请检查中英文语言包或稍后重试。")
                                }
                            }
                            .id(job.id)
                    }
                }
                .toolbar {
                    ToolbarItem(placement: .navigation) {
                        Button { bridge.sidebarHidden.toggle() } label: {
                            Label(bridge.sidebarHidden ? "显示侧栏" : "隐藏侧栏", systemImage:"sidebar.left")
                        }
                        .help(bridge.sidebarHidden ? "显示侧栏 (⌃⌘S)" : "隐藏侧栏 (⌃⌘S)")
                    }
                }
                .preferredColorScheme(bridge.theme == "system" ? nil : bridge.theme == "dark" ? .dark : .light)
                .onAppear { NSApp.activate(ignoringOtherApps: true) }
        }
        .windowToolbarStyle(.unifiedCompact)
        .defaultSize(width: 1140, height: 780)
        .windowResizability(.contentMinSize)
        .commands {
            CommandGroup(after: .appInfo) {
                Button("检查更新…", action: updates.check)
                    .disabled(!updates.canCheck)
                Toggle("自动检查更新", isOn: Binding(
                    get: { updates.automaticallyChecks }, set: updates.setAutomaticChecks
                ))
            }
            CommandGroup(replacing: .newItem) {
                Button("新建对话") { bridge.click("new-chat") }.keyboardShortcut("n")
                Button("导出对话…") { bridge.click("export-chat") }.keyboardShortcut("e", modifiers:[.command,.shift])
            }
            CommandGroup(replacing: .appSettings) {
                Button("翻译设置…") { bridge.click("translation-settings") }.keyboardShortcut(",")
            }
            CommandMenu("外观") {
                Button(bridge.sidebarHidden ? "显示侧栏" : "隐藏侧栏") { bridge.sidebarHidden.toggle() }
                    .keyboardShortcut("s",modifiers:[.command,.control])
                Divider()
                Picker("配色", selection: $bridge.theme) {
                    Text("经典橙").tag("classic")
                    Text("原版蓝").tag("blue")
                    Text("白色").tag("white")
                    Text("暗色").tag("dark")
                    Text("跟随系统").tag("system")
                }.pickerStyle(.inline)
                Divider()
                Button("字体大小…") { bridge.click("open-type") }
                Button("放大正文") { bridge.adjustSize(1) }.keyboardShortcut("+", modifiers:.command)
                Button("缩小正文") { bridge.adjustSize(-1) }.keyboardShortcut("-", modifiers:.command)
                Button("默认正文字号") { bridge.adjustSize(0) }.keyboardShortcut("0", modifiers:.command)
            }
            CommandGroup(replacing: .help) {
                Button("Claude译伴使用帮助") { bridge.click("engine-help") }
            }
        }
    }
}

struct WebPanel: NSViewRepresentable {
    let bridge: Desktop
    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "desktop")
        installLocalFonts(in: config.userContentController)
        let view = WKWebView(frame: .zero, configuration: config)
        bridge.web = view
        view.uiDelegate = bridge
        view.navigationDelegate = bridge
        view.loadFileURL(bridge.page, allowingReadAccessTo: bridge.page.deletingLastPathComponent())
        return view
    }
    // Read optional local fonts into this WebKit process only.
    private func installLocalFonts(in controller: WKUserContentController) {
        let folder = URL(fileURLWithPath: "/Applications/Claude.app/Contents/Resources/fonts")
        guard let files = try? FileManager.default.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil) else { return }
        for family in ["Sans", "Serif"] {
            guard let url = files.first(where: { $0.lastPathComponent.hasPrefix("Anthropic" + family + "-Romans-Variable-") && $0.pathExtension == "ttf" }),
                  let bytes = try? Data(contentsOf:url), bytes.count < 4_000_000 else { continue }
            let source = """
            (() => {
                const data = Uint8Array.from(atob("\(bytes.base64EncodedString())"), c => c.charCodeAt(0));
                const face = new FontFace("Local \(family)", data, {weight:"100 900"});
                document.fonts.add(face);
                face.load().catch(() => document.fonts.delete(face));
            })();
            """
            controller.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
    }
    func updateNSView(_ view: WKWebView, context: Context) {}
}

final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct APISecret: Codable {
    let id: String
    let scope: String
    let apiKey: String
    var expiresAt: Double
    static var now: Double { Date().timeIntervalSince1970 * 1000 }
    static var expiration: Double { floor(now) + 30 * 86400000 }
    static var query: [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"local.javisos.yiban.desktop",
         kSecAttrAccount as String:"Claude译伴 API"]
    }
    static func clear() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw CocoaError(.fileWriteNoPermission) }
    }
    static func load() throws -> APISecret? {
        var find = query
        find[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(find as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw CocoaError(.fileReadNoPermission) }
        let item = try JSONDecoder().decode(APISecret.self, from: data)
        if item.expiresAt <= now { try clear(); return nil }
        return item
    }
    func store() throws {
        let values = [kSecValueData as String:try JSONEncoder().encode(self)]
        var status = SecItemUpdate(Self.query as CFDictionary, values as CFDictionary)
        if status == errSecItemNotFound {
            status = SecItemAdd(Self.query.merging(values) { _, new in new } as CFDictionary, nil)
        }
        guard status == errSecSuccess else { throw CocoaError(.fileWriteNoPermission) }
    }
    var result: [String:Any] { ["id":id,"apiKey":apiKey,"expiresAt":expiresAt] }
}

@MainActor
final class Desktop: NSObject, ObservableObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    static let themes = ["classic","blue","white","dark","system"]
    static let prefs = UserDefaults.standard
    @Published var sidebarHidden = Desktop.prefs.bool(forKey:"SidebarHidden") {
        didSet {
            Self.prefs.set(sidebarHidden,forKey:"SidebarHidden")
            web?.evaluateJavaScript("window.showSidebar?.(\(!sidebarHidden))")
        }
    }
    @Published var theme: String = Desktop.prefs.string(forKey:"Appearance") ?? "classic" {
        didSet {
            guard Self.themes.contains(theme) else { return }
            Self.prefs.set(theme,forKey:"Appearance")
            web?.evaluateJavaScript("window.applyTheme?.('\(theme)')")
        }
    }
    @Published var jobs: [Job] = []
    weak var web: WKWebView?
    let page = Bundle.main.resourceURL!.appendingPathComponent("UI/index.html")
    let network = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    var requests = [String:Task<Void,Never>]()
    var blocked = Set<String>()
    let files = ["yiban-chat-v1":"Chats.json", "yiban-translation-settings-v1":"Settings.json"]
    let root = URL.applicationSupportDirectory.appendingPathComponent("Yiban Desktop")

    func adjustSize(_ delta: Int) {
        web?.evaluateJavaScript("window.adjustReadingSize?.(\(delta))")
    }
    func click(_ id: String) {
        web?.evaluateJavaScript("document.getElementById('\(id)').click()")
    }
    func finish(_ id: String, _ value: Any?, _ error: String?) {
        guard let index = jobs.firstIndex(where: { $0.id == id }) else { return }
        jobs.remove(at:index).reply(value,error)
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let url = action.request.url
        if url?.absoluteString == page.absoluteString && action.targetFrame?.isMainFrame == true { decisionHandler(.allow); return }
        if action.navigationType == .linkActivated, let url, ["https","http","mailto"].contains(url.scheme ?? "") {
            NSWorkspace.shared.open(url)
        }
        decisionHandler(.cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        jobs.removeAll()
        for task in requests.values { task.cancel() }
        webView.reload()
    }

    // Synchronous saves let the final keystroke reach disk before the window closes.
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        guard frame.isMainFrame, frame.request.url?.absoluteString == page.absoluteString, let text = defaultText else { completionHandler(nil); return }
        if prompt == "sidebar" {
            let width = Self.prefs.object(forKey:"SidebarWidth") as? Int ?? 250
            completionHandler(#"{"width":\#(width),"hidden":\#(sidebarHidden)}"#)
            return
        }
        if prompt == "typeSize" {
            let size = Self.prefs.object(forKey:"ReadingSize") as? Int ?? 17
            let scale = Self.prefs.object(forKey:"InterfaceScale") as? Int ?? 100
            completionHandler("[\(size),\(scale)]")
            return
        }
        if prompt == "appearance" { completionHandler(theme); return }
        let reading = prompt == "load"
        let key = reading ? text : prompt
        guard let name = files[key], !blocked.contains(key) else { completionHandler(nil); return }
        let url = root.appendingPathComponent(name)
        do {
            try FileManager.default.createDirectory(at:root, withIntermediateDirectories:true, attributes:[.posixPermissions:0o700])
            if reading && !FileManager.default.fileExists(atPath:url.path) { completionHandler(nil); return }
            let bytes = reading ? try Data(contentsOf:url) : Data(text.utf8)
            guard let object = try JSONSerialization.jsonObject(with:bytes) as? [String:Any] else { throw CocoaError(.fileReadCorruptFile) }
            if key == "yiban-chat-v1" {
                guard let chats = object["chats"] as? [[String:Any]], !chats.isEmpty,
                      chats.allSatisfy({ $0["id"] is String && $0["messages"] is [Any] }) else { throw CocoaError(.fileReadCorruptFile) }
            }
            if reading { completionHandler(String(decoding:bytes,as:UTF8.self)); return }
            try bytes.write(to:url,options:.atomic)
            try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
            completionHandler("saved")
        } catch {
            if reading {
                blocked.insert(key)
                DispatchQueue.main.async {
                    let alert = NSAlert()
                    alert.messageText = "无法读取 \(name)，已暂停写入这个文件。"
                    alert.informativeText = "请检查本机文件和访问权限后重新启动。"
                    alert.runModal()
                }
            }
            completionHandler(nil)
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping Reply) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.absoluteString == page.absoluteString,
              let body = message.body as? [String:Any], let action = body["action"] as? String else {
            reply(nil,"无效请求"); return
        }
        let id = body["id"] as? String ?? ""
        let scope = body["scope"] as? String ?? ""
        let text = body["text"] as? String ?? ""
        do {
            switch action {
            case "sidebarWidth":
                guard let width = body["width"] as? Int, (190...420).contains(width) else { reply(nil,"侧栏宽度无效"); return }
                Self.prefs.set(width,forKey:"SidebarWidth")
                reply(true,nil)
            case "typeSize":
                guard let size = body["size"] as? Int, (14...26).contains(size),
                      let scale = body["scale"] as? Int, (85...125).contains(scale) else { reply(nil,"字号无效"); return }
                Self.prefs.set(size,forKey:"ReadingSize")
                Self.prefs.set(scale,forKey:"InterfaceScale")
                reply(true,nil)
            case "appearance":
                guard let value = body["value"] as? String, Self.themes.contains(value) else { reply(nil,"无效外观"); return }
                theme = value
                reply(true,nil)
            case "status", "translate":
                let forward = body["direction"] as? String == "en-zh"
                let source = Locale.Language(identifier: forward ? "en" : "zh-Hans")
                let target = Locale.Language(identifier: forward ? "zh-Hans" : "en")
                if action == "status" {
                    Task {
                        let status = await LanguageAvailability().status(from: source, to: target)
                        reply(status == .installed ? "available" : status == .supported ? "downloadable" : "unavailable",nil)
                    }
                } else if let lines = body["lines"] as? [String], !lines.isEmpty {
                    jobs.append(Job(id:id,source:source,target:target,lines:lines,reply:reply))
                } else { reply(nil,"缺少待译文字") }
            case "cancel":
                requests[id]?.cancel()
                finish(id,nil,"翻译已取消")
                reply(true,nil)
            case "copy":
                NSPasteboard.general.clearContents()
                reply(NSPasteboard.general.setString(text,forType:.string),nil)
            case "export":
                let panel = NSSavePanel()
                panel.allowedContentTypes = [UTType(filenameExtension:"md") ?? .plainText]
                panel.nameFieldStringValue = body["filename"] as? String ?? "对话.md"
                panel.begin { response in
                    guard response == .OK, let target = panel.url else { reply(false,nil); return }
                    do { try text.write(to:target,atomically:true,encoding:.utf8); reply(true,nil) }
                    catch { reply(nil,"导出失败") }
                }
            case "https":
                guard let raw = body["url"] as? String, let url = URL(string:raw),
                      url.scheme == "https", url.host != nil, url.user == nil, url.password == nil,
                      url.port == nil || url.port == 443, let method = body["method"] as? String,
                      ["GET","POST"].contains(method) else { reply(nil,"地址无效"); return }
                var request = URLRequest(url:url,timeoutInterval:50)
                request.httpMethod = method
                request.allHTTPHeaderFields = body["headers"] as? [String:String]
                if method == "POST" { request.httpBody = (body["body"] as? String)?.data(using:.utf8) }
                requests[id] = Task {
                    defer { requests[id] = nil }
                    do {
                        let (data,response) = try await network.data(for:request)
                        guard let response = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
                        reply(["status":response.statusCode,"body":String(decoding:data,as:UTF8.self)],nil)
                    } catch { reply(nil,"连接 API 失败") }
                }
            case "saveKey":
                guard let secret = body["apiKey"] as? String, !scope.isEmpty else { reply(nil,"缺少密钥"); return }
                let item = APISecret(id:UUID().uuidString,scope:scope,apiKey:secret,expiresAt:APISecret.expiration)
                try item.store()
                reply(item.result,nil)
            case "loadKey","refreshKey":
                guard var item = try APISecret.load(), item.scope == scope else { reply(NSNull(),nil); return }
                if action == "loadKey" { reply(item.result,nil); return }
                guard item.id == id else { reply(NSNull(),nil); return }
                item.expiresAt = APISecret.expiration
                try item.store()
                reply(item.expiresAt,nil)
            case "clearKey": try APISecret.clear(); reply(true,nil)
            default: reply(nil,"未知操作")
            }
        } catch { reply(nil,"钥匙串操作失败") }
    }
}
