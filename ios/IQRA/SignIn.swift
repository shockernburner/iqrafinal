import AuthenticationServices
import CryptoKit
import UIKit

/**
 * Native Sign in with Apple. The identity token's audience is the app's bundle ID,
 * which the server accepts (artifacts/api-server/src/routes/auth.ts).
 */
@MainActor
final class AppleSignIn: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var continuation: CheckedContinuation<[String: String], Error>?
    private var anchor: UIWindow?

    func signIn(anchor: UIWindow) async throws -> [String: String] {
        if continuation != nil { throw BridgeError.failed("Sign in with Apple is already open.") }
        self.anchor = anchor
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            controller.performRequests()
        }
    }

    nonisolated func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        MainActor.assumeIsolated { anchor ?? ASPresentationAnchor() }
    }

    nonisolated func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        MainActor.assumeIsolated {
            guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
                  let tokenData = credential.identityToken,
                  let idToken = String(data: tokenData, encoding: .utf8) else {
                return finish(.failure(BridgeError.failed("Apple did not send a sign-in token. Please try again.")))
            }
            var result = ["idToken": idToken]
            // Apple shares the name only the first time someone signs in to IQRA.
            if let name = credential.fullName {
                let formatted = PersonNameComponentsFormatter().string(from: name).trimmingCharacters(in: .whitespaces)
                if !formatted.isEmpty { result["name"] = formatted }
            }
            finish(.success(result))
        }
    }

    nonisolated func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        MainActor.assumeIsolated {
            if let error = error as? ASAuthorizationError, error.code == .canceled {
                return finish(.failure(BridgeError.cancelled))
            }
            finish(.failure(BridgeError.failed("Sign in with Apple did not complete. Please try again.")))
        }
    }

    private func finish(_ result: Result<[String: String], Error>) {
        continuation?.resume(with: result)
        continuation = nil
        anchor = nil
    }
}

/**
 * Native Google sign-in. Google blocks its sign-in page inside web views, so it
 * opens in a secure system browser sheet (ASWebAuthenticationSession) with the
 * OAuth 2.0 code flow and PKCE, using IQRA's iOS OAuth client (no secret). The ID
 * token's audience is that client ID, which the server accepts (GOOGLE_IOS_CLIENT_ID).
 */
@MainActor
final class GoogleSignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    private var session: ASWebAuthenticationSession?
    private var anchor: UIWindow?

    /** An iOS client ID, for example 1234-abcd.apps.googleusercontent.com. */
    private static let clientIdPattern = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/

    func signIn(clientId: String, anchor: UIWindow) async throws -> [String: String] {
        guard clientId.wholeMatch(of: Self.clientIdPattern) != nil else { throw BridgeError.failed("Google sign-in is not set up.") }
        if session != nil { throw BridgeError.failed("Google sign-in is already open.") }

        // Google's redirect for iOS clients: the client ID reversed, as a URL scheme.
        let scheme = "com.googleusercontent.apps." + clientId.replacingOccurrences(of: ".apps.googleusercontent.com", with: "")
        let redirectURI = "\(scheme):/oauth2redirect"
        let verifier = Self.randomString()
        let state = Self.randomString()
        let challenge = Self.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))

        var components = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")!
        components.queryItems = [
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email profile"),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "prompt", value: "select_account"),
        ]

        self.anchor = anchor
        let callback: URL = try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: components.url!, callbackURLScheme: scheme) { url, error in
                if let url {
                    continuation.resume(returning: url)
                } else if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    continuation.resume(throwing: BridgeError.cancelled)
                } else {
                    continuation.resume(throwing: BridgeError.failed("Google sign-in did not complete. Please try again."))
                }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                continuation.resume(throwing: BridgeError.failed("Google sign-in could not open. Please try again."))
            }
        }
        session = nil
        self.anchor = nil

        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        guard items.first(where: { $0.name == "state" })?.value == state,
              let code = items.first(where: { $0.name == "code" })?.value else {
            if items.first(where: { $0.name == "error" })?.value == "access_denied" { throw BridgeError.cancelled }
            throw BridgeError.failed("Google sign-in did not complete. Please try again.")
        }
        return ["idToken": try await Self.exchange(code: code, clientId: clientId, redirectURI: redirectURI, verifier: verifier)]
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { anchor ?? ASPresentationAnchor() }
    }

    /** Swaps the one-time code for Google's ID token. */
    private static func exchange(code: String, clientId: String, redirectURI: String, verifier: String) async throws -> String {
        var request = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var form = URLComponents()
        form.queryItems = [
            URLQueryItem(name: "code", value: code),
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: redirectURI),
            URLQueryItem(name: "code_verifier", value: verifier),
            URLQueryItem(name: "grant_type", value: "authorization_code"),
        ]
        // URLComponents leaves "+" alone, which a form body would read as a space.
        request.httpBody = form.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw BridgeError.failed("Could not reach Google. Please check your connection and try again.")
        }
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let idToken = json["id_token"] as? String else {
            throw BridgeError.failed("Google sign-in did not complete. Please try again.")
        }
        return idToken
    }

    private static func randomString() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return base64URL(Data(bytes))
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
