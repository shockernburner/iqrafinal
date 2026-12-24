import SafariServices
import UIKit
import WebKit

/**
 * Shows iqra.live full screen. Pages on iqra.live stay in the app; any other link
 * opens in Safari's in-app sheet, and mail links open Mail. The page talks to the
 * native code (purchases, sign-in) through `Bridge`.
 */
final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private let bridge = Bridge()
    private let splash = SplashView()
    private let offline = OfflineView()
    private var loadedOnce = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Site.background

        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "Mobile/15E148 Safari/604.1 \(Site.userAgentMarker)"
        configuration.allowsInlineMediaPlayback = true
        // IQRA reads its answers aloud in a voice call without another tap.
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: Bridge.name)

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = Site.background
        webView.scrollView.backgroundColor = Site.background
        #if DEBUG
        webView.isInspectable = true
        #endif
        bridge.webView = webView

        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        // The page starts below the status bar. At the bottom it runs to the screen's edge, and
        // the web view keeps its content clear of the home indicator, as Safari does.
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        for overlay in [splash, offline] as [UIView] {
            overlay.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(overlay)
            NSLayoutConstraint.activate([
                overlay.topAnchor.constraint(equalTo: view.topAnchor),
                overlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                overlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                overlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            ])
        }
        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.retry() }

        webView.load(URLRequest(url: Site.home))
    }

    private func retry() {
        offline.isHidden = true
        if webView.url == nil || !loadedOnce {
            splash.isHidden = false
            webView.load(URLRequest(url: Site.home))
        } else {
            webView.reload()
        }
    }

    private func showOffline() {
        splash.isHidden = true
        offline.isHidden = false
    }

    fileprivate func openOutside(_ url: URL) {
        if url.scheme == "http" || url.scheme == "https" {
            let safari = SFSafariViewController(url: url)
            safari.preferredControlTintColor = Site.terracotta
            present(safari, animated: true)
        } else if ["mailto", "tel", "sms"].contains(url.scheme?.lowercased() ?? "") {
            UIApplication.shared.open(url)
        }
    }
}

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        // Frames inside a page (such as an embedded video) load wherever they come from.
        if let frame = navigationAction.targetFrame, !frame.isMainFrame { return decisionHandler(.allow) }
        if Site.isOwn(url) || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
            return decisionHandler(.allow)
        }
        decisionHandler(.cancel)
        openOutside(url)
    }

    // The page has started to draw: take the splash away now, rather than waiting for every
    // image and font to finish loading.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        loadedOnce = true
        offline.isHidden = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.hideSplash() }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        hideSplash()
    }

    private func hideSplash() {
        guard !splash.isHidden, splash.alpha == 1 else { return }
        UIView.animate(withDuration: 0.2, animations: { self.splash.alpha = 0 }, completion: { _ in
            self.splash.isHidden = true
            self.splash.alpha = 1
        })
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    private func failed(_ error: Error) {
        let error = error as NSError
        // A link that was cancelled (for example opened in Safari instead) is not a failure.
        if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return }
        if error.domain == "WebKitErrorDomain" && error.code == 102 { return } // Frame load interrupted
        showOffline()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

extension WebViewController: WKUIDelegate {
    // Links with target="_blank" and window.open.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if Site.isOwn(url) { webView.load(URLRequest(url: url)) } else { openOutside(url) }
        }
        return nil
    }

    // The microphone, for voice calls on iqra.live only. iOS still asks the person the first time.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let own = frame.isMainFrame && origin.protocol == "https" && Site.hosts.contains(origin.host.lowercased())
        decisionHandler(own && type == .microphone ? .grant : .deny)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
        present(alert, animated: true)
    }
}

/** The lantern on sand, while the first page loads (the same as the launch screen). */
private final class SplashView: UIView {
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = Site.background
        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        logo.translatesAutoresizingMaskIntoConstraints = false
        let spinner = UIActivityIndicatorView(style: .medium)
        spinner.color = Site.inkMuted
        spinner.startAnimating()
        spinner.translatesAutoresizingMaskIntoConstraints = false
        addSubview(logo)
        addSubview(spinner)
        NSLayoutConstraint.activate([
            logo.centerXAnchor.constraint(equalTo: centerXAnchor),
            logo.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor),
            spinner.centerXAnchor.constraint(equalTo: centerXAnchor),
            spinner.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 32),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}

/** Shown when iqra.live can't be reached, with a button to try again. */
private final class OfflineView: UIView {
    var onRetry: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = Site.background

        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        let title = UILabel()
        title.text = "You're offline"
        title.font = UIFont(name: "Georgia", size: 24) ?? .preferredFont(forTextStyle: .title2)
        title.textColor = Site.ink
        let message = UILabel()
        message.text = "IQRA needs an internet connection to answer. Check your connection and try again."
        message.font = .preferredFont(forTextStyle: .body)
        message.adjustsFontForContentSizeCategory = true
        message.textColor = Site.inkMuted
        message.numberOfLines = 0
        message.textAlignment = .center

        var buttonConfig = UIButton.Configuration.filled()
        buttonConfig.title = "Try again"
        buttonConfig.baseBackgroundColor = Site.terracotta
        buttonConfig.baseForegroundColor = .white
        buttonConfig.cornerStyle = .large
        buttonConfig.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 28, bottom: 12, trailing: 28)
        let button = UIButton(configuration: buttonConfig, primaryAction: UIAction { [weak self] _ in self?.onRetry?() })

        let stack = UIStackView(arrangedSubviews: [logo, title, message, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.setCustomSpacing(28, after: logo)
        stack.setCustomSpacing(28, after: message)
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -32),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}
