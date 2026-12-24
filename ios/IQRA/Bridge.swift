import UIKit
import WebKit

/**
 * What the website can ask the app to do natively, through
 * `window.webkit.messageHandlers.iqra.postMessage({ action, ... })`, which returns
 * a promise (artifacts/iqra-assistant/src/lib/ios-app.ts). Only pages on iqra.live
 * may use it.
 *
 * - `appleSignIn` → `{ idToken, name? }`
 * - `googleSignIn { clientId }` → `{ idToken }`
 * - `products { productIds }` → `[{ id, displayPrice }]`
 * - `purchase { productId, accountToken }` → `{ status: "purchased", signedTransaction, transactionId }` or `{ status: "pending" | "cancelled" }`
 * - `unfinished` → `[{ signedTransaction, transactionId }]`
 * - `finish { transactionId }` → `true`
 *
 * A failure rejects the promise with a message; "cancelled" means the person closed the sheet.
 */
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "iqra"
    static let cancelled = "cancelled"

    weak var webView: WKWebView?
    private let appleSignIn = AppleSignIn()
    private let googleSignIn = GoogleSignIn()

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "https", Site.hosts.contains(origin.host.lowercased()) else {
            return replyHandler(nil, "Not allowed.")
        }
        guard let body = message.body as? [String: Any], let action = body["action"] as? String else {
            return replyHandler(nil, "Unknown request.")
        }
        Task { @MainActor in
            do {
                replyHandler(try await self.handle(action, body), nil)
            } catch BridgeError.cancelled {
                replyHandler(nil, Bridge.cancelled)
            } catch let BridgeError.failed(reason) {
                replyHandler(nil, reason)
            } catch {
                replyHandler(nil, error.localizedDescription)
            }
        }
    }

    @MainActor
    private func handle(_ action: String, _ body: [String: Any]) async throws -> Any {
        switch action {
        case "appleSignIn":
            return try await appleSignIn.signIn(anchor: try window())
        case "googleSignIn":
            guard let clientId = body["clientId"] as? String else { throw BridgeError.failed("Google sign-in is not set up.") }
            return try await googleSignIn.signIn(clientId: clientId, anchor: try window())
        case "products":
            let ids = (body["productIds"] as? [String]) ?? []
            return try await Store.shared.products(ids)
        case "purchase":
            guard let productId = body["productId"] as? String,
                  let token = (body["accountToken"] as? String).flatMap(UUID.init(uuidString:)) else {
                throw BridgeError.failed("Please sign in again, then buy.")
            }
            guard let scene = webView?.window?.windowScene else { throw BridgeError.failed("Please try again.") }
            return try await Store.shared.purchase(productId, accountToken: token, scene: scene)
        case "unfinished":
            return await Store.shared.unfinished()
        case "finish":
            guard let id = (body["transactionId"] as? String).flatMap(UInt64.init) else { throw BridgeError.failed("Unknown purchase.") }
            await Store.shared.finish(id)
            return true
        default:
            throw BridgeError.failed("Unknown request.")
        }
    }

    @MainActor
    private func window() throws -> UIWindow {
        guard let window = webView?.window else { throw BridgeError.failed("Please try again.") }
        return window
    }
}

enum BridgeError: Error {
    case cancelled
    case failed(String)
}
