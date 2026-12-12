"use strict";

/* ---------- S11b 株式OCRの比較・保存テスト ---------- */

function stockOcrMakeCompareHoldingTest(
  id,accountId,name,wrapper,asOfDate,value,costBasis,pnl,quantity = null
) {
  return {
    id,
    accountId,
    name,
    wrapper,
    kind:"投信",
    asOfDate,
    recordedAt:asOfDate + "T10:00:00.000Z",
    value,
    quantity,
    costBasis,
    pnl,
    memo:"",
    createdAt:asOfDate + "T10:00:00.000Z",
    updatedAt:asOfDate + "T10:00:00.000Z"
  };
}

function stockOcrMakeCompareCardTest(
  name,wrapper,value,costBasis,pnl,quantity = null
) {
  return {
    status:"recognized",
    resolution:"exact",
    selected:true,
    name,
    wrapper,
    kind:"投信",
    value,
    costBasis,
    pnl,
    quantity
  };
}

function stockOcrMakeCompareDataTest(holdings,snapshots = []) {
  return {
    accounts:[{id:"account-a",category:"stock",name:"架空証券口座"}],
    holdings,
    snapshots
  };
}

function stockOcrWithFakeStorageTest(initialRaw,callback) {
  const originalDescriptor =
    Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  const values = new Map();

  if (initialRaw !== null) {
    values.set(STORAGE_KEY,initialRaw);
  }

  Object.defineProperty(globalThis,"localStorage",{
    configurable:true,
    enumerable:originalDescriptor
      ? originalDescriptor.enumerable
      : true,
    writable:true,
    value:{
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        values.set(key,String(value));
      },
      removeItem(key) {
        values.delete(key);
      }
    }
  });

  try {
    return callback(values);
  } finally {
    if (originalDescriptor) {
      Object.defineProperty(
        globalThis,"localStorage",originalDescriptor
      );
    } else {
      delete globalThis.localStorage;
    }
  }
}

