import AppKit
import WebKit

// Standalone macOS window. Only the bundled local game gets autoplay.
@MainActor final class GameWindow: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    private var window: NSWindow!
    private let game = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("KARDS.html")

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        if #available(macOS 12.3, *) { config.preferences.isElementFullscreenEnabled = true }
        let view = WKWebView(frame: .zero, configuration: config)
        view.uiDelegate = self
        view.navigationDelegate = self
        let screen = NSScreen.main?.visibleFrame.size ?? CGSize(width: 1280, height: 800)
        let frame = NSRect(x: 0, y: 0, width: min(1600,screen.width*0.93), height: min(1050,screen.height*0.90))
        window = NSWindow(contentRect: frame, styleMask: [.titled,.closable,.miniaturizable,.resizable], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.title = "KARDS · 1939"
        window.minSize = NSSize(width: 760, height: 500)
        window.contentView = view
        let bar = NSMenu()
        let appMenu = NSMenu()
        bar.addItem(withTitle: "KARDS", action: nil, keyEquivalent: "").submenu = appMenu
        appMenu.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        appMenu.addItem(withTitle: "退出 KARDS", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = NSMenu(title:"编辑")
        bar.addItem(withTitle:"编辑",action:nil,keyEquivalent:"").submenu = edit
        for (label, action, key) in [("全选","selectAll:","a"),("复制","copy:","c"),("粘贴","paste:","v"),("剪切","cut:","x")] {
            edit.addItem(withTitle: label, action: Selector(action), keyEquivalent: key)
        }
        NSApp.mainMenu = bar
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        guard FileManager.default.fileExists(atPath: game.path) else {
            let alert = NSAlert()
            alert.messageText = "请把 KARDS.app 和 KARDS.html 放在同一个游戏目录中"
            alert.runModal()
            NSApp.terminate(nil)
            return
        }
        view.loadFileURL(game, allowingReadAccessTo: game.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.standardizedFileURL == game.standardizedFileURL ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}
@main struct GameApp {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = GameWindow()
        app.delegate = delegate
        app.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { app.run() }
    }
}
