import XCTest

/**
 * Takes the App Store screenshots from the real app and the live site. Run on each
 * screenshot size's simulator, then export the attachments (see ios/README.md):
 *
 *     xcodebuild test -project IQRA.xcodeproj -scheme IQRA -destination 'platform=iOS Simulator,name=iPhone 18 Pro Max' -resultBundlePath shots.xcresult
 *     xcrun xcresulttool export attachments --path shots.xcresult --output-path shots
 *
 * It asks one free visitor question, so the simulator needs a visitor question left.
 */
final class StoreScreenshots: XCTestCase {
    private var app: XCUIApplication!

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launch()
    }

    func testStoreScreenshots() {
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 90), "The web view did not appear")
        XCTAssertTrue(text(containing: "principled decisions", in: web).waitForExistence(timeout: 90), "The home page did not load")
        closeInstallPrompt(in: web)
        settle()
        snap("01-home")

        let ask = web.buttons["Ask IQRA about this"]
        XCTAssertTrue(ask.waitForExistence(timeout: 30))
        scroll(ask, toY: 560)
        settle()
        snap("02-ask")

        ask.tap()
        let report = web.buttons["Report this answer"]
        XCTAssertTrue(report.waitForExistence(timeout: 240), "No answer arrived")
        settle(4)
        let question = text(containing: "My bank offers a Shariah Visa card", in: web, last: true)
        scroll(question, toY: 140)
        settle()
        snap("03-answer")

        drag(by: 620)
        settle()
        snap("04-answer-more")
    }

    // MARK: - Helpers

    private func text(containing value: String, in web: XCUIElement, last: Bool = false) -> XCUIElement {
        let query = web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", value))
        return last ? query.element(boundBy: max(query.count - 1, 0)) : query.firstMatch
    }

    /** The website's "Install IQRA" banner, which the app hides once the new site is live. */
    private func closeInstallPrompt(in web: XCUIElement) {
        let close = web.buttons["Dismiss install prompt"]
        if close.waitForExistence(timeout: 8) { close.tap() }
    }

    /** Drags the page until `element`'s top is `y` points from the top of the screen. */
    private func scroll(_ element: XCUIElement, toY y: CGFloat) {
        for _ in 0..<15 {
            let delta = element.frame.minY - y
            if abs(delta) < 24 { return }
            drag(by: max(min(delta, 450), -450))
        }
    }

    /** Moves the page up by `distance` points (down if negative), without momentum. */
    private func drag(by distance: CGFloat) {
        let window = app.windows.firstMatch
        let start = window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: distance > 0 ? 0.75 : 0.3))
        let end = start.withOffset(CGVector(dx: 0, dy: -distance))
        start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.5)
    }

    private func settle(_ seconds: UInt32 = 2) {
        sleep(seconds)
    }

    private func snap(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