function registerStockOcrComparisonTests(context) {
  const {assert,runTest} = context;

  runTest("S11b比較①：取得額の減少",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-a","account-a","架空ファンドA",
      "NISAつみたて","2026-10-31",90000,100000,-10000
    );
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドA","NISAつみたて",60000,70000,-10000
    );

    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),"account-a",[card],"2026-11-30"
    );

    assert(result.cards[0].costDifference === -30000,
      "取得額の差が-30,000円になっていません。");
    assert(result.cards[0].comparison === "cost-decrease",
      "取得額の減少として判定されていません。");
  });

  runTest("S11b比較②：評価額のみの変化と数量差",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-b","account-a","架空ファンドB",
      "特定","2026-10-31",100000,100000,0,10
    );
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドB","特定",110000,100000,10000,12
    );

    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),"account-a",[card],"2026-11-30"
    );

    assert(result.cards[0].comparison === "value-change",
      "取得額が同じ場合に評価額のみの変化になっていません。");
    assert(result.cards[0].quantityDifference === 2,
      "数量差が+2になっていません。");
  });

  runTest("S11b比較③：取得額の大幅増加",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-c","account-a","架空ファンドC",
      "NISA成長","2026-10-31",100000,100000,0
    );
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドC","NISA成長",160000,160000,0
    );

    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),"account-a",[card],"2026-11-30"
    );

    assert(result.cards[0].costDifference === 60000,
      "取得額の増加が60,000円になっていません。");
    assert(result.cards[0].wrapperWarning === false,
      "取得額の増加に対するwrapper警告が無効になっていません。");
  });

  runTest("S11b比較④：取得額がnullの場合",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-d","account-a","架空ファンドD",
      "特定","2026-10-31",100000,null,null
    );
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドD","特定",90000,null,null
    );

    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),"account-a",[card],"2026-11-30"
    );

    assert(result.cards[0].comparison === "unavailable",
      "取得額が不明な場合に比較不能になっていません。");
    assert(result.cards[0].costDifference === null,
      "取得額が不明なのに差額が計算されています。");
  });

  runTest("S11b比較⑤：新商品・類似候補・消失商品",() => {
    const previous = [
      stockOcrMakeCompareHoldingTest(
        "previous-e","account-a","架空インデックスファンド",
        "特定","2026-10-31",100000,90000,10000
      ),
      stockOcrMakeCompareHoldingTest(
        "previous-f","account-a","架空バランスファンド",
        "特定","2026-10-31",50000,50000,0
      )
    ];
    const exactCard = stockOcrMakeCompareCardTest(
      "架空インデックスファンド","特定",110000,100000,10000
    );
    const similarCard = stockOcrMakeCompareCardTest(
      "架空バランスファンド改","特定",60000,60000,0
    );

    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest(previous),"account-a",
      [exactCard,similarCard],"2026-11-30"
    );

    assert(result.cards[1].comparison === "new",
      "一致する商品がないカードが新商品として判定されていません。");
    assert(result.cards[1].similarNames.length > 0,
      "類似商品名の候補が表示されていません。");
    assert(result.missingHoldings.length === 1,
      "今回のカードにない過去商品が1件検出されていません。");
    assert(result.missingHoldings[0].name === "架空バランスファンド",
      "消失候補の商品名が一致しません。");
  });

  runTest("S11b候補：商品名のl/i誤認識を候補表示",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-ispace","account-a","iSpace",
      "特定","2026-10-31",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "lSpace","特定",110000,100000,10000
    );
    const data = stockOcrMakeCompareDataTest([previous]);

    const result = stockOcrCompareCardsStock(
      data,"account-a",[card],"2026-11-30"
    );

    assert(result.cards[0].name === "lSpace",
      "候補表示だけでOCRの商品名が自動変更されています。");
    assert(result.cards[0].similarNames.includes("iSpace"),
      "既存商品名 iSpace が類似候補として検出されていません。");
    assert(result.cards[0].nameCandidates.includes("iSpace"),
      "既存商品名 iSpace が商品名候補ボタン用に渡されていません。");
  });

  runTest("S11b前回比較①：前回・今回・増減の合計",() => {
    const previous = [
      stockOcrMakeCompareHoldingTest(
        "previous-total-a","account-a","架空商品A",
        "特定","2026-11-10",2500000,2400000,100000
      ),
      stockOcrMakeCompareHoldingTest(
        "previous-total-b","account-a","架空商品B",
        "特定","2026-11-10",3246195,3000000,246195
      )
    ];
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空商品A","特定",3000000,2900000,100000
      ),
      stockOcrMakeCompareCardTest(
        "架空商品B","特定",3403368,3200000,203368
      )
    ];
    const result = stockOcrCalculateHoldingsTotalComparisonStock(
      stockOcrMakeCompareDataTest(previous),
      "account-a",
      cards,
      "2026-11-19"
    );

    assert(result.status === "calculated",
      "確定済みカードの比較状態が算出になっていません。");
    assert(result.previousDate === "2026-11-10",
      "前回対象日が2026-11-10ではありません。");
    assert(result.previousTotal === 5746195,
      "前回合計が5,746,195円ではありません。");
    assert(result.currentTotal === 6403368,
      "今回合計が6,403,368円ではありません。");
    assert(result.change === 657173,
      "増減が+657,173円ではありません。");
  });

  runTest("S11b前回比較②：前回記録なし",() => {
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空新商品","特定",120000,100000,20000
      )
    ];
    const result = stockOcrCalculateHoldingsTotalComparisonStock(
      stockOcrMakeCompareDataTest([]),
      "account-a",
      cards,
      "2026-11-19"
    );

    assert(result.status === "no-previous",
      "前回記録がない状態になっていません。");
    assert(result.previousDate === null && result.previousTotal === null,
      "前回記録がないのに前回日付・合計があります。");
    assert(result.currentTotal === 120000,
      "前回なしでも確定済みの今回合計が算出されていません。");
    assert(result.change === null,
      "前回記録がないのに増減が算出されています。");
  });

  runTest("S11b前回比較③：要確認が残る間は確定待ち",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-pending","account-a","架空商品","特定",
      "2026-11-10",100000,90000,10000
    );
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空商品","特定",110000,100000,10000
      ),
      {
        ...stockOcrMakeCompareCardTest(
          "架空別商品","特定",50000,50000,0
        ),
        status:"needs-confirmation"
      }
    ];
    const result = stockOcrCalculateHoldingsTotalComparisonStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",
      cards,
      "2026-11-19"
    );

    assert(result.status === "pending",
      "要確認カードがあるのに確定待ちになっていません。");
    assert(result.currentTotal === null && result.change === null,
      "要確認カードがあるのに今回合計または増減が表示可能になっています。");
  });

  runTest("S11b前回比較④：同日の保有記録を前回に含めない",() => {
    const holdings = [
      stockOcrMakeCompareHoldingTest(
        "oldest","account-a","架空商品","特定",
        "2026-09-30",50000,45000,5000
      ),
      stockOcrMakeCompareHoldingTest(
        "older","account-a","架空商品","特定",
        "2026-10-31",100000,90000,10000
      ),
      stockOcrMakeCompareHoldingTest(
        "latest-a","account-a","架空商品A","特定",
        "2026-11-10",100000,90000,10000
      ),
      stockOcrMakeCompareHoldingTest(
        "latest-b","account-a","架空商品B","特定",
        "2026-11-10",25000,20000,5000
      ),
      stockOcrMakeCompareHoldingTest(
        "same-day","account-a","架空商品","特定",
        "2026-11-19",200000,180000,20000
      ),
      stockOcrMakeCompareHoldingTest(
        "other-account","account-b","別口座商品","特定",
        "2026-11-10",900000,800000,100000
      )
    ];
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空商品","特定",175000,165000,10000
      )
    ];
    const data = stockOcrMakeCompareDataTest(holdings);
    data.accounts.push({
      id:"account-b",category:"stock",name:"別の架空口座"
    });
    const result = stockOcrCalculateHoldingsTotalComparisonStock(
      data,
      "account-a",
      cards,
      "2026-11-19"
    );

    assert(result.previousDate === "2026-11-10",
      "対象日より前の最新記録日を採用していません。");
    assert(result.previousTotal === 125000,
      "最新記録日の同一口座の保有だけを合計していません。");
    assert(result.change === 50000,
      "同日・別口座・古い記録を除外した増減が50,000円ではありません。");
  });

  runTest("S11b前回比較⑤：増減ゼロ",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-zero","account-a","架空商品","特定",
      "2026-11-10",100000,90000,10000
    );
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空商品","特定",100000,90000,10000
      )
    ];
    const result = stockOcrCalculateHoldingsTotalComparisonStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",
      cards,
      "2026-11-19"
    );

    assert(result.change === 0,
      "増減ゼロが0として算出されていません。");
  });

  runTest("S11b前回比較追加①：入力データを変更しない",() => {
    const data = stockOcrMakeCompareDataTest([
      stockOcrMakeCompareHoldingTest(
        "immutable-previous","account-a","架空商品","特定",
        "2026-11-10",100000,90000,10000
      )
    ]);
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空商品","特定",120000,110000,10000
      )
    ];
    const beforeData = JSON.stringify(data);
    const beforeCards = JSON.stringify(cards);

    stockOcrCalculateHoldingsTotalComparisonStock(
      data,"account-a",cards,"2026-11-19"
    );

    assert(JSON.stringify(data) === beforeData,
      "前回比較の計算で入力データが変更されています。");
    assert(JSON.stringify(cards) === beforeCards,
      "前回比較の計算でカードが変更されています。");
  });

  runTest("S11b前回比較⑥：旧合計突合の値を返さない",() => {
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([],[{
        accountId:"account-a",
        asOfDate:"2026-11-18",
        value:999999
      }]),
      "account-a",
      [stockOcrMakeCompareCardTest(
        "架空商品","特定",100000,90000,10000
      )],
      "2026-11-19"
    );

    for (const field of [
      "accountValue","accountSnapshotDate","difference",
      "differenceRate","differenceWarning","screenTotal",
      "screenTotalDifference","screenTotalMismatch"
    ]) {
      assert(!Object.prototype.hasOwnProperty.call(result,field),
        field + " が旧比較項目として残っています。");
    }
  });

  runTest("S11b前回比較⑧：3口座それぞれで比較できる",() => {
    const accounts = [
      {id:"rakuten",name:"楽天証券",category:"stock"},
      {id:"ideco",name:"iDeCo",category:"stock"},
      {id:"dc",name:"企業型DC",category:"stock"}
    ];

    for (const account of accounts) {
      const data = {
        accounts,
        holdings:[stockOcrMakeCompareHoldingTest(
          "previous-" + account.id,
          account.id,
          "架空商品-" + account.id,
          "特定",
          "2026-11-10",
          100000,
          90000,
          10000
        )],
        snapshots:[]
      };
      const card = stockOcrMakeCompareCardTest(
        "架空商品-" + account.id,
        "特定",
        120000,
        100000,
        20000
      );
      const result = stockOcrCompareCardsStock(
        data,account.id,[card],"2026-11-19"
      );

      assert(result.aggregateComparison.status === "calculated",
        account.name + " の合計比較が算出されていません。");
      assert(result.aggregateComparison.change === 20000,
        account.name + " の増減が20,000円ではありません。");
    }
  });

  runTest("S11b追補A⑨：楽天証券9カードの前回比較",() => {
    const previousValues = [
      1000000,500000,750000,1250000,600000,
      400000,500000,400000,346195
    ];
    const currentValues = [
      1100000,550000,800000,1350000,650000,
      450000,550000,500000,453368
    ];
    const holdings = previousValues.map((value,index) =>
      stockOcrMakeCompareHoldingTest(
        "previous-rakuten-" + index,
        "account-a",
        "架空楽天商品" + index,
        "特定",
        "2026-11-10",
        value,
        value,
        0
      )
    );
    const cards = currentValues.map((value,index) =>
      stockOcrMakeCompareCardTest(
        "架空楽天商品" + index,
        "特定",
        value,
        value,
        0
      )
    );
    const compareData = stockOcrMakeCompareDataTest(holdings);
    compareData.accounts[0].name = "楽天証券";
    const result = stockOcrCompareCardsStock(
      compareData,
      "account-a",
      cards,
      "2026-11-19"
    );

    assert(cards.length === 9,
      "楽天証券のテストカードが9件ではありません。");
    assert(result.aggregateComparison.previousTotal === 5746195,
      "9カードの前回合計が5,746,195円ではありません。");
    assert(result.aggregateComparison.currentTotal === 6403368,
      "9カードの今回合計が6,403,368円ではありません。");
    assert(result.aggregateComparison.change === 657173,
      "9カードの増減が657,173円ではありません。");
  });

  runTest("S11b保存①：同じ対象日の重複を追加しない",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.name === "楽天証券"
    );
    assert(account !== undefined,"楽天証券口座がありません。");

    data.holdings.push(stockOcrMakeCompareHoldingTest(
      "existing-i",account.id,"架空ファンドＡ",
      "NISAつみたて","2026-11-30",100000,90000,10000
    ));

    const raw = JSON.stringify(data);
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドA","NISAつみたて",110000,100000,10000
    );

    stockOcrWithFakeStorageTest(raw,values => {
      const result = saveStockOcrImportStock(
        account.id,"2026-11-30",[card],
        {idFactory:() => "unused-id"}
      );

      assert(result.saved === false,
        "同じ対象日の重複カードが保存扱いになっています。");
      assert(result.addedHoldings === 0,
        "重複カードが追加されています。");
      assert(values.get(STORAGE_KEY) === raw,
        "重複だけのときに保存データが変更されています。");
      assert(!values.has("pam2_pre_holdocr"),
        "追加がないのに一時バックアップが作成されています。");
    });
  });

  runTest("S11b保存②：追加保存とOCR原文の非保存",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.name === "楽天証券"
    );
    assert(account !== undefined,"楽天証券口座がありません。");

    const raw = JSON.stringify(data);
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドJ","NISAつみたて",60000,70000,-10000,10
    );

    stockOcrWithFakeStorageTest(raw,values => {
      const result = saveStockOcrImportStock(
        account.id,"2026-11-30",[card],
        {idFactory:() => "fictional-holding-j"}
      );

      assert(result.saved === true,"商品別保有が保存されていません。");
      assert(result.addedHoldings === 1,
        "追加された商品別保有が1件ではありません。");
      assert(values.has("pam2_pre_holdocr"),
        "保存前の一時バックアップがありません。");

      const saved = JSON.parse(values.get(STORAGE_KEY));
      const added = saved.holdings.find(item =>
        item.id === "fictional-holding-j"
      );

      assert(added !== undefined,"追加した商品別保有が見つかりません。");
      assert(added.value === 60000,"評価額が一致しません。");
      assert(added.costBasis === 70000,"取得額が一致しません。");
      assert(added.pnl === -10000,"評価損益が一致しません。");

      const savedText = values.get(STORAGE_KEY);
      const backupText = values.get("pam2_pre_holdocr");

      assert(!savedText.includes("safeLines"),
        "OCRの行情報が保存データに残っています。");
      assert(!savedText.includes("originalText"),
        "OCR原文が保存データに残っています。");
      assert(!backupText.includes("safeLines"),
        "OCRの行情報が一時バックアップに残っています。");
      assert(!backupText.includes("originalText"),
        "OCR原文が一時バックアップに残っています。");
    });
  });

  runTest("S11b保存③：保存失敗時に既存データを維持",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.name === "楽天証券"
    );
    assert(account !== undefined,"楽天証券口座がありません。");

    const raw = JSON.stringify(data);
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドK","NISA成長",80000,70000,10000
    );

    const originalValidate = globalThis.validateData;
    globalThis.validateData = () => {
      throw new Error("架空の保存検証エラー");
    };

    try {
      stockOcrWithFakeStorageTest(raw,values => {
        let rejected = false;
        try {
          saveStockOcrImportStock(
            account.id,"2026-11-30",[card],
            {idFactory:() => "fictional-holding-k"}
          );
        } catch (error) {
          rejected = true;
        }

        assert(rejected,"保存検証エラーが発生していません。");
        assert(values.get(STORAGE_KEY) === raw,
          "保存失敗時に既存データが変更されています。");
        assert(values.has("pam2_pre_holdocr"),
          "保存失敗時の一時バックアップがありません。");
      });
    } finally {
      globalThis.validateData = originalValidate;
    }
  });

  runTest("S11b前回比較⑦：口座全体snapshotの任意追加",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.name === "楽天証券"
    );
    assert(account !== undefined,"楽天証券口座がありません。");

    const raw = JSON.stringify(data);
    const cards = [
      stockOcrMakeCompareCardTest(
        "架空ファンドL1","NISAつみたて",70000,60000,10000
      ),
      stockOcrMakeCompareCardTest(
        "架空ファンドL2","特定",50000,40000,10000
      )
    ];

    stockOcrWithFakeStorageTest(raw,values => {
      const result = saveStockOcrImportStock(
        account.id,"2026-11-30",cards,
        {
          addAccountSnapshot:true,
          value:120000,
          effectivePrincipal:100000,
          pnl:5000,
          idFactory:(() => {
            let index = 0;
            return () => "fictional-snapshot-l-" + (++index);
          })()
        }
      );

      assert(result.addedSnapshot === true,
        "口座全体snapshotが追加されていません。");

      const saved = JSON.parse(values.get(STORAGE_KEY));
      const snapshot = saved.snapshots.find(item =>
        item.id === "fictional-snapshot-l-3"
      );

      assert(snapshot !== undefined,"snapshotが見つかりません。");
      assert(snapshot.value === 120000,
        "snapshotの評価額が120,000円ではありません。");
      assert(snapshot.effectivePrincipal === 100000,
        "snapshotの有効元本が100,000円ではありません。");
      assert(snapshot.pnl === 20000,
        "snapshotの評価損益が20,000円ではありません。");
      assert(snapshot.memo === "",
        "指定していないメモが追加されています。");
    });
  });

  runTest("S11b保存⑤：同日snapshotを追加し既存記録を保持",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.name === "楽天証券"
    );
    assert(account !== undefined,"楽天証券口座がありません。");

    const existingSnapshot = {
      id:"existing-snapshot-m",
      accountId:account.id,
      asOfDate:"2026-11-30",
      recordedAt:"2026-11-30T10:00:00.000Z",
      value:999999,
      cumulativeInvested:null,
      effectivePrincipal:null,
      pnl:null,
      realizedPnlTotal:null,
      realizedPnlDaily:null,
      cash:null,
      swapTotal:null,
      requiredMargin:null,
      memo:"既存の架空履歴"
    };
    data.snapshots.push(existingSnapshot);

    const raw = JSON.stringify(data);
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドM","特定",50000,45000,5000
    );

    stockOcrWithFakeStorageTest(raw,values => {
      const result = saveStockOcrImportStock(
        account.id,"2026-11-30",[card],
        {
          addAccountSnapshot:true,
          value:50000,
          idFactory:() => "fictional-holding-m"
        }
      );

      assert(result.addedHoldings === 1,
        "商品別保有の追加が行われていません。");
      assert(result.addedSnapshot === true,
        "同じ対象日のsnapshotが追加されていません。");

      const saved = JSON.parse(values.get(STORAGE_KEY));
      const snapshots = saved.snapshots.filter(item =>
        item.accountId === account.id &&
        item.asOfDate === "2026-11-30"
      );

      assert(snapshots.length === 2,
        "同じ対象日のsnapshotが追加されていません。");
      const preserved = snapshots.find(item =>
        item.id === "existing-snapshot-m"
      );
      assert(preserved && preserved.value === 999999,
        "既存snapshotの評価額が上書きされています。");
      assert(preserved.memo === "既存の架空履歴",
        "既存snapshotのメモが変更されています。");
    });
  });
  runTest("S11b比較⑧：商品名の全角半角・空白・記号揺れ",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-n","account-a","iFreeNEXT FANG+インデックス",
      "NISA成長","2026-11-30",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "ｉＦｒｅｅ ＮＥＸＴ ＦＡＮＧ＋ インデックス",
      "NISA成長",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",[card],"2026-12-10"
    );
    assert(result.cards[0].comparison === "cost-increase",
      "全角半角・空白・記号揺れを同一商品として照合できていません。");
    assert(result.cards[0].previousHolding.id === "previous-n",
      "表記揺れ照合で既存商品が取得できていません。");
  });

  runTest("S11b比較⑨：改行・空白由来の類似候補",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-o","account-a","楽天・プラス・オールカントリー株式インデックス・ファンド",
      "NISA成長","2026-11-30",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "楽天・プラス・オールカントリ 一株式インデックス・ファンド",
      "NISA成長",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",[card],"2026-12-10"
    );
    assert(result.cards[0].comparison === "new",
      "類似候補を自動的に既存商品へ統合しています。");
    assert(result.cards[0].similarNames.includes(previous.name),
      "改行由来の表記揺れ候補が検出されていません。");
  });

  runTest("S11b比較⑩：異なる商品名を誤統合しない",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-p","account-a","架空ファンドA",
      "特定","2026-11-30",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "架空ファンドB","特定",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",[card],"2026-12-10"
    );
    assert(result.cards[0].comparison === "new",
      "異なる商品名が既存商品として照合されています。");
    assert(result.cards[0].similarNames.length === 0,
      "異なる商品名が類似候補として誤検出されています。");
  });

  runTest("S21a類似候補①：末尾の年号だけが異なる商品を候補にしない",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-year","account-a","架空ファンド2024",
      "特定","2026-11-30",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "架空ファンド2025","特定",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",[card],"2026-12-10"
    );

    assert(result.cards[0].comparison === "new",
      "年号の末尾だけが異なる商品が既存商品として照合されています。");
    assert(result.cards[0].similarNames.length === 0,
      "年号の末尾だけが異なる商品が類似候補として検出されています。");
  });

  runTest("S21a類似候補②：OCRの1文字誤認識を候補にする",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-index","account-a","インデックス",
      "特定","2026-11-30",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "インデツクス","特定",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",[card],"2026-12-10"
    );

    assert(result.cards[0].comparison === "new",
      "OCRの誤認識候補が既存商品へ自動的に紐付いています。");
    assert(result.cards[0].similarNames.includes("インデックス"),
      "OCRの1文字誤認識が類似候補として検出されていません。");
  });

  runTest("S21a類似候補③：別wrapperの商品を候補にしない",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-wrapper","account-a","架空バランスファンド",
      "NISA成長","2026-11-30",100000,90000,10000
    );
    const card = stockOcrMakeCompareCardTest(
      "架空バランスファンド改","特定",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      stockOcrMakeCompareDataTest([previous]),
      "account-a",[card],"2026-12-10"
    );

    assert(result.cards[0].comparison === "new",
      "別wrapperの商品が既存商品として照合されています。");
    assert(result.cards[0].similarNames.length === 0,
      "別wrapperの商品が類似候補として検出されています。");
  });

  runTest("S21a類似候補④：別口座の商品を候補にしない",() => {
    const previous = stockOcrMakeCompareHoldingTest(
      "previous-account","account-b","架空バランスファンド",
      "特定","2026-11-30",100000,90000,10000
    );
    const data = stockOcrMakeCompareDataTest([previous]);
    data.accounts.push({
      id:"account-b",category:"stock",name:"別の架空証券口座"
    });
    const card = stockOcrMakeCompareCardTest(
      "架空バランスファンド改","特定",110000,100000,10000
    );
    const result = stockOcrCompareCardsStock(
      data,"account-a",[card],"2026-12-10"
    );

    assert(result.cards[0].comparison === "new",
      "別口座の商品が既存商品として照合されています。");
    assert(result.cards[0].similarNames.length === 0,
      "別口座の商品が類似候補として検出されています。");
  });
}
