import XCTest
@testable import LifeOSProbe

final class NativePlanPaymentEditorStateTests: XCTestCase {
    private var month: String { CivilDate.month() }
    private var previous: String { String(CivilDate.adding(-1,to:month+"-01",component:.month).prefix(7)) }
    private func draft(_ amount: Int = 22179, bill: Bool = false) -> NativePlanPaymentDraft {
        NativePlanPaymentDraft(planId: "fixture-plan", date: CivilDate.day(), cycleMonth: bill ? month : previous,
            amountCents: amount, competenceMonths: 1,
            competenceStartMonth: bill ? previous : nil, competenceEndMonth: bill ? previous : nil)
    }
    private func proof(_ draft: NativePlanPaymentDraft, available: Int = 5000) -> NativePlanPaymentProof {
        let period = draft.competenceStartMonth.map { NativePlanPaymentQuote.Period(start:$0,end:draft.competenceEndMonth!,count:draft.competenceMonths) }
        let quote = NativePlanPaymentQuote(version:1,planId:draft.planId,categoryId:"stable",utilityCostFund:period != nil,
            date:draft.date,cycleMonth:draft.cycleMonth,amountCents:draft.amountCents,competenceMonths:draft.competenceMonths,utilityPeriod:period,
            availableCents:available,fromFundCents:min(available,draft.amountCents),uncoveredCents:max(0,draft.amountCents-available),firstOpenMonth:month,
            planRevision:2,catalogRevision:1,clientScope:String(repeating:"a",count:64))
        return NativePlanPaymentProof(draft:draft,quote:quote,origin:"https://plan-editor-test.invalid",connectionRevision:1)
    }
    func testOutOfOrderQuoteCannotEnableChangedDraftOrPendingConfirmation() {
        var state=NativePlanPaymentEditorState()
        let a=draft(10000), b=draft()
        let first=state.begin(a), second=state.begin(b)
        XCTAssertNil(state.usable(for:b,pending:false))
        XCTAssertNil(state.accept(proof(a),for:b,token:first,pending:false,split:NativeExpenseSplit()))
        XCTAssertNil(state.accept(proof(b),for:b,token:second,pending:true,split:NativeExpenseSplit()))
        XCTAssertNil(state.usable(for:b,pending:true))
        let accepted=state.accept(proof(b),for:b,token:second,pending:false,split:NativeExpenseSplit())
        XCTAssertEqual(accepted?.savings,17179); XCTAssertEqual(accepted?.resetMonths,true)
        XCTAssertEqual(state.usable(for:b,pending:false)?.quote.uncoveredCents,17179)
        XCTAssertNil(state.usable(for:a,pending:false)); XCTAssertNil(state.usable(for:b,pending:true))
        state.reject("old failure",token:first); XCTAssertNotNil(state.usable(for:b,pending:false))
        _ = state.begin(b); XCTAssertNil(state.usable(for:b,pending:false))
    }
    func testFreshQuotePreservesValidSplitOrExplicitlyMarksChangedAvailabilityForReview() {
        var state=NativePlanPaymentEditorState(), split=NativeExpenseSplit(savings:5000,months:[month])
        let d=draft(), first=state.begin(d)
        XCTAssertEqual(state.accept(proof(d),for:d,token:first,pending:false,split:split)?.savings,17179)
        let refreshed=state.begin(d)
        let choice=state.accept(proof(d,available:8000),for:d,token:refreshed,pending:false,split:split)
        XCTAssertEqual(choice?.savings,5000); XCTAssertEqual(choice?.changed,true); XCTAssertEqual(choice?.resetMonths,false)
        let q=state.usable(for:d,pending:false)!.quote
        let allocation=NativePlanPaymentEditorState.allocation(quote:q,split:split)
        XCTAssertEqual(allocation?.savings,5000); XCTAssertEqual(allocation?.months,[month]); XCTAssertEqual(q.uncoveredCents - allocation!.savings,9179)
        let third=state.begin(d)
        let changed=state.accept(proof(d,available:22000),for:d,token:third,pending:false,split:split)
        XCTAssertEqual(changed?.savings,179); XCTAssertEqual(changed?.changed,true); XCTAssertEqual(changed?.resetMonths,true)
        XCTAssertNil(NativePlanPaymentEditorState.allocation(quote:state.proof!.quote,split:split))
        split=NativeExpenseSplit(savings:179)
        XCTAssertEqual(NativePlanPaymentEditorState.allocation(quote:state.proof!.quote,split:split)?.months,[])
        let fourth=state.begin(d)
        let allSavings=state.accept(proof(d,available:1000),for:d,token:fourth,pending:false,split:split)
        XCTAssertEqual(allSavings?.savings,21179); XCTAssertEqual(allSavings?.changed,true)
        XCTAssertEqual(NativePlanPaymentEditorState.allocation(quote:state.proof!.quote,split:NativeExpenseSplit(savings:21179))?.months,[])
    }
    func testBillCompetenceAndOpenBudgetRemainDistinctAndUtilityUsesStableServerFlag() {
        XCTAssertEqual(NativePlanPaymentEditorState.canonicalUtility(["category":.string("Idrico"),"utilityCostFund":.bool(true)]),true)
        XCTAssertEqual(NativePlanPaymentEditorState.canonicalUtility(["category":.string("Acqua"),"utilityCostFund":.bool(false)]),false)
        XCTAssertNil(NativePlanPaymentEditorState.canonicalUtility(["category":.string("Acqua")]))
        let q=proof(draft(bill:true)).quote
        XCTAssertEqual(q.utilityPeriod?.start,previous)
        let allocation=NativePlanPaymentEditorState.allocation(quote:q,split:NativeExpenseSplit(savings:5000,months:[previous]))
        XCTAssertEqual(allocation?.months,[month]); XCTAssertEqual(allocation?.savings,5000)
        XCTAssertEqual(q.uncoveredCents - allocation!.savings,12179)
        XCTAssertNil(NativePlanPaymentEditorState.allocation(quote:proof(draft()).quote,split:NativeExpenseSplit(savings:5000,months:[previous])))
    }
    func testDemoDirectPaymentUsesOnlyLocalStateAndOneSyntheticMovement() throws {
        var state=DemoData.make()
        let id="demo-direct-fund", payment="demo-direct-payment"
        try NativePlanDemo.apply("saveFinancePlan",payload:["requestId":.string(id),"kind":.string("fund"),"name":.string("Demo fondo"),"category":.string("Manutenzione"),"amountCents":.int(5000),"startMonth":.string(month)],state:&state)
        let before=state.finance.records("transactions").count
        let payload:Record = ["requestId":.string(payment),"planId":.string(id),"amountCents":.int(22179),"date":.string(CivilDate.day()),"cycleMonth":.string(month),"competenceMonths":.int(1)]
        try NativePlanDemo.recordDirect(payload,difference:NativeExpenseSplit(savings:5000,months:[month]),uncovered:17179,state:&state)
        XCTAssertEqual(state.finance.records("transactions").count,before+1)
        XCTAssertEqual(state.finance.record("plansV2").records("payments").filter{$0.text("id")==payment}.count,1)
        let row=state.finance.records("transactions").first{$0.text("requestId")==payment}
        XCTAssertEqual(row?.text("budgetTreatment"),"recovery"); XCTAssertEqual(row?.amount("recoveryAmount"),121.79)
    }
}
