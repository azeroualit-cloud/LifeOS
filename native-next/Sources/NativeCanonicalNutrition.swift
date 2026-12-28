import Foundation

/// The same DTO consumed by React. HealthKit mirrors are intentionally not part of recorded intake.
struct NativeCanonicalMetric: Decodable, Equatable {
    let amount: Double?
    let goal: Double?
    let partial: Bool?
    private enum CodingKeys: String, CodingKey { case amount, goal, partial }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        amount = try c.decode(Double?.self, forKey: .amount)
        goal = try c.decode(Double?.self, forKey: .goal)
        partial = try c.decodeIfPresent(Bool.self, forKey: .partial)
        guard amount.map({ $0.isFinite && $0 >= 0 }) ?? true,
              goal.map({ $0.isFinite && $0 > 0 }) ?? true else { throw URLError(.cannotParseResponse) }
    }
}
struct NativeCanonicalMacros: Decodable, Equatable {
    let calories: NativeCanonicalMetric
    let protein: NativeCanonicalMetric
    let carbohydrate: NativeCanonicalMetric
    let fat: NativeCanonicalMetric
    let fibre: NativeCanonicalMetric
}
struct NativeCanonicalMicronutrient: Decodable, Equatable {
    let key: String
    let amount: Double?
    let goal: Double
    let percent: Int?
    let partial: Bool
    let estimated: Bool
    private enum CodingKeys: String, CodingKey { case key, amount, goal, percent, partial, estimated }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        key = try c.decode(String.self, forKey: .key)
        amount = try c.decode(Double?.self, forKey: .amount)
        goal = try c.decode(Double.self, forKey: .goal)
        percent = try c.decode(Int?.self, forKey: .percent)
        partial = try c.decode(Bool.self, forKey: .partial)
        estimated = try c.decode(Bool.self, forKey: .estimated)
        guard !key.isEmpty, goal.isFinite, goal > 0, amount.map({ $0.isFinite && $0 >= 0 }) ?? true,
              percent.map({ $0 >= 0 }) ?? true, (amount == nil) == (percent == nil) else { throw URLError(.cannotParseResponse) }
    }
}
struct NativeCanonicalNutritionDay: Decodable, Equatable {
    let day: String
    // Older DTOs are still readable by Stats; daily co-display needs actual row proof.
    let entries: JSONValue?
    let macros: NativeCanonicalMacros
    let nutrients: [NativeCanonicalMicronutrient]
    func nutrient(_ key: String) -> NativeCanonicalMicronutrient? { nutrients.first { $0.key == key } }
}
struct NativeCanonicalNutritionPeriodDay: Decodable, Equatable {
    let day: String
    let entries: Int
    let macros: NativeCanonicalMacros
    let nutrients: [String: Double?]
}
struct NativeCanonicalNutritionPeriod: Decodable, Equatable {
    let from: String
    let to: String
    let days: [NativeCanonicalNutritionPeriodDay]
    let nutrients: [NativeCanonicalMicronutrient]
    let daysWithEntries: Int
}
