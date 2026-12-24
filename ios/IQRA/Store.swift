import StoreKit
import UIKit

/**
 * IQRA's packs on the App Store (StoreKit 2). Every pack is a Consumable whose
 * product ID is the server's (pack20, attach20, voice30, ...).
 *
 * A transaction is finished only after the server has added its credits, so a
 * purchase is never lost: until then StoreKit keeps it in `Transaction.unfinished`,
 * and the website sends it again the next time Prices opens.
 */
@MainActor
final class Store {
    static let shared = Store()

    private var updates: Task<Void, Never>?
    /** Paid transactions not finished yet, so `finish` can find them by ID. */
    private var waiting: [UInt64: Transaction] = [:]

    func start() {
        guard updates == nil else { return }
        updates = Task { [weak self] in
            for await result in Transaction.updates {
                if case .verified(let transaction) = result { self?.waiting[transaction.id] = transaction }
            }
        }
    }

    func products(_ ids: [String]) async throws -> [[String: String]] {
        let products = try await Product.products(for: ids)
        return products.map { ["id": $0.id, "displayPrice": $0.displayPrice] }
    }

    func purchase(_ productId: String, accountToken: UUID, scene: UIScene) async throws -> [String: String] {
        let product: Product
        do {
            guard let found = try await Product.products(for: [productId]).first else {
                throw BridgeError.failed("This pack is not available on the App Store yet.")
            }
            product = found
        } catch let error as BridgeError {
            throw error
        } catch {
            throw BridgeError.failed("Could not reach the App Store. Please check your connection and try again.")
        }

        let result: Product.PurchaseResult
        do {
            result = try await product.purchase(confirmIn: scene, options: [.appAccountToken(accountToken)])
        } catch StoreKitError.userCancelled {
            return ["status": "cancelled"]
        } catch {
            throw BridgeError.failed("The App Store could not complete the purchase. You have not been charged.")
        }

        switch result {
        case .success(let verification):
            guard case .verified(let transaction) = verification else {
                throw BridgeError.failed("The App Store could not confirm this purchase. Please contact contact@iqra.live.")
            }
            waiting[transaction.id] = transaction
            return ["status": "purchased", "signedTransaction": verification.jwsRepresentation, "transactionId": String(transaction.id)]
        case .pending:
            // Ask to Buy, or a payment that needs more steps. It arrives in Transaction.updates later.
            return ["status": "pending"]
        case .userCancelled:
            return ["status": "cancelled"]
        @unknown default:
            return ["status": "cancelled"]
        }
    }

    /** Paid transactions the server may not have yet. */
    func unfinished() async -> [[String: String]] {
        var list: [[String: String]] = []
        for await result in Transaction.unfinished {
            guard case .verified(let transaction) = result else { continue }
            waiting[transaction.id] = transaction
            list.append(["signedTransaction": result.jwsRepresentation, "transactionId": String(transaction.id)])
        }
        return list
    }

    /** Called once the server has added the purchase. */
    func finish(_ id: UInt64) async {
        if let transaction = waiting.removeValue(forKey: id) {
            await transaction.finish()
            return
        }
        for await result in Transaction.unfinished {
            if case .verified(let transaction) = result, transaction.id == id {
                await transaction.finish()
                return
            }
        }
    }
}
