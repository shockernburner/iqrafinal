import UIKit

/** The website the app shows, and which addresses belong to it. */
enum Site {
    static let home = URL(string: "https://iqra.live/")!

    /** Pages on these hosts open inside the app; everything else opens in Safari. */
    static let hosts: Set<String> = ["iqra.live", "www.iqra.live"]

    static func isOwn(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return hosts.contains(host)
    }

    /** "IQRAiOS/1.0.0": added to the user agent, so the website knows it is inside the app (src/lib/ios-app.ts). */
    static var userAgentMarker: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1"
        return "IQRAiOS/\(version)"
    }

    /** The website's sand background (brand/README.md), behind the status bar and the home indicator. */
    static let background = UIColor(red: 0xF5 / 255, green: 0xED / 255, blue: 0xE2 / 255, alpha: 1)
    static let ink = UIColor(red: 0x33 / 255, green: 0x24 / 255, blue: 0x1C / 255, alpha: 1)
    static let inkMuted = UIColor(red: 0x6B / 255, green: 0x58 / 255, blue: 0x4B / 255, alpha: 1)
    static let terracotta = UIColor(red: 0xA9 / 255, green: 0x47 / 255, blue: 0x2A / 255, alpha: 1)
}
