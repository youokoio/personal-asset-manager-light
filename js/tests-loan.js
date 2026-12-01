function registerLoanTests(context) {
  const {runTest,assert} = context;

  runTest("S9 7-5-1：毎月返済の元利内訳",() => {
    const result = calculateLoanMonthlyBreakdown(
      20000000,1.0,56000
    );
    assert(result && result.interest === 16666 &&
      result.principal === 39334,
      "20,000,000×1.0%÷12＝16,666円、56,000−16,666＝39,334円である必要があります。");
  });

  runTest("S9 7-5-2：未払利息の警告",() => {
    const result = calculateLoanMonthlyBreakdown(
      30000000,4.0,90000
    );
    assert(result && result.interest === 100000 &&
      result.principal === -10000 && result.unpaidInterest === true,
      "30,000,000×4.0%÷12＝100,000円、90,000−100,000＝−10,000円で未払利息警告が必要です。");
  });

  runTest("S9 7-5-3：3か月後の残高予測",() => {
    const result = calculateLoanForecast(
      10000000,1.2,50000,3
    );
    assert(result && result.months.length === 3,
      "3回分の返済予測が必要です。");
    const months = result.months;
    assert(months[0].interest === 10000 &&
      months[1].interest === 9960 &&
      months[2].interest === 9919,
      "各月の利息は10,000円・9,960円・9,919円である必要があります。");
    assert(months[0].nextBalance === 9960000 &&
      months[1].nextBalance === 9919960 &&
      months[2].nextBalance === 9879879,
      "3回返済後の残高は9,960,000円・9,919,960円・9,879,879円である必要があります。");
  });

  runTest("S9 7-5-4：見直し後の新返済額",() => {
    const result = calculateLoanNewMonthlyPayment(
      20000000,300,1.0,56000,false
    );
    assert(result && result.calculatedPayment === 75375 &&
      result.monthlyPayment === 75375 && result.capped === false,
      "残高20,000,000円・残り300か月・年利1.0%の返済額は75,375円である必要があります。");
  });

  runTest("S9 7-5-5：125%ルールの上限",() => {
    const result = calculateLoanNewMonthlyPayment(
      30000000,300,3.0,100000,true
    );
    assert(result && result.calculatedPayment === 142264 &&
      result.monthlyPayment === 125000 && result.capped === true &&
      result.capAmount === 125000,
      "算出額142,264円に対し、100,000円×125%＝125,000円を上限とし警告する必要があります。");
  });

  runTest("S9：2ローン合計の元利内訳",() => {
    const data = {
      loans:[
        {
          id:"loan-1",
          name:"架空ローンA",
          startDate:"2020-01-01",
          startAmount:20000000,
          rateType:"変動",
          finalDueDate:"2050-01-01",
          repayDay:28,
          monthlyPayment:56000,
          reviewDate:"2028-12-28",
          rule5y:true,
          rule125:true,
          memo:""
        },
        {
          id:"loan-2",
          name:"架空ローンB",
          startDate:"2020-01-01",
          startAmount:10000000,
          rateType:"変動",
          finalDueDate:"2050-01-01",
          repayDay:28,
          monthlyPayment:50000,
          reviewDate:"2028-12-28",
          rule5y:true,
          rule125:true,
          memo:""
        }
      ],
      loanSnapshots:[
        {
          id:"loan-snapshot-1",
          loanId:"loan-1",
          asOfDate:"2026-11-01",
          recordedAt:"2026-11-01T00:00:00.000Z",
          balance:20000000,
          rate:1.0
        },
        {
          id:"loan-snapshot-2",
          loanId:"loan-2",
          asOfDate:"2026-11-01",
          recordedAt:"2026-11-01T00:00:00.000Z",
          balance:10000000,
          rate:1.2
        }
      ]
    };
    const result = calculateLoanCombinedSummary(data);
    assert(result.complete && result.loanCount === 2 &&
      result.monthlyPayment === 106000 &&
      result.interest === 26666 &&
      result.principal === 79334,
      "返済額56,000＋50,000＝106,000円、利息16,666＋10,000＝26,666円、元金39,334＋40,000＝79,334円である必要があります。");
  });

  runTest("住宅ローン入力：前回履歴から複数月を予測",() => {
    const dates = getLoanRepaymentDates(
      "2026-01-31","2026-03-31",31
    );
    const result = calculateLoanForecast(
      20000000,1.0,56000,dates.length
    );
    assert(dates.length === 2 &&
      dates[0] === "2026-02-28" &&
      dates[1] === "2026-03-31" &&
      result && result.months.length === 2 &&
      result.months[1].interest === 16633 &&
      result.months[1].principal === 39367 &&
      result.balance === 19921299,
      "1回目：利息16,666円・元金39,334円・残高19,960,666円。2回目：利息16,633円・元金39,367円・残高19,921,299円になる必要があります。");
  });

  runTest("住宅ローン履歴修正：初回記録日時と既存項目を保持",() => {
    const original = {
      id:"loan-snapshot-edit",
      loanId:"loan-a",
      asOfDate:"2026-01-31",
      recordedAt:"2026-01-31T00:00:00.000Z",
      balance:20000000,
      rate:1.0,
      createdAt:"2026-01-31T00:00:00.000Z",
      updatedAt:"2026-01-31T00:00:00.000Z",
      memo:"保持する架空メモ"
    };
    const updated = updateLoanSnapshotRecord(
      original,
      "2026-02-28",
      19950000,
      1.1,
      "2026-03-01T00:00:00.000Z"
    );
    assert(updated &&
      updated.id === original.id &&
      updated.loanId === original.loanId &&
      updated.recordedAt === original.recordedAt &&
      updated.createdAt === original.createdAt &&
      updated.memo === original.memo &&
      updated.updatedAt === "2026-03-01T00:00:00.000Z" &&
      updated.balance === 19950000 &&
      updated.rate === 1.1 &&
      original.balance === 20000000,
      "修正ではID・ローンID・recordedAt・createdAt・既存項目を保持し、updatedAtと修正値だけを更新し、元データを変更しない必要があります。");
  });

  runTest("SL2a：標準的な返済入力予測",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:20000000,
        rate:1.0
      },
      "2026-11-27",
      54000
    );
    assert(result && result.available === true &&
      result.interestAmount === 16666 &&
      result.principalPaid === 37334 &&
      result.nextBalance === 19962666 &&
      result.paymentAmount === 54000 &&
      result.rate === 1.0,
      "利息20,000,000×1.0%÷12＝16,666円、元金54,000−16,666＝37,334円、次回残高20,000,000−37,334＝19,962,666円である必要があります。");
  });

  runTest("SL2a：金利0.98%の返済入力予測",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:30000000,
        rate:0.98
      },
      "2026-11-27",
      85000
    );
    assert(result && result.available === true &&
      result.interestAmount === 24500 &&
      result.principalPaid === 60500 &&
      result.nextBalance === 29939500,
      "利息30,000,000×0.98%÷12＝24,500円、元金85,000−24,500＝60,500円、次回残高29,939,500円である必要があります。");
  });

  runTest("SL2a：金利1.25%の返済入力予測",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:20000000,
        rate:1.25
      },
      "2026-11-27",
      54000
    );
    assert(result && result.available === true &&
      result.interestAmount === 20833 &&
      result.principalPaid === 33167 &&
      result.nextBalance === 19966833,
      "利息20,000,000×1.25%÷12＝20,833円、元金54,000−20,833＝33,167円、次回残高19,966,833円である必要があります。");
  });

  runTest("SL2a：前回履歴がない場合は予測しない",() => {
    const result = calculateLoanEntryPrediction(
      null,
      "2026-11-27",
      54000
    );
    assert(result && result.available === false &&
      typeof result.reason === "string",
      "前回履歴がない場合は予測不可とし、理由を返す必要があります。");
  });

  runTest("SL2a：前回履歴の翌月以外は予測しない",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-09-27",
        balance:20000000,
        rate:1.0
      },
      "2026-11-27",
      54000
    );
    assert(result && result.available === false &&
      typeof result.reason === "string",
      "前回履歴から2か月後の対象日は予測不可とし、理由を返す必要があります。");
  });

  runTest("SL2a：毎月返済額が未登録の場合は予測しない",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:20000000,
        rate:1.0
      },
      "2026-11-27",
      null
    );
    assert(result && result.available === false &&
      typeof result.reason === "string",
      "毎月返済額が未登録の場合は予測不可とし、理由を返す必要があります。");
  });

  runTest("SL2a：最終返済額が残高と利息を超える場合は予測しない",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:50000,
        rate:1.0
      },
      "2026-11-27",
      54000
    );
    assert(result && result.available === false &&
      typeof result.reason === "string",
      "返済額が残高と利息の合計を超える場合は、最終返済の可能性があるため予測不可とする必要があります。");
  });

  runTest("SL2a：返済額が利息を下回る場合は予測しない",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:30000000,
        rate:4.0
      },
      "2026-11-27",
      90000
    );
    assert(result && result.available === false &&
      typeof result.reason === "string",
      "利息100,000円に対して返済額90,000円の場合、元金返済額が負になるため予測不可とする必要があります。");
  });

  runTest("SL2a：残高と利息の合計が最終返済額と一致する場合",() => {
    const result = calculateLoanEntryPrediction(
      {
        asOfDate:"2026-10-27",
        balance:50000,
        rate:1.0
      },
      "2026-11-27",
      50041
    );
    assert(result && result.available === true &&
      result.interestAmount === 41 &&
      result.principalPaid === 50000 &&
      result.nextBalance === 0,
      "利息50,000×1.0%÷12＝41円、返済額50,041円、元金50,000円、返済後残高0円である必要があります。");
  });

  runTest("SL2a：返済日31日は2月末日に補正する",() => {
    const result = getLoanRepaymentDateForMonth(
      "2027-02",
      31
    );
    assert(result === "2027-02-28",
      "返済日31日で2027年2月を指定した場合、2027-02-28になる必要があります。");
  });

  runTest("SL2a：予測関数は入力履歴を変更しない",() => {
    const previousSnapshot = {
      asOfDate:"2026-10-27",
      balance:20000000,
      rate:1.25,
      memo:"保持する架空メモ"
    };
    const original = JSON.stringify(previousSnapshot);

    const result = calculateLoanEntryPrediction(
      previousSnapshot,
      "2026-11-27",
      54000
    );

    assert(result && result.available === true &&
      JSON.stringify(previousSnapshot) === original,
      "予測関数の実行後も、入力された前回履歴が変更されていない必要があります。");
  });
}
