import Foundation

/// v2 report already contains server-computed averages. The client never divides
/// missing months into a total or identifies a category by its display label.
struct NativeCategoryReportV2 {
    let rows:[Record]
    let normal:Record
    let observedMonths:Int
    let requestedMonths:Int
    init(_ value:JSONValue,expectedMonths:[String],revision:Int)throws{
        let root=value.object, summary=root.record("summary")
        func count(_ row:Record,_ key:String)->Int? {guard case .number(let n)?=row[key],n.isFinite,n>=0,n<=9_007_199_254_740_991,n.rounded()==n else{return nil};return Int(n)}
        guard root.integer("version")==2,root.integer("revision")==revision,root.records("months").map({$0.text("month")})==expectedMonths,summary.text("reference")=="closed-observed-complete",let observed=count(summary,"observedMonths"),let requested=count(summary,"requestedMonths"),requested==expectedMonths.count,observed<=requested,case .array?=summary["rows"] else{throw Message(text:"Il periodo categorie non è aggiornato o non è valido.")}
        var ids=Set<String>(),mapped:[Record]=[]
        for row in summary.records("rows") {
            let id=row.text("id"),name=row.text("name")
            guard !id.isEmpty,!name.isEmpty,ids.insert(id).inserted,let total=count(row,"totalCents"),let average=count(row,"averageCents"),let months=count(row,"observations"),months>0,months<=observed else{throw Message(text:"Dati categoria non validi.")}
            mapped.append(["id":.string(id),"name":.string(name),"amount":.number(Double(total)/100),"averageAmount":.number(Double(average)/100),"observations":.int(months)])
        }
        let normal=summary.record("normal")
        guard case .bool(let complete)?=normal["complete"] else{throw Message(text:"Riepilogo spese non valido.")}
        guard (complete ? count(normal,"totalCents") != nil : normal["totalCents"] == .null),(observed==0 || !complete ? normal["averageCents"] == .null : count(normal,"averageCents") != nil), case .array?=normal["top"] else{throw Message(text:"Riepilogo spese non valido.")}
        let top=try normal.records("top").map{row->JSONValue in guard mapped.contains(where:{$0.text("id")==row.text("id")&&$0.text("name")==row.text("name")}),let cents=count(row,"averageCents") else{throw Message(text:"Riepilogo spese non valido.")};return .object(["id":.string(row.text("id")),"name":.string(row.text("name")),"averageAmount":.number(Double(cents)/100)])}
        self.normal=["available":.bool(complete&&observed>0),"amount":count(normal,"totalCents").map{JSONValue.number(Double($0)/100)} ?? .null,"averageAmount":count(normal,"averageCents").map{JSONValue.number(Double($0)/100)} ?? .null,"observations":.int(observed),"top":.array(top)]
        self.rows=mapped;observedMonths=observed;requestedMonths=requested
    }
}
