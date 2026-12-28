import Foundation

/// HTTP shapes only; NativeStore owns session/generation proof and durable manual intent.
enum NativePlanPaymentTransport {
    static func quoteRequest(_ draft: NativePlanPaymentDraft, origin: URL) throws -> URLRequest {
        var r = URLRequest(url: origin.appendingPathComponent("api/getFinancePlanPaymentQuote"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
        r.httpMethod = "POST"
        r.setValue(origin.absoluteString, forHTTPHeaderField: "Origin")
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue("2", forHTTPHeaderField: "X-LifeOS-Plans-Version")
        r.httpBody = try JSONEncoder().encode([draft])
        return r
    }
    static func scopeRequest(_ intent: NativePlanPaymentIntent, origin: URL) throws -> URLRequest {
        guard var components = URLComponents(url: origin.appendingPathComponent("api/v2/finance/plans"), resolvingAgainstBaseURL: false) else { throw URLError(.badURL) }
        components.queryItems = [URLQueryItem(name: "month", value: String(intent.request.command.date.prefix(7)))]
        guard let url = components.url else { throw URLError(.badURL) }
        return URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
    }
    static func verifyScope(_ data: Data, status: Int, expected: String) throws {
        struct Reply: Decodable { let clientScope: String }
        guard status == 200, try JSONDecoder().decode(Reply.self, from: data).clientScope == expected else {
            throw Message(text: "Sessione cambiata: il pagamento in sospeso resta sul dispositivo.")
        }
    }
    static func paymentRequest(_ intent: NativePlanPaymentIntent, origin: URL) throws -> URLRequest {
        var r = URLRequest(url: origin.appendingPathComponent("api/v2/finance/plans"), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 40)
        r.httpMethod = "POST"
        r.setValue(origin.absoluteString, forHTTPHeaderField: "Origin")
        r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        r.setValue(intent.scope, forHTTPHeaderField: "X-LifeOS-Scope")
        let encoder = JSONEncoder(); encoder.outputFormatting = .sortedKeys
        r.httpBody = try encoder.encode(intent.request)
        return r
    }
    /// A malformed/rejected/conflicting/unknown response never clears the request. Only the exact
    /// typed CAS receipt (or an explicit stale outcome, after the backend checks prior receipt) does.
    static func result(_ data: Data, status: Int, intent: NativePlanPaymentIntent) throws -> NativeCanonicalPlanResult {
        guard intent.request.expectedRevision >= 0, intent.request.expectedRevision < 9_007_199_254_740_991,
              status == 200 || status == 409 else {
            throw Message(text: "Pagamento da verificare. Riprova la stessa registrazione, non crearne una nuova.")
        }
        let receipt = try JSONDecoder().decode(NativeCanonicalPlanReceipt.self, from: data)
        if status == 200, receipt.status == "applied", receipt.planId == intent.request.command.planId,
           receipt.paymentId == intent.request.requestId, receipt.revision == intent.request.expectedRevision + 1 {
            return .applied(receipt)
        }
        if status == 409, receipt.status == "stale", receipt.revision >= 0, receipt.planId == nil, receipt.paymentId == nil {
            return .stale
        }
        throw Message(text: "Esito del pagamento non verificabile. Conserva la stessa registrazione.")
    }
}

/// Never follow a redirect with financial request bytes or verification reads.
final class NativePlanNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
