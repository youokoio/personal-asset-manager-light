function registerLoanTests(context) {
  const {runTest,assert} = context;

  function makeLoanEditTestData() {
    const data = createInitialData();

    data.loans.push(
      {
        id:"loan-a",
        name:"架空ローンA",
        startDate:"2020-01-01",
        startAmount:20000000,
        rateType:"変動",
        finalDueDate:"2055-01-01",
        repayDay:27,
        monthlyPayment:54000,
        reviewDate:"2029-09-27",
        rule5y:true,
        rule125:true,
        memo:""
      },
      {
        id:"loan-b",
        name:"架空ローンB",
        startDate:"2020-01-01",
        startAmount:10000000,
        rateType:"変動",
        finalDueDate:"2055-01-01",
        repayDay:27,
        monthlyPayment:50000,
        reviewDate:"2029-09-27",
        rule5y:true,
        rule125:true,
        memo:""
      }
    );

    data.loanSnapshots.push(
      {
        id:"loan-a-old",
        loanId:"loan-a",
        asOfDate:"2026-10-27",
        recordedAt:"2026-10-27T00:00:00.000Z",
        balance:20000000,
        rate:1.0,
        createdAt:"2026-10-27T00:00:00.000Z",
        updatedAt:"2026-10-27T00:00:00.000Z"
      },
      {
        id:"loan-a-new",
        loanId:"loan-a",
        asOfDate:"2026-11-27",
        recordedAt:"2026-11-27T00:00:00.000Z",
        balance:100000,
        rate:1.0,
        createdAt:"2026-11-27T00:00:00.000Z",
        updatedAt:"2026-11-27T00:00:00.000Z"
      },
      {
        id:"loan-b-only",
        loanId:"loan-b",
        asOfDate:"2026-11-27",
        recordedAt:"2026-11-27T00:00:00.000Z",
        balance:9000000,
        rate:1.2,
        createdAt:"2026-11-27T00:00:00.000Z",
        updatedAt:"2026-11-27T00:00:00.000Z"
      }
    );

    return data;
  }

  function makeFakeLoanEditStorage(initialRaw,failKey = null) {
    const values = new Map([[STORAGE_KEY,initialRaw]]);
    const writes = [];

    return {
      values,
      writes,
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        writes.push(key);
        if (key === failKey) {
          throw new Error("テスト用の保存失敗");
        }
        values.set(key,String(value));
      }
    };
  }

  function assertLoanEditThrows(callback,message) {
    let thrown = false;

    try {
      callback();
    } catch (error) {
      thrown = true;
    }

    assert(thrown,message);
  }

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
      "3回返済後の残高は9,960,000円・9,919,960円・9,879,879円になる必要があります。");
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

  runTest("SL2b：任意項目3つは未設定・null・0以上の整数を許可",() => {
    const absentData = makeLoanEditTestData();
    validateData(absentData);

    for (const field of [
      "paymentAmount",
      "interestAmount",
      "principalPaid"
    ]) {
      const nullData = makeLoanEditTestData();
      nullData.loanSnapshots[0][field] = null;
      validateData(nullData);

      const zeroData = makeLoanEditTestData();
      zeroData.loanSnapshots[0][field] = 0;
      validateData(zeroData);
    }
  });

  runTest("SL2b：任意項目3つの負数・小数・文字列を拒否",() => {
    for (const field of [
      "paymentAmount",
      "interestAmount",
      "principalPaid"
    ]) {
      for (const value of [-1,1.5,"100"]) {
        const data = makeLoanEditTestData();
        data.loanSnapshots[0][field] = value;
        assertLoanEditThrows(() => validateData(data),
          field + " の不正値を検証で拒否できません。");
      }
    }
  });

  runTest("SL2b：初期データと現在の保存データを検証",() => {
    const initialData = createInitialData();
    validateData(initialData);

    const currentRaw = localStorage.getItem(STORAGE_KEY);
    assert(currentRaw !== null,
      "現在の保存データがありません。");

    const currentData = JSON.parse(currentRaw);
    validateData(currentData);

    const original = JSON.stringify(currentData);
    const currentCount = currentData.loanSnapshots.length;

    if (currentCount > 0) {
      const target = currentData.loanSnapshots[0];
      const result = editLoanSnapshotRecord(
        currentData,
        target.id,
        {
          asOfDate:target.asOfDate,
          balance:target.balance,
          rate:target.rate,
          paymentAmount:null,
          interestAmount:null,
          principalPaid:null
        },
        "2026-12-01T00:00:00.000Z"
      );

      assert(result.success &&
        result.data.loanSnapshots.length === currentCount,
        "現在の履歴件数を編集処理で維持できません。");
    }

    assert(JSON.stringify(currentData) === original,
      "現在の保存データが編集処理で変更されています。");
  });

  runTest("SL2b：履歴編集は対象1件だけを変更し、入力データを保持",() => {
    const data = makeLoanEditTestData();
    const original = JSON.stringify(data);
    const target = data.loanSnapshots.find(item =>
      item.id === "loan-a-new"
    );

    const result = editLoanSnapshotRecord(
      data,
      "loan-a-new",
      {
        asOfDate:"2026-11-27",
        balance:19962666,
        rate:1.0,
        paymentAmount:54000,
        interestAmount:16666,
        principalPaid:37334
      },
      "2026-12-01T00:00:00.000Z"
    );

    assert(result.success,
      "正しい履歴編集が失敗しました。");
    assert(result.data.loanSnapshots.filter(item =>
      item.loanId === "loan-a"
    ).length === 2,
      "編集後のローンAの履歴件数が2件ではありません。");

    const updated = result.data.loanSnapshots.find(item =>
      item.id === "loan-a-new"
    );
    const earlier = result.data.loanSnapshots.find(item =>
      item.id === "loan-a-old"
    );

    assert(updated.id === target.id &&
      updated.loanId === target.loanId &&
      updated.recordedAt === target.recordedAt &&
      updated.updatedAt === "2026-12-01T00:00:00.000Z" &&
      updated.balance === 19962666 &&
      updated.rate === 1.0 &&
      updated.paymentAmount === 54000 &&
      updated.interestAmount === 16666 &&
      updated.principalPaid === 37334,
      "対象履歴の更新値または保持項目が正しくありません。");
    assert(earlier.balance === 20000000 &&
      earlier.asOfDate === "2026-10-27",
      "対象外の過去履歴が変更されています。");
    assert(JSON.stringify(data) === original,
      "編集関数が入力データを変更しています。");
  });

  runTest("SL2b：日付変更時の衝突を拒否し、日付不変の編集は許可",() => {
    const data = makeLoanEditTestData();
    const original = JSON.stringify(data);

    const collision = editLoanSnapshotRecord(
      data,
      "loan-a-new",
      {
        asOfDate:"2026-10-27",
        balance:19962666,
        rate:1.0
      },
      "2026-12-01T00:00:00.000Z"
    );

    assert(!collision.success,
      "同じローン・同じ日付への変更が拒否されません。");
    assert(JSON.stringify(data) === original,
      "日付衝突エラー時に入力データが変更されています。");

    const duplicateData = makeLoanEditTestData();
    duplicateData.loanSnapshots.push({
      ...duplicateData.loanSnapshots[1],
      id:"loan-a-duplicate",
      recordedAt:"2026-11-27T01:00:00.000Z"
    });

    const sameDate = editLoanSnapshotRecord(
      duplicateData,
      "loan-a-new",
      {
        asOfDate:"2026-11-27",
        balance:99999,
        rate:1.0
      },
      "2026-12-01T00:00:00.000Z"
    );

    assert(sameDate.success &&
      sameDate.data.loanSnapshots.find(item =>
        item.id === "loan-a-new"
      ).balance === 99999,
      "日付を変えない編集が、既存の同日重複によって拒否されています。");
  });

  runTest("SL2b：不正な残高・日付・金利を編集時に拒否",() => {
    const invalidValues = [
      {balance:-1},
      {balance:1.5},
      {asOfDate:"2026-02-30"},
      {rate:"1.0"}
    ];

    for (const invalid of invalidValues) {
      const data = makeLoanEditTestData();
      const original = JSON.stringify(data);
      const result = editLoanSnapshotRecord(
        data,
        "loan-a-new",
        {
          asOfDate:"2026-11-27",
          balance:100000,
          rate:1.0,
          ...invalid
        },
        "2026-12-01T00:00:00.000Z"
      );

      assert(!result.success,
        "不正な編集値が拒否されません。");
      assert(JSON.stringify(data) === original,
        "不正な編集値で入力データが変更されています。");
    }
  });

  runTest("SL2b：土地・建物の履歴は編集・削除で独立",() => {
    const data = makeLoanEditTestData();
    const buildingBefore = JSON.stringify(
      data.loanSnapshots.filter(item => item.loanId === "loan-b")
    );

    const edited = editLoanSnapshotRecord(
      data,
      "loan-a-old",
      {
        asOfDate:"2026-10-27",
        balance:19990000,
        rate:1.0
      },
      "2026-12-01T00:00:00.000Z"
    );

    assert(edited.success,
      "土地側の履歴編集に失敗しました。");
    assert(JSON.stringify(
      edited.data.loanSnapshots.filter(item => item.loanId === "loan-b")
    ) === buildingBefore,
      "土地側の編集で建物側の履歴が変わっています。");

    const deleted = deleteLoanSnapshotRecord(
      edited.data,
      "loan-a-new"
    );

    assert(deleted.success,
      "土地側の履歴削除に失敗しました。");
    assert(JSON.stringify(
      deleted.data.loanSnapshots.filter(item => item.loanId === "loan-b")
    ) === buildingBefore,
      "土地側の削除で建物側の履歴が変わっています。");
  });

  runTest("SL2b：履歴削除は対象1件だけで、存在しないIDはエラー",() => {
    const data = makeLoanEditTestData();
    const originalCount = data.loanSnapshots.length;

    const deleted = deleteLoanSnapshotRecord(data,"loan-a-old");

    assert(deleted.success &&
      deleted.data.loanSnapshots.length === originalCount - 1 &&
      !deleted.data.loanSnapshots.some(item => item.id === "loan-a-old"),
      "対象の履歴1件だけを削除できていません。");
    assert(data.loanSnapshots.length === originalCount,
      "削除関数が入力データを変更しています。");

    const missing = deleteLoanSnapshotRecord(data,"missing-snapshot");
    assert(!missing.success,
      "存在しない履歴IDの削除がエラーになりません。");

    const last = deleteLoanSnapshotRecord(
      {
        ...data,
        loanSnapshots:[data.loanSnapshots[0]]
      },
      data.loanSnapshots[0].id
    );

    assert(last.success &&
      last.data.loanSnapshots.length === 0 &&
      getLatestLoanSnapshot(last.data,data.loanSnapshots[0].loanId) === null,
      "全件削除後に最新履歴が「なし」になりません。");
  });

  runTest("SL2b：編集・削除で他のコレクションと設定を変更しない",() => {
    const data = makeLoanEditTestData();
    const before = JSON.stringify({
      snapshots:data.snapshots,
      holdings:data.holdings,
      fxPositions:data.fxPositions,
      cashflowRules:data.cashflowRules,
      cashflowRecords:data.cashflowRecords,
      settings:data.settings
    });

    const edited = editLoanSnapshotRecord(
      data,
      "loan-a-new",
      {
        asOfDate:"2026-11-27",
        balance:19962666,
        rate:1.0
      },
      "2026-12-01T00:00:00.000Z"
    );
    const deleted = deleteLoanSnapshotRecord(
      edited.data,
      "loan-a-old"
    );

    const after = JSON.stringify({
      snapshots:deleted.data.snapshots,
      holdings:deleted.data.holdings,
      fxPositions:deleted.data.fxPositions,
      cashflowRules:deleted.data.cashflowRules,
      cashflowRecords:deleted.data.cashflowRecords,
      settings:deleted.data.settings
    });

    assert(edited.success && deleted.success && before === after,
      "住宅ローン履歴の編集・削除で対象外データが変化しています。");
  });

  runTest("SL2b：バックアップ保存失敗時は本体を書き換えない",() => {
    const raw = JSON.stringify(makeLoanEditTestData());
    const storage = makeFakeLoanEditStorage(
      raw,
      LOAN_SNAPSHOT_BACKUP_KEY
    );

    const result = saveLoanSnapshotEdit(
      "loan-a-new",
      {
        asOfDate:"2026-11-27",
        balance:19962666,
        rate:1.0
      },
      "2026-12-01T00:00:00.000Z",
      storage
    );

    assert(!result.success,
      "バックアップ保存失敗がエラーとして返されません。");
    assert(storage.getItem(STORAGE_KEY) === raw,
      "バックアップ失敗時に本体データが変わっています。");
    assert(storage.writes.filter(key =>
      key === STORAGE_KEY
    ).length === 0,
      "バックアップ失敗後に本体へ書き込みました。");
  });

  runTest("SL2b：本体保存失敗時は元データを保持",() => {
    const raw = JSON.stringify(makeLoanEditTestData());
    const storage = makeFakeLoanEditStorage(raw,STORAGE_KEY);

    const result = saveLoanSnapshotEdit(
      "loan-a-new",
      {
        asOfDate:"2026-11-27",
        balance:19962666,
        rate:1.0
      },
      "2026-12-01T00:00:00.000Z",
      storage
    );

    assert(!result.success,
      "本体保存失敗がエラーとして返されません。");
    assert(storage.getItem(STORAGE_KEY) === raw,
      "本体保存失敗時に元データが変わっています。");
    assert(storage.getItem(LOAN_SNAPSHOT_BACKUP_KEY) === raw,
      "本体保存失敗時にバックアップが残っていません。");
  });

  runTest("SL2b：成功時は旧データをバックアップし本体へ1回保存",() => {
    const raw = JSON.stringify(makeLoanEditTestData());
    const storage = makeFakeLoanEditStorage(raw);

    const result = saveLoanSnapshotEdit(
      "loan-a-new",
      {
        asOfDate:"2026-11-27",
        balance:19962666,
        rate:1.0,
        paymentAmount:54000,
        interestAmount:16666,
        principalPaid:37334
      },
      "2026-12-01T00:00:00.000Z",
      storage
    );

    assert(result.success,
      "正しい履歴編集の保存に失敗しました。");
    assert(storage.getItem(LOAN_SNAPSHOT_BACKUP_KEY) === raw,
      "保存前のデータがpam2_pre_loanに保存されていません。");
    assert(storage.writes[0] === LOAN_SNAPSHOT_BACKUP_KEY &&
      storage.writes.filter(key => key === STORAGE_KEY).length === 1,
      "バックアップ後の本体書き込みが1回ではありません。");
    assert(JSON.parse(storage.getItem(STORAGE_KEY))
      .loanSnapshots.find(item => item.id === "loan-a-new")
      .balance === 19962666,
      "本体データに編集内容が保存されていません。");
  });

  runTest("SL2b：削除保存もバックアップ後に本体へ1回保存",() => {
    const raw = JSON.stringify(makeLoanEditTestData());
    const storage = makeFakeLoanEditStorage(raw);

    const result = saveLoanSnapshotDelete(
      "loan-a-old",
      storage
    );

    assert(result.success,
      "住宅ローン履歴の削除保存に失敗しました。");
    assert(storage.getItem(LOAN_SNAPSHOT_BACKUP_KEY) === raw,
      "削除前のデータがpam2_pre_loanに保存されていません。");
    assert(storage.writes[0] === LOAN_SNAPSHOT_BACKUP_KEY &&
      storage.writes.filter(key => key === STORAGE_KEY).length === 1,
      "削除保存時の本体書き込みが1回ではありません。");
    assert(!JSON.parse(storage.getItem(STORAGE_KEY))
      .loanSnapshots.some(item => item.id === "loan-a-old"),
      "削除対象の履歴が本体データに残っています。");
  });

  function withLoanCardsForTest(data,editingId,callback) {
    const previousData = appData;
    const previousHistoryEditingId = loanSnapshotEditingId;
    const container = el("div","");
    try {
      appData = data;
      loanSnapshotEditingId = editingId;
      if (data.loans.length === 0) {
        container.appendChild(el("div","empty","住宅ローンはまだ登録されていません。"));
      }
      for (const loan of data.loans) container.appendChild(createLoanCard(loan));
      callback(container);
    } finally {
      appData = previousData;
      loanSnapshotEditingId = previousHistoryEditingId;
      container.replaceChildren();
    }
  }
  runTest("SL2c：履歴一覧の順序・任意項目・操作ボタンの描画",() => {
    const data = makeLoanEditTestData();
    data.loanSnapshots[1].paymentAmount = 54000;
    data.loanSnapshots[1].interestAmount = 16666;
    data.loanSnapshots[1].principalPaid = 37334;
    data.loanSnapshots.push({
      id:"loan-a-same-date-later",loanId:"loan-a",asOfDate:"2026-11-27",
      recordedAt:"2026-11-27T12:00:00.000Z",balance:19962666,rate:1.0
    });
    withLoanCardsForTest(data,null,container => {
      const rows = container.querySelectorAll(".loan-card .loan-history-row");
      assert(rows.length === 4,"ローン別の履歴行がすべて表示されていません。");
      assert(rows[0].dataset.snapshotId === "loan-a-same-date-later" &&
        rows[1].dataset.snapshotId === "loan-a-new" &&
        rows[2].dataset.snapshotId === "loan-a-old",
        "日付降順・同日 recordedAt 降順で表示されていません。");
      assert(rows[1].textContent.includes("返済額：¥54,000") &&
        rows[1].textContent.includes("利息額：¥16,666") &&
        rows[1].textContent.includes("元本返済額：¥37,334"),
        "任意項目3つが履歴に表示されていません。");
      assert(rows[0].querySelectorAll("button").length === 2,
        "履歴行に編集・削除ボタンがありません。");
    });
  });
  runTest("SL2c：履歴編集フォームの6項目を描画",() => {
    const data = makeLoanEditTestData();
    data.loanSnapshots[1].paymentAmount = 54000;
    data.loanSnapshots[1].interestAmount = 16666;
    data.loanSnapshots[1].principalPaid = 37334;
    withLoanCardsForTest(data,"loan-a-new",container => {
      const form = container.querySelector("[data-loan-snapshot-edit-form]");
      assert(form !== null,"履歴編集フォームが表示されていません。");
      for (const field of ["asOfDate","balance","rate","paymentAmount","interestAmount","principalPaid"]) {
        assert(form.elements.namedItem(field) !== null,field + " の入力欄がありません。");
      }
      assert(form.elements.namedItem("paymentAmount").value === "54000" &&
        form.elements.namedItem("interestAmount").value === "16666" &&
        form.elements.namedItem("principalPaid").value === "37334",
        "任意項目の保存値が編集フォームに反映されていません。");
    });
  });
  runTest("SL2c：初期データ・履歴なし・特殊文字を含むローン名の描画",() => {
    const initial = createInitialData();
    withLoanCardsForTest(initial,null,container => {
      assert(container.textContent.includes("住宅ローンはまだ登録されていません。"),
        "初期データの住宅ローン画面が描画されていません。");
    });
    const sparse = makeLoanEditTestData();
    sparse.loans = [sparse.loans[0]];
    sparse.loanSnapshots = [];
    sparse.loans[0].name = "<img src=x>";
    withLoanCardsForTest(sparse,null,container => {
      assert(container.textContent.includes("履歴はまだありません。"),
        "履歴がないときに「履歴なし」と表示されていません。");
      assert(container.querySelector("img") === null &&
        container.textContent.includes("<img src=x>"),
        "ローン名が textContent で安全に表示されていません。");
    });
  });
  runTest("SL2c：保存済みデータの描画で履歴値を変更しない",() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return;
    const data = JSON.parse(raw);
    validateData(data);
    const before = JSON.stringify(data.loanSnapshots);
    withLoanCardsForTest(data,null,container => {
      const cards = container.querySelectorAll(".loan-card");
      assert(cards.length === data.loans.length,
        "保存済みデータのローンカードがすべて描画されていません。");
      data.loans.forEach((loan,index) => {
        assert(cards[index].querySelector("h3").textContent === loan.name,
          "保存済みデータのローン名が正しく描画されていません。");
      });
    });
    assert(JSON.stringify(data.loanSnapshots) === before,
      "画面の描画によって保存済み履歴の値が変化しています。");
  });


  function withLoanSnapshotFormForTest(data,callback) {
    const previousData = appData;
    try {
      appData = data;
      callback(createLoanSnapshotEditor(data.loans[0]));
    } finally {
      appData = previousData;
    }
  }

  runTest("SL2d：対象月から返済日と予測値を表示する",() => {
    const data = makeLoanEditTestData();
    data.loanSnapshots = data.loanSnapshots.filter(item =>
      item.id !== "loan-a-new"
    );
    const before = JSON.stringify(data.loanSnapshots);

    withLoanSnapshotFormForTest(data,form => {
      const month = form.elements.namedItem("targetMonth");
      const date = form.elements.namedItem("asOfDate");
      assert(month && month.type === "month",
        "対象月の月選択欄が表示されていません。");
      assert(date && date.readOnly === true,
        "自動設定する返済日が読み取り専用になっていません。");

      month.value = "2026-11";
      month.dispatchEvent(new Event("change"));

      assert(date.value === "2026-11-27",
        "対象月2026-11・返済日27日から2026-11-27を設定する必要があります。");
      assert(form.elements.namedItem("balance").value === "19962666" &&
        form.elements.namedItem("rate").value === "1" &&
        form.elements.namedItem("paymentAmount").value === "54000" &&
        form.elements.namedItem("interestAmount").value === "16666" &&
        form.elements.namedItem("principalPaid").value === "37334",
        "利息16,666円・元本37,334円・返済後残高19,962,666円を表示する必要があります。");
      assert(form.textContent.includes("予測："),
        "予測値に「予測」と表示する必要があります。");
      assert(form.textContent.includes("前回残高：¥20,000,000"),
        "前回残高20,000,000円を表示する必要があります。");
      assert(Array.from(form.querySelectorAll("button")).some(button =>
        button.textContent === "反映"
      ),"「反映」ボタンが表示されていません。");

      form.elements.namedItem("paymentAmount").value = "55000";
      assert(form.elements.namedItem("paymentAmount").value === "55000",
        "予測値を実績に合わせて修正できません。");
    });

    assert(JSON.stringify(data.loanSnapshots) === before,
      "予測表示や入力値の修正だけで保存済み履歴が変化しています。");
  });

  runTest("SL2d：前回履歴がない場合は予測せず残高を「—」とする",() => {
    const data = makeLoanEditTestData();
    data.loanSnapshots = data.loanSnapshots.filter(item =>
      item.loanId !== "loan-a"
    );
    const before = JSON.stringify(data.loanSnapshots);

    withLoanSnapshotFormForTest(data,form => {
      const month = form.elements.namedItem("targetMonth");
      month.value = "2026-11";
      month.dispatchEvent(new Event("change"));

      assert(form.elements.namedItem("asOfDate").value === "2026-11-27",
        "予測できない場合も対象月から返済日を設定する必要があります。");
      assert(form.textContent.includes("前回残高：—"),
        "前回履歴がない場合に残高を「—」と表示する必要があります。");
      assert(form.textContent.includes("前回の履歴がありません。"),
        "予測できない理由を表示する必要があります。");
      assert(form.elements.namedItem("balance").value === "" &&
        form.elements.namedItem("rate").value === "" &&
        form.elements.namedItem("paymentAmount").value === "",
        "前回履歴がない場合、予測値を0円などで補完してはいけません。");
    });

    assert(JSON.stringify(data.loanSnapshots) === before,
      "履歴がない場合の予測表示で保存済みデータが変化しています。");
  });

  runTest("SL2d：前回履歴の翌月以外は予測せず手入力にする",() => {
    const data = makeLoanEditTestData();
    data.loanSnapshots = data.loanSnapshots.filter(item =>
      item.id !== "loan-a-new"
    );
    const before = JSON.stringify(data.loanSnapshots);

    withLoanSnapshotFormForTest(data,form => {
      const month = form.elements.namedItem("targetMonth");
      month.value = "2026-12";
      month.dispatchEvent(new Event("change"));

      assert(form.elements.namedItem("asOfDate").value === "2026-12-27",
        "対象月から返済日を自動設定する必要があります。");
      assert(form.textContent.includes("対象月が前回履歴の翌月ではありません。"),
        "前回履歴の翌月以外では予測不可の理由を表示する必要があります。");
      assert(form.elements.namedItem("balance").value === "" &&
        form.elements.namedItem("rate").value === "",
        "前回履歴の翌月以外では予測値を入力してはいけません。");
    });

    assert(JSON.stringify(data.loanSnapshots) === before,
      "予測不可の場合に保存済み履歴が変化しています。");
  });

  runTest("SL2d：返済日31日の2月は月末日に補正する",() => {
    const data = makeLoanEditTestData();
    data.loans[0].repayDay = 31;
    withLoanSnapshotFormForTest(data,form => {
      const month = form.elements.namedItem("targetMonth");
      month.value = "2027-02";
      month.dispatchEvent(new Event("change"));
      assert(form.elements.namedItem("asOfDate").value === "2027-02-28",
        "返済日31日・対象月2027-02では2027-02-28に補正する必要があります。");
    });
  });
}
