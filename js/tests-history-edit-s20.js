"use strict";

function registerHistoryEditS20Tests(context) {
  const {runTest,assert} = context;
  const saveTime = "2026-12-01T03:00:00.000Z";

  function makeData() {
    const data = createInitialData();
    const bank1 = data.accounts.find(item => item.name === "UFJ1");
    const bank2 = data.accounts.find(item => item.name === "UFJ2");
    const stock = data.accounts.find(item => item.name === "iDeCo");

    data.snapshots.push(
      {
        id:"S20-B1-1",
        accountId:bank1.id,
        asOfDate:"2026-10-31",
        recordedAt:"2026-10-31T12:00:00.000Z",
        value:100000,
        cumulativeInvested:null,
        effectivePrincipal:null,
        pnl:null,
        realizedPnlTotal:null,
        realizedPnlDaily:null,
        cash:null,
        swapTotal:null,
        requiredMargin:null,
        principal:null,
        memo:"B1-10月"
      },
      {
        id:"S20-B1-2",
        accountId:bank1.id,
        asOfDate:"2026-11-30",
        recordedAt:"2026-11-30T12:00:00.000Z",
        value:200000,
        cumulativeInvested:null,
        effectivePrincipal:null,
        pnl:null,
        realizedPnlTotal:null,
        realizedPnlDaily:null,
        cash:null,
        swapTotal:null,
        requiredMargin:null,
        principal:null,
        memo:"B1-11月"
      },
      {
        id:"S20-B2-1",
        accountId:bank2.id,
        asOfDate:"2026-11-30",
        recordedAt:"2026-11-30T12:00:00.000Z",
        value:50000,
        cumulativeInvested:null,
        effectivePrincipal:null,
        pnl:null,
        realizedPnlTotal:null,
        realizedPnlDaily:null,
        cash:null,
        swapTotal:null,
        requiredMargin:null,
        principal:null,
        memo:"B2"
      },
      ...["DUP-1","DUP-2","DUP-3"].map((id,index) => ({
        id,
        accountId:stock.id,
        asOfDate:"2026-11-26",
        recordedAt:`2026-11-26T0${index + 1}:00:00.000Z`,
        value:241294,
        cumulativeInvested:null,
        effectivePrincipal:241294,
        pnl:null,
        realizedPnlTotal:null,
        realizedPnlDaily:null,
        cash:null,
        swapTotal:null,
        requiredMargin:null,
        principal:null,
        memo:"iDeCo"
      }))
    );

    data.holdings.push(
      {
        id:"S20-K1-A",
        accountId:stock.id,
        name:"商品A",
        wrapper:"iDeCo",
        kind:"投信",
        asOfDate:"2026-11-30",
        recordedAt:"2026-11-30T12:00:00.000Z",
        quantity:10,
        costBasis:100000,
        value:120000,
        pnl:20000,
        memo:"",
        createdAt:"2026-11-30T12:00:00.000Z",
        updatedAt:"2026-11-30T12:00:00.000Z"
      },
      {
        id:"S20-K1-B",
        accountId:stock.id,
        name:"商品B",
        wrapper:"iDeCo",
        kind:"投信",
        asOfDate:"2026-11-30",
        recordedAt:"2026-11-30T12:00:00.000Z",
        quantity:20,
        costBasis:150000,
        value:180000,
        pnl:30000,
        memo:"",
        createdAt:"2026-11-30T12:00:00.000Z",
        updatedAt:"2026-11-30T12:00:00.000Z"
      }
    );

    return {data,bank1,bank2,stock};
  }

  function makeStorage(data,options = {}) {
    const values = new Map([["pam2",JSON.stringify(data)]]);
    const calls = [];

    return {
      values,
      calls,
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        calls.push({key,value});
        if (options.failBackup && key === "pam2_pre_histedit") {
          throw new Error("バックアップ書き込み失敗");
        }
        if (options.failSave && key === "pam2") {
          throw new Error("本体書き込み失敗");
        }
        values.set(key,String(value));
      }
    };
  }

  function save(data,accountId,changes,options = {}) {
    const storage = makeStorage(data,options);
    const result = saveAccountHistoryEditsS20(
      data,
      accountId,
      changes,
      storage,
      saveTime
    );
    return {storage,result};
  }

  function snapshotChange(id,fields) {
    return {collection:"snapshots",action:"update",id,fields};
  }

  function snapshotAdd(fields) {
    return {collection:"snapshots",action:"add",fields};
  }

  function holdingChange(id,fields) {
    return {collection:"holdings",action:"update",id,fields};
  }

  function holdingAdd(fields) {
    return {collection:"holdings",action:"add",fields};
  }

  runTest("S20a 22-9-1：口座全体の履歴を1件編集",() => {
    const {data,bank1} = makeData();
    const beforeOther = JSON.stringify(
      data.snapshots.find(item => item.id === "S20-B1-1")
    );
    const {storage,result} = save(data,bank1.id,[
      snapshotChange("S20-B1-2",{value:"250000"})
    ]);

    assert(result.ok,"B1の履歴を保存できる必要があります。");
    const updated = result.data.snapshots.find(
      item => item.id === "S20-B1-2"
    );
    assert(updated.value === 250000 && updated.updatedAt === saveTime,
      "対象行のvalueとupdatedAtだけを更新する必要があります。");
    assert(updated.recordedAt === "2026-11-30T12:00:00.000Z" &&
      updated.asOfDate === "2026-11-30" &&
      updated.memo === "B1-11月",
      "id・recordedAt・日付・memoを保持する必要があります。");
    assert(JSON.stringify(
      result.data.snapshots.find(item => item.id === "S20-B1-1")
    ) === beforeOther,"同じ口座の別日付の行を変更してはいけません。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 1,
      "pam2への書き込みは1回である必要があります。");
  });

  runTest("S20a 22-9-2：過去日付の履歴を追加",() => {
    const {data,bank1} = makeData();
    const {result} = save(data,bank1.id,[
      snapshotAdd({
        asOfDate:"2026-09-30",
        value:"150000",
        memo:"追加"
      })
    ]);

    assert(result.ok,"過去日付の履歴を追加できる必要があります。");
    assert(result.data.snapshots.filter(
      item => item.accountId === bank1.id
    ).length === 3,"B1の履歴件数は2+1=3件になる必要があります。");
    assert(data.snapshots.length + 1 === result.data.snapshots.length,
      "既存の履歴を変更せず1件だけ追加する必要があります。");
  });

  runTest("S20a 22-9-3：既存日付と重なる追加を拒否",() => {
    const {data,bank1} = makeData();
    const {storage,result} = save(data,bank1.id,[
      snapshotAdd({asOfDate:"2026-11-30",value:"300000"})
    ]);

    assert(!result.ok && result.errors.length > 0,
      "既存と同じ口座・日付の追加をエラーにする必要があります。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 0,
      "エラー時はpam2へ書き込んではいけません。");
    assert(storage.values.get("pam2") === JSON.stringify(data),
      "エラー時に保存データを変更してはいけません。");
  });

  runTest("S20a 追加指示：同じ変更内の同日追加を拒否",() => {
    const {data,bank1} = makeData();
    const checked = validateAccountHistoryEditsS20(data,bank1.id,[
      snapshotAdd({asOfDate:"2026-12-31",value:"100"}),
      snapshotAdd({asOfDate:"2026-12-31",value:"200"})
    ]);

    assert(checked.errors.length > 0,
      "同じ変更内で同日を2件追加するとエラーにする必要があります。");
  });

  runTest("S20a 22-9-4：1行でもエラーなら全件保存しない",() => {
    const {data,bank1} = makeData();
    const {storage,result} = save(data,bank1.id,[
      snapshotChange("S20-B1-1",{value:"110000"}),
      snapshotChange("S20-B1-2",{memo:"変更"}),
      snapshotAdd({asOfDate:"2026-12-31"})
    ]);

    assert(!result.ok && result.errors.length > 0,
      "必須valueがない追加行をエラーにする必要があります。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 0,
      "一部だけ保存してはいけません。");
    assert(storage.values.get("pam2") === JSON.stringify(data),
      "エラー時は全件を変更前のままにする必要があります。");
  });

  runTest("S20a 22-9-5：別口座の履歴を混ぜない",() => {
    const {data,bank1} = makeData();
    const {storage,result} = save(data,bank1.id,[
      snapshotChange("S20-B1-1",{value:"110000"}),
      snapshotChange("S20-B2-1",{value:"60000"})
    ]);

    assert(!result.ok && result.errors.length > 0,
      "別口座の履歴が混在したらエラーにする必要があります。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 0,
      "別口座混在時は保存してはいけません。");
  });

  runTest("S20a 22-9-6：snapshotsとholdingsを同時追加",() => {
    const {data,stock} = makeData();
    const beforeSnapshotCount = data.snapshots.length;
    const beforeHoldingCount = data.holdings.length;
    const {result} = save(data,stock.id,[
      snapshotAdd({
        asOfDate:"2026-12-31",
        value:"350000",
        effectivePrincipal:"300000",
        pnl:"50000",
        realizedPnlTotal:"",
        cash:"10000",
        memo:"口座全体"
      }),
      holdingAdd({
        asOfDate:"2026-12-31",
        name:"商品C",
        wrapper:"iDeCo",
        kind:"投信",
        value:"120000",
        quantity:"12",
        costBasis:"100000",
        pnl:"20000"
      }),
      holdingAdd({
        asOfDate:"2026-12-31",
        name:"商品D",
        wrapper:"iDeCo",
        kind:"投信",
        value:"80000",
        quantity:"8",
        costBasis:"70000",
        pnl:"10000"
      })
    ]);

    assert(result.ok,"口座全体と商品別を同時に追加できる必要があります。");
    assert(result.data.snapshots.length === beforeSnapshotCount + 1,
      "snapshotsは口座全体の行を1件だけ追加する必要があります。");
    assert(result.data.holdings.length === beforeHoldingCount + 2,
      "holdingsは既存2件に2件を追加して4件になる必要があります。");
    const addedSnapshot = result.data.snapshots.find(item =>
      item.accountId === stock.id && item.asOfDate === "2026-12-31"
    );
    assert(addedSnapshot.value === 350000,
      "口座全体のvalueは手入力の350,000円を保持する必要があります。");
    assert(addedSnapshot.value !== 120000 + 80000,
      "商品別の合計から口座全体のvalueを計算してはいけません。");
  });

  runTest("S20a 22-9-7：holdingsの識別項目は変更不可",() => {
    const {data,stock} = makeData();
    const {storage,result} = save(data,stock.id,[
      holdingChange("S20-K1-A",{name:"変更後の商品A"})
    ]);

    assert(!result.ok && result.errors.length > 0,
      "商品名の変更をエラーにする必要があります。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 0,
      "識別項目の変更時は保存してはいけません。");
  });

  runTest("S20a 22-9-8a：バックアップ書き込み失敗",() => {
    const {data,bank1} = makeData();
    const {storage,result} = save(
      data,
      bank1.id,
      [snapshotChange("S20-B1-2",{value:"250000"})],
      {failBackup:true}
    );

    assert(!result.ok,"バックアップ失敗時は保存失敗を返す必要があります。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 0,
      "バックアップ失敗時はpam2を書き込んではいけません。");
    assert(storage.values.get("pam2") === JSON.stringify(data),
      "バックアップ失敗時に本体データを変更してはいけません。");
  });

  runTest("S20a 22-9-8b：本体書き込み失敗",() => {
    const {data,bank1} = makeData();
    const {storage,result} = save(
      data,
      bank1.id,
      [snapshotChange("S20-B1-2",{value:"250000"})],
      {failSave:true}
    );

    assert(!result.ok,"本体書き込み失敗を返す必要があります。");
    assert(storage.values.get("pam2") === JSON.stringify(data),
      "本体書き込み失敗時は保存データが変更前のままである必要があります。");
    assert(storage.values.get("pam2_pre_histedit") === JSON.stringify(data),
      "バックアップには変更前データが入る必要があります。");
  });

  runTest("S20a 22-9-8c：成功時はバックアップ1回・本体1回",() => {
    const {data,bank1} = makeData();
    const {storage,result} = save(
      data,
      bank1.id,
      [snapshotChange("S20-B1-2",{value:"250000"})]
    );

    assert(result.ok,"正常時は保存できる必要があります。");
    assert(storage.values.get("pam2_pre_histedit") === JSON.stringify(data),
      "バックアップに旧データを保存する必要があります。");
    assert(storage.calls.filter(item =>
      item.key === "pam2_pre_histedit"
    ).length === 1,"バックアップ書き込みは1回である必要があります。");
    assert(storage.calls.filter(item =>
      item.key === "pam2"
    ).length === 1,"pam2書き込みは1回である必要があります。");
  });

  runTest("S20a 22-9-9：対象外コレクションを変更しない",() => {
    const {data,bank1} = makeData();
    const names = [
      "fxPositions",
      "fxRates",
      "fxSwapLedger",
      "loans",
      "loanSnapshots",
      "contributionPlans",
      "contributions",
      "saleChecks",
      "cashflowRules",
      "cashflowRecords",
      "cashflowFamilies",
      "cashflowCategories",
      "cashflowCards",
      "cashflowCardTotals"
    ];
    const before = Object.fromEntries(names.map(name => [
      name,
      JSON.stringify(data[name])
    ]));
    const beforeTotals = calculateCategoryTotals(data);
    const {result} = save(data,bank1.id,[
      snapshotChange("S20-B1-2",{value:"250000"})
    ]);

    assert(result.ok,"履歴編集を保存できる必要があります。");
    for (const name of names) {
      assert(JSON.stringify(result.data[name]) === before[name],
        name + "を変更してはいけません。");
    }
    const afterTotals = calculateCategoryTotals(result.data);
    for (const category of ["fx","stock","crypto"]) {
      assert(JSON.stringify(afterTotals[category]) ===
        JSON.stringify(beforeTotals[category]),
        category + "分類の集計を変更してはいけません。");
    }
  });

  runTest("S20a 22-9-10：初期データの読み込みで値を変更しない",() => {
    const initial = createInitialData();
    const raw = JSON.stringify(initial);
    const storage = {
      getItem(key) {
        return key === "pam2" ? raw : null;
      },
      setItem() {
        throw new Error("読み込みテストで保存してはいけません。");
      }
    };
    const loaded = loadData(storage);

    assert(JSON.stringify(loaded) === raw,
      "初期データの読み込みで値を変更してはいけません。");
  });

  runTest("S20a 追加指示：iDeCoの同日3件からID指定で1件だけ編集",() => {
    const {data,stock} = makeData();
    const beforeGroup = data.snapshots
      .filter(item => item.accountId === stock.id &&
        item.asOfDate === "2026-11-26");
    const beforeSiblings = JSON.stringify(
      beforeGroup.filter(item => item.id !== "DUP-2")
    );
    const beforeTarget = JSON.parse(JSON.stringify(
      beforeGroup.find(item => item.id === "DUP-2")
    ));
    const {result} = save(data,stock.id,[
      snapshotChange("DUP-2",{value:"250000"})
    ]);

    assert(result.ok,"既存の同日重複があっても1件だけ編集できる必要があります。");
    const after = result.data.snapshots
      .filter(item => item.accountId === stock.id &&
        item.asOfDate === "2026-11-26");
    assert(after.length === 3,"同日の3件を保持する必要があります。");
    const updated = after.find(item => item.id === "DUP-2");
    assert(updated.value === 250000 && updated.updatedAt === saveTime,
      "ID指定した1件のvalueとupdatedAtだけを更新する必要があります。");
    const comparableUpdated = {...updated};
    delete comparableUpdated.value;
    delete comparableUpdated.updatedAt;
    delete beforeTarget.value;
    delete beforeTarget.updatedAt;
    assert(JSON.stringify(comparableUpdated) === JSON.stringify(beforeTarget),
      "対象行もvalueとupdatedAt以外を変更してはいけません。");
    assert(JSON.stringify(after.filter(item => item.id !== "DUP-2")) ===
      beforeSiblings,"同じグループの他の2件を変更してはいけません。");
  });

  runTest("S20b 表形式：銀行口座の履歴を日付順に表示し、口座を分離",() => {
    const {data,bank1,bank2} = makeData();
    const originalData = appData;

    try {
      appData = data;
      accountHistoryEditStateS20 = {
        accountId:bank1.id,
        changes:new Map(),
        errors:[],
        message:""
      };
      const section = renderAccountHistoryEditSectionS20(bank1);
      const rows = section.querySelectorAll(".history-edit-row");

      assert(rows.length === 2,
        "選択した銀行口座の履歴2行だけを表示する必要があります。");
      assert(rows[0].dataset.historyRecordId === "S20-B1-2",
        "新しい日付の履歴を先に表示する必要があります。");
      assert(rows[1].dataset.historyRecordId === "S20-B1-1",
        "古い日付の履歴を後に表示する必要があります。");
      assert(section.querySelector(".account-history-edit-table"),
        "FX履歴と同じ表形式で表示する必要があります。");
      assert(!section.textContent.includes("B2"),
        "別の銀行口座の履歴を表示してはいけません。");
      assert(data.snapshots.some(item =>
        item.accountId === bank2.id
      ),"テスト用の別口座データが存在する必要があります。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20b 表形式：株式口座の編集列",() => {
    const {data,stock} = makeData();
    const originalData = appData;

    try {
      appData = data;
      accountHistoryEditStateS20 = {
        accountId:stock.id,
        changes:new Map(),
        errors:[],
        message:""
      };
      const section = renderAccountHistoryEditSectionS20(stock);
      const row = section.querySelector(".history-edit-row");
      const fields = Array.from(row.querySelectorAll("[data-history-field]"))
        .map(cell => cell.dataset.historyField);

      for (const field of [
        "asOfDate",
        "value",
        "effectivePrincipal",
        "pnl",
        "realizedPnlTotal",
        "cash",
        "memo"
      ]) {
        assert(fields.includes(field),
          "株式口座の表に" + field + "列が必要です。");
      }
      assert(row.dataset.historyRecordId === "DUP-1" ||
        row.dataset.historyRecordId === "DUP-2" ||
        row.dataset.historyRecordId === "DUP-3",
        "株式口座の履歴を表示する必要があります。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20b 表形式：編集値とエラーを該当セルに表示",() => {
    const {data,bank1} = makeData();
    const originalData = appData;

    try {
      appData = data;
      accountHistoryEditStateS20 = {
        accountId:bank1.id,
        changes:new Map(),
        errors:[],
        message:""
      };
      const snapshot = data.snapshots.find(item =>
        item.id === "S20-B1-2"
      );
      setAccountHistoryEditPendingValueS20(snapshot,"value","275000");
      const section = renderAccountHistoryEditSectionS20(bank1);
      const row = Array.from(section.querySelectorAll(".history-edit-row"))
        .find(item => item.dataset.historyRecordId === "S20-B1-2");
      const valueCell = row.querySelector('[data-history-field="value"]');

      assert(valueCell.textContent.replace(/,/g,"").includes("275000"),
        "編集した値を表のセルに表示する必要があります。");
      appendAccountHistoryEditErrorsS20(section,[
        {
          recordId:"S20-B1-2",
          field:"value",
          message:"評価額の入力を確認してください。"
        }
      ]);

      assert(valueCell.querySelector(".fx-history-cell-error").textContent
        .includes("評価額の入力を確認してください。"),
        "エラー理由を該当セルに表示する必要があります。");
      assert(valueCell.textContent.replace(/,/g,"").includes("275000"),
        "エラー表示後も編集値を保持する必要があります。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20b 表形式：保存後にセルの表示値を更新",() => {
    const {data,bank1} = makeData();
    const originalData = appData;

    try {
      appData = data;
      accountHistoryEditStateS20 = {
        accountId:bank1.id,
        changes:new Map(),
        errors:[],
        message:""
      };
      const storage = makeStorage(data);
      const result = saveAccountHistoryEditFromUiS20(
        bank1.id,
        [snapshotChange("S20-B1-2",{value:"275000"})],
        storage
      );

      assert(result.ok,"一括編集の保存に成功する必要があります。");
      assert(appData.snapshots.find(item =>
        item.id === "S20-B1-2"
      ).value === 275000,"アプリ内データを保存後の値に更新する必要があります。");

      const section = renderAccountHistoryEditSectionS20(bank1);
      const row = Array.from(section.querySelectorAll(".history-edit-row"))
        .find(item => item.dataset.historyRecordId === "S20-B1-2");
      const valueCell = row.querySelector('[data-history-field="value"]');

      assert(valueCell.textContent.replace(/,/g,"").includes("275000"),
        "再描画後に保存した値を表示する必要があります。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20b 表形式：銀行の今日追加ボタンと表内日付",() => {
    const {data,bank1} = makeData();
    const originalData = appData;
    try {
      appData = data;
      accountHistoryEditStateS20 = {accountId:bank1.id,changes:new Map(),errors:[],message:""};
      const section = renderAccountHistoryEditSectionS20(bank1);
      const addButton = section.querySelector('[data-history-add-target="snapshots"]');
      assert(addButton && addButton.textContent === "今日追加",
        "銀行の履歴表の下に今日追加ボタンが必要です。");
      assert(addButton.parentElement.previousElementSibling.classList.contains("fx-history-table-wrap"),
        "銀行の今日追加ボタンは履歴表の直下に置く必要があります。");
      addButton.click();
      const row = section.querySelector(
        ".account-history-edit-table tbody .account-history-edit-new-row"
      );
      const dateInput = row.querySelector('input[data-history-field="asOfDate"]');
      assert(dateInput && dateInput.type === "date" && dateInput.required,
        "銀行の追加行で対象日を直接入力できる必要があります。");
      assert(dateInput.value === getAccountHistoryEditTodayS20(),
        "今日追加した行の日付は今日である必要があります。");
      const changes = collectAccountHistoryEditChangesS20(section);
      assert(changes.length === 1 &&
        changes[0].fields.asOfDate === getAccountHistoryEditTodayS20(),
        "表内の日付を追加データとして収集する必要があります。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20c 22-5：商品別一覧は選択口座だけを別表に表示",() => {
    const {data,stock} = makeData();
    const otherStock = data.accounts.find(item => item.name === "楽天証券");
    data.holdings.push({
      id:"S20-OTHER-HOLDING",accountId:otherStock.id,asOfDate:"2026-11-30",
      name:"別口座の商品",wrapper:"NISA成長",kind:"投信",value:999999,
      quantity:1,costBasis:900000,pnl:99999,memo:"別口座"
    });
    const originalData = appData;
    try {
      appData = data;
      accountHistoryEditStateS20 = {accountId:stock.id,changes:new Map(),errors:[],message:""};
      const section = renderAccountHistoryEditSectionS20(stock);
      const table = section.querySelector(".account-history-holdings-table");
      const rows = table.querySelectorAll("tbody .history-edit-row");
      assert(rows.length === 2,"選択口座の商品別2件だけを表示する必要があります。");
      assert(!table.textContent.includes("別口座の商品"),"別口座の商品を混ぜてはいけません。");
      const fields = Array.from(rows[0].querySelectorAll("[data-history-field]"))
        .map(cell => cell.dataset.historyField);
      for (const field of ["value","costBasis","pnl","quantity","kind","memo"]) {
        assert(fields.includes(field),"商品別表に" + field + "列が必要です。");
      }
      assert(!rows[0].querySelector('[data-history-field="name"]') &&
        !rows[0].querySelector('[data-history-field="wrapper"]'),
        "既存行の商品名とwrapperは編集できてはいけません。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20c 22-5：既存商品の評価額を編集して保存",() => {
    const {data,stock} = makeData();
    const originalData = appData;
    try {
      appData = data;
      accountHistoryEditStateS20 = {accountId:stock.id,changes:new Map(),errors:[],message:""};
      const holding = data.holdings.find(item => item.id === "S20-K1-A");
      setAccountHistoryEditPendingValueS20(holding,"value","125000");
      const section = renderAccountHistoryEditSectionS20(stock);
      const row = Array.from(section.querySelectorAll(".account-history-holdings-table .history-edit-row"))
        .find(item => item.dataset.historyRecordId === holding.id);
      assert(row.querySelector('[data-history-field="value"]').textContent.replace(/,/g,"").includes("125000"),
        "編集した評価額を商品別表に表示する必要があります。");
      const changes = collectAccountHistoryEditChangesS20(section);
      assert(changes.length === 1 && changes[0].collection === "holdings",
        "既存商品の変更をholdingsとして収集する必要があります。");
      const {result} = save(data,stock.id,changes);
      assert(result.ok,"既存商品の評価額を保存できる必要があります。");
      const updated = result.data.holdings.find(item => item.id === holding.id);
      assert(updated.value === 125000 && updated.updatedAt === saveTime,
        "評価額とupdatedAtを更新する必要があります。");
      assert(updated.name === holding.name && updated.wrapper === holding.wrapper &&
        updated.asOfDate === holding.asOfDate,
        "商品名・wrapper・対象日は維持する必要があります。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20c 22-5：口座全体と商品別の今日追加ボタン・日付入力",() => {
    const {data,stock} = makeData();
    const originalData = appData;
    try {
      appData = data;
      accountHistoryEditStateS20 = {accountId:stock.id,changes:new Map(),errors:[],message:""};
      const section = renderAccountHistoryEditSectionS20(stock);
      const snapshotButton = section.querySelector('[data-history-add-target="snapshots"]');
      const holdingButton = section.querySelector('[data-history-add-target="holdings"]');
      assert(snapshotButton && snapshotButton.textContent === "今日追加",
        "口座全体の表の下に今日追加ボタンが必要です。");
      assert(holdingButton && holdingButton.textContent === "今日追加",
        "商品別の表の下に独立した今日追加ボタンが必要です。");
      assert(snapshotButton.parentElement.previousElementSibling.classList.contains("fx-history-table-wrap"),
        "口座全体の今日追加ボタンは口座全体の表の直下に置く必要があります。");
      assert(holdingButton.parentElement.previousElementSibling.classList.contains("fx-history-table-wrap"),
        "商品別の今日追加ボタンは商品別の表の直下に置く必要があります。");

      snapshotButton.click();
      holdingButton.click();
      const snapshotRow = section.querySelector(
        '.account-history-edit-table tbody .account-history-edit-new-row'
      );
      const holdingRow = section.querySelector(
        '.account-history-holdings-table tbody .account-history-edit-new-row'
      );
      const snapshotDate = snapshotRow.querySelector('input[data-history-field="asOfDate"]');
      const holdingDate = holdingRow.querySelector('input[data-history-field="asOfDate"]');
      assert(snapshotDate && snapshotDate.type === "date" && snapshotDate.required,
        "口座全体の追加行に必須の日付入力が必要です。");
      assert(holdingDate && holdingDate.type === "date" && holdingDate.required,
        "商品別の追加行に必須の日付入力が必要です。");
      assert(snapshotDate.value === getAccountHistoryEditTodayS20() &&
        holdingDate.value === getAccountHistoryEditTodayS20(),
        "今日追加ボタンは今日の日付を初期入力する必要があります。");

      snapshotDate.value = "2026-12-31";
      snapshotDate.dispatchEvent(new Event("change"));
      assert(holdingDate.value === "2026-12-31",
        "どちらかの表の日付を変えたら、追加行の日付を共通化する必要があります。");

      snapshotRow.querySelector('input[data-history-field="value"]').value = "350000";
      const values = {
        name:"商品C",wrapper:"iDeCo",kind:"投信",value:"120000",
        quantity:"12",costBasis:"100000",pnl:"20000",memo:""
      };
      for (const [field,value] of Object.entries(values)) {
        holdingRow.querySelector('input[data-history-field="' + field + '"]').value = value;
      }
      const changes = collectAccountHistoryEditChangesS20(section);
      assert(changes.length === 2,"口座全体1行と商品別1行を収集する必要があります。");
      const snapshot = changes.find(item => item.collection === "snapshots");
      const holding = changes.find(item => item.collection === "holdings");
      assert(snapshot && holding,"snapshotsとholdingsを分けて収集する必要があります。");
      assert(snapshot.fields.asOfDate === "2026-12-31" &&
        holding.fields.asOfDate === "2026-12-31",
        "両方の追加行に表内で入力した共通対象日を渡す必要があります。");
      const {result} = save(data,stock.id,changes);
      assert(result.ok,"口座全体と商品別を同時に保存できる必要があります。");
      const savedSnapshot = result.data.snapshots.find(item =>
        item.accountId === stock.id && item.asOfDate === "2026-12-31"
      );
      const savedHolding = result.data.holdings.find(item =>
        item.accountId === stock.id && item.asOfDate === "2026-12-31" &&
        item.name === "商品C"
      );
      assert(savedSnapshot.value === 350000 && savedHolding.value === 120000,
        "口座全体と商品別の手入力値をそれぞれ保存する必要があります。");
      assert(savedSnapshot.value !== savedHolding.value,
        "口座全体のvalueを商品別から計算してはいけません。");
    } finally {
      appData = originalData;
    }
  });

  runTest("S20c 22-9-6：既存holdings35件を保持して同時追加",() => {
    const {data,stock} = makeData();
    data.snapshots = data.snapshots.filter(item => item.accountId !== stock.id);
    data.snapshots.push({
      id:"S20-K1-SNAPSHOT",accountId:stock.id,asOfDate:"2026-11-30",
      recordedAt:"2026-11-30T12:00:00.000Z",value:300000,
      cumulativeInvested:null,effectivePrincipal:300000,pnl:0,
      realizedPnlTotal:null,realizedPnlDaily:null,cash:null,swapTotal:null,
      requiredMargin:null,principal:null,memo:"口座全体",
      createdAt:"2026-11-30T12:00:00.000Z",updatedAt:"2026-11-30T12:00:00.000Z"
    });
    for (let index = 0; index < 33; index += 1) {
      data.holdings.push({
        id:"S20-K1-EXTRA-" + index,accountId:stock.id,asOfDate:"2026-11-30",
        name:"既存商品" + index,wrapper:"iDeCo",kind:"投信",
        recordedAt:"2026-11-30T12:00:00.000Z",
        createdAt:"2026-11-30T12:00:00.000Z",
        updatedAt:"2026-11-30T12:00:00.000Z",
        quantity:index + 1,costBasis:100000 + index,value:110000 + index,
        pnl:10000,memo:"既存"
      });
    }
    const existing = data.holdings.filter(item => item.accountId === stock.id)
      .map(item => JSON.parse(JSON.stringify(item)));
    assert(existing.length === 35,"保存前の既存holdingsは35件である必要があります。");
    const {result} = save(data,stock.id,[
      snapshotAdd({
        asOfDate:"2026-12-31",value:"350000",
        effectivePrincipal:"300000",pnl:"50000"
      }),
      holdingAdd({
        asOfDate:"2026-12-31",name:"新商品C",wrapper:"iDeCo",
        kind:"投信",value:"120000"
      }),
      holdingAdd({
        asOfDate:"2026-12-31",name:"新商品D",wrapper:"iDeCo",
        kind:"投信",value:"80000"
      })
    ]);
    assert(result.ok,"口座全体1件と商品別2件を同時追加できる必要があります。");
    const afterExisting = result.data.holdings
      .filter(item => existing.some(before => before.id === item.id));
    assert(afterExisting.length === 35,"既存holdings35件をすべて残す必要があります。");
    assert(JSON.stringify(afterExisting) === JSON.stringify(existing),
      "既存holdings35件の内容を変更してはいけません。");
    assert(result.data.holdings.filter(item => item.accountId === stock.id).length === 37,
      "holdingsは35+2=37件になる必要があります。");
    assert(result.data.snapshots.filter(item => item.accountId === stock.id).length === 2,
      "snapshotsは既存1+1=2件になる必要があります。");
    const addedSnapshot = result.data.snapshots.find(item =>
      item.accountId === stock.id && item.asOfDate === "2026-12-31"
    );
    assert(addedSnapshot.value === 350000 &&
      addedSnapshot.value !== 120000 + 80000,
      "口座全体のvalueは手入力の350,000円を保持し、商品別合計から計算してはいけません。");
  });

  runTest("S20c 22-5：同じ口座・日付・商品名・wrapperの追加を拒否",() => {
    const {data,stock} = makeData();
    const {storage,result} = save(data,stock.id,[
      holdingAdd({
        asOfDate:"2026-11-30",name:"商品A",wrapper:"iDeCo",
        kind:"投信",value:"120000"
      })
    ]);
    assert(!result.ok && result.errors.length > 0,
      "既存商品と同じ識別項目の追加をエラーにする必要があります。");
    assert(storage.calls.filter(item => item.key === "pam2").length === 0,
      "重複エラー時は保存してはいけません。");
  });

}
