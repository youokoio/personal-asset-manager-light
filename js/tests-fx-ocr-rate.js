"use strict";

function registerFxOcrRateTests(context) {
  const {assert,runTest} = context;

  function makePosition(options = {}) {
    return {
      id:options.id || "ocr-position",
      accountId:options.accountId || "ocr-account",
      pair:options.pair || "TRY/JPY",
      side:options.side || "買",
      openDate:options.openDate || "2026-12-10",
      closeDate:options.closeDate ?? null,
      quantity:options.quantity ?? 200000,
      openRate:options.openRate ?? 3.7,
      status:options.status || "保有中"
    };
  }

  function makeAnalysis(positions,pnl = -100000) {
    return analyzeFxOcrRatePositions(
      positions,
      "ocr-account",
      "2026-12-10",
      pnl
    );
  }

  function assertNear(actual,expected,message) {
    assert(Number.isFinite(actual) && Math.abs(actual - expected) < 0.0000001,message);
  }

  runTest("A-2a：照合例1は3.1431",() => {
    const rates = [3.7,3.72,3.82,3.9];
    const counts = [5,5,5,4];
    const positions = rates.flatMap((rate,index) =>
      Array.from({length:counts[index]},(_,n) => makePosition({
        id:"example1-" + index + "-" + n,
        openRate:rate
      }))
    );
    const analysis = makeAnalysis(positions,-2416220);
    const result = calculateFxOcrRateFromPnl(analysis,-2416220);
    assert(analysis.canCalculate,"照合例1の建玉を逆算対象にできる必要があります。");
    assert(analysis.positionCount === 19,"照合例1は19件である必要があります。");
    assert(analysis.quantity === 3800000,"照合例1の数量合計は3,800,000通貨である必要があります。");
    assertNear(analysis.averageOpenRate,3.778947368421053,"照合例1の数量加重平均openRateが一致する必要があります。");
    assert(result.canCalculate && result.rate === 3.1431,"照合例1の逆算レートは3.1431である必要があります。");
  });

  runTest("A-2a：照合例2は3.1430",() => {
    const rates = [3.59,3.58,3.577,3.57,3.586,3.6];
    const counts = [3,3,1,1,1,3];
    const positions = rates.flatMap((rate,index) =>
      Array.from({length:counts[index]},(_,n) => makePosition({
        id:"example2-" + index + "-" + n,
        openRate:rate
      }))
    );
    const analysis = makeAnalysis(positions,-1065400);
    const result = calculateFxOcrRateFromPnl(analysis,-1065400);
    assert(analysis.canCalculate,"照合例2の建玉を逆算対象にできる必要があります。");
    assert(analysis.positionCount === 12,"照合例2は12件である必要があります。");
    assert(analysis.quantity === 2400000,"照合例2の数量合計は2,400,000通貨である必要があります。");
    assertNear(analysis.averageOpenRate,3.586916666666667,"照合例2の数量加重平均openRateが一致する必要があります。");
    assert(result.canCalculate && result.rate === 3.143,"照合例2の逆算レートは3.1430である必要があります。");
  });

  runTest("A-2a：売り建玉の逆算符号",() => {
    const analysis = makeAnalysis([makePosition({side:"売",openRate:3.2})],100000);
    const result = calculateFxOcrRateFromPnl(analysis,100000);
    assert(result.canCalculate,"売り建玉を逆算できる必要があります。");
    assertNear(result.rate,2.7,"売りは平均openRateからpnl/数量を引く必要があります。");
  });

  runTest("A-2a：買い売り混在は逆算不可",() => {
    const analysis = makeAnalysis([
      makePosition({id:"buy"}),
      makePosition({id:"sell",side:"売"})
    ]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "mixed_sides"),"買い売り混在を拒否する必要があります。");
  });

  runTest("A-2a：総数量0は逆算不可",() => {
    const analysis = makeAnalysis([makePosition({quantity:0})]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "quantity_zero"),"総数量0を拒否する必要があります。");
  });

  runTest("A-2a：対象建玉なしは逆算不可",() => {
    const analysis = makeAnalysis([]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "no_positions"),"対象建玉なしを拒否する必要があります。");
  });

  runTest("A-2a：複数通貨ペアは逆算不可",() => {
    const analysis = makeAnalysis([
      makePosition({id:"try"}),
      makePosition({id:"zar",pair:"ZAR/JPY"})
    ]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "multiple_pairs"),"複数通貨ペアを拒否する必要があります。");
  });

  runTest("A-2a：対象日より後の開設建玉は逆算不可",() => {
    const analysis = makeAnalysis([makePosition({openDate:"2026-12-11"})]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "position_opened_after_target_date"),"対象日より後の開設建玉を検出する必要があります。");
  });

  runTest("A-2a：対象日より後の決済建玉は逆算不可",() => {
    const analysis = makeAnalysis([makePosition({status:"決済済",closeDate:"2026-12-11"})]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "position_closed_after_target_date"),"対象日より後の決済建玉を検出する必要があります。");
  });

  runTest("A-2a：対象日以前に決済済みの建玉は対象外",() => {
    const analysis = makeAnalysis([
      makePosition({id:"open"}),
      makePosition({id:"closed",status:"決済済",closeDate:"2026-12-09"})
    ]);
    assert(analysis.canCalculate,"対象日前に決済済みの建玉は逆算対象外として処理できる必要があります。");
    assert(analysis.positionCount === 1,"保有中の1件だけを対象にする必要があります。");
  });

  runTest("A-2a：OCRのpnl欠損は逆算不可",() => {
    const analysis = makeAnalysis([makePosition()],null);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "pnl_missing"),"pnl欠損を拒否する必要があります。");
  });

  runTest("A-2a：OCR恒等式不一致は逆算不可",() => {
    const analysis = analyzeFxOcrRatePositions(
      [makePosition()],"ocr-account","2026-12-10",-100000,
      {value:800000,effectivePrincipal:900000,pnl:-100000,swapTotal:200}
    );
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "ocr_identity_mismatch"),"OCR恒等式の不一致を検出する必要があります。");
    assert(analysis.identityDifference === -200,"恒等式の差額を返す必要があります。");
  });

  runTest("A-2a：逆算レート0以下は不可",() => {
    const analysis = makeAnalysis([makePosition({openRate:1})],-300000);
    const result = calculateFxOcrRateFromPnl(analysis,-300000);
    assert(!result.canCalculate && result.rate === null,"0以下の逆算レートを拒否する必要があります。");
  });

  runTest("A-2a：既存レートから10%超乖離は警告",() => {
    const result = evaluateFxOcrRateDeviation(11.1,{rate:10,asOfDate:"2026-12-09"});
    assert(result.hasComparison && result.warning,"10%超の乖離で警告する必要があります。");
  });

  runTest("A-2a：既存レートからちょうど10%は警告なし",() => {
    const result = evaluateFxOcrRateDeviation(11,{rate:10,asOfDate:"2026-12-09"});
    assert(result.hasComparison && !result.warning,"ちょうど10%の乖離では警告しない必要があります。");
  });

  runTest("A-2a：丸め後レートでpnlを検算",() => {
    const analysis = makeAnalysis([makePosition({openRate:3.2,quantity:300000})],-170000);
    const inverse = calculateFxOcrRateFromPnl(analysis,-170000);
    const verified = verifyFxOcrRatePnl(analysis,inverse.rate,-170000);
    assert(inverse.rate === 2.6333,"逆算レートを小数4桁に丸める必要があります。");
    assert(verified.canVerify,"丸め後レートで検算できる必要があります。");
    assertNear(verified.difference,-10,"丸めによるpnl差は10円である必要があります。");
  });

  runTest("A-2a：巨大数量でも安全な整数なら計算",() => {
    const analysis = makeAnalysis([makePosition({quantity:9000000000000000,openRate:3.2})],0);
    assert(analysis.canCalculate,"安全な整数の数量は計算できる必要があります。");
    assert(calculateFxOcrRateFromPnl(analysis,0).rate === 3.2,"巨大数量でもレートを算出する必要があります。");
  });

  runTest("A-2a：数量合計の安全整数超過は不可",() => {
    const analysis = makeAnalysis([
      makePosition({id:"large1",quantity:Number.MAX_SAFE_INTEGER}),
      makePosition({id:"large2",quantity:1})
    ]);
    assert(!analysis.canCalculate && analysis.reasons.some(item => item.code === "quantity_overflow"),"安全整数を超える数量合計を拒否する必要があります。");
  });

  runTest("C-2b：既存レートの対象日nullは保存可",() => {
    const existingRate = {
      id:"existing-null-date",
      accountId:"ocr-account",
      pair:"TRY/JPY",
      rate:null,
      asOfDate:null,
      createdAt:"2026-11-01T00:00:00.000Z"
    };
    const result = canSaveFxOcrRate(
      [existingRate],"ocr-account","TRY/JPY","2026-12-10"
    );
    assert(result.canSave,"既存対象日がnullなら保存できる必要があります。");
    assert(result.existingRate === existingRate,"更新対象の既存レコードを返す必要があります。");
    assert(existingRate.rate === null && existingRate.asOfDate === null,"判定処理で既存レコードを変更してはいけません。");
  });

  runTest("C-2b：既存レートの対象日が古い場合は保存可",() => {
    const result = canSaveFxOcrRate([
      {accountId:"ocr-account",pair:"TRY/JPY",rate:3.2,asOfDate:"2026-12-09"}
    ],"ocr-account","TRY/JPY","2026-12-10");
    assert(result.canSave,"既存対象日が古ければ保存できる必要があります。");
  });

  runTest("A-2a：既存レートの対象日が新しい場合は保存不可",() => {
    const result = canSaveFxOcrRate([
      {accountId:"ocr-account",pair:"TRY/JPY",rate:3.2,asOfDate:"2026-12-11"}
    ],"ocr-account","TRY/JPY","2026-12-10");
    assert(!result.canSave,"既存対象日が新しい場合は保存不可である必要があります。");
  });

  runTest("A-2a：既存fxRatesと同じ対象日は保存可",() => {
    const result = canSaveFxOcrRate([
      {accountId:"ocr-account",pair:"TRY/JPY",rate:3.2,asOfDate:"2026-12-10"}
    ],"ocr-account","TRY/JPY","2026-12-10");
    assert(result.canSave,"既存対象日と同じなら保存できる必要があります。");
  });

  runTest("A-2a：既存fxRatesなしは保存可",() => {
    const result = canSaveFxOcrRate([],"ocr-account","TRY/JPY","2026-12-10");
    assert(result.canSave && result.existingRate === null,"既存レコードがなければ新規保存できる必要があります。");
  });

  runTest("A-2a：他口座の同一通貨ペア・同一対象日は選択可",() => {
    const result = canSelectOtherFxOcrRate(
      {accountId:"other-account",pair:"TRY/JPY",rate:3.2,asOfDate:"2026-12-10"},
      "ocr-account","TRY/JPY","2026-12-10"
    );
    assert(result.canSelect,"他口座の同一通貨ペア・同一対象日レートを選択できる必要があります。");
  });

  runTest("A-2a：他口座の対象日が異なる場合は選択不可",() => {
    const result = canSelectOtherFxOcrRate(
      {accountId:"other-account",pair:"TRY/JPY",rate:3.2,asOfDate:"2026-12-09"},
      "ocr-account","TRY/JPY","2026-12-10"
    );
    assert(!result.canSelect,"対象日が異なるレートを選択してはいけません。");
  });

  runTest("A-2a：他口座の通貨ペアが異なる場合は選択不可",() => {
    const result = canSelectOtherFxOcrRate(
      {accountId:"other-account",pair:"ZAR/JPY",rate:7.2,asOfDate:"2026-12-10"},
      "ocr-account","TRY/JPY","2026-12-10"
    );
    assert(!result.canSelect,"通貨ペアが異なるレートを選択してはいけません。");
  });

  runTest("A-2a：選択元なし・同一口座は選択不可",() => {
    const missing = canSelectOtherFxOcrRate(null,"ocr-account","TRY/JPY","2026-12-10");
    const same = canSelectOtherFxOcrRate(
      {accountId:"ocr-account",pair:"TRY/JPY",rate:3.2,asOfDate:"2026-12-10"},
      "ocr-account","TRY/JPY","2026-12-10"
    );
    assert(!missing.canSelect && !same.canSelect,"選択元なし・同一口座を拒否する必要があります。");
  });
}

const registerFxTestsBeforeOcrRate = registerFxTests;

registerFxTests = function(context) {
  registerFxTestsBeforeOcrRate(context);
  registerFxOcrRateTests(context);
};
