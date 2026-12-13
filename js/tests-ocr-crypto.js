"use strict";

/* ---------- S24a 暗号資産OCRテスト ---------- */

function cryptoOcrMakeHoldingTest(
  id,accountId,name,asOfDate,value,quantity = null
) {
  return {
    id,
    accountId,
    name,
    wrapper:"なし",
    kind:"暗号資産",
    asOfDate,
    recordedAt:asOfDate + "T10:00:00.000Z",
    value,
    quantity,
    costBasis:null,
    pnl:null,
    memo:"",
    createdAt:asOfDate + "T10:00:00.000Z",
    updatedAt:asOfDate + "T10:00:00.000Z"
  };
}

function cryptoOcrMakeDataTest(holdings = []) {
  return {
    accounts:[
      {
        id:"crypto-account-a",
        category:"crypto",
        name:"架空暗号資産口座A"
      },
      {
        id:"crypto-account-b",
        category:"crypto",
        name:"架空暗号資産口座B"
      }
    ],
    holdings
  };
}

function cryptoOcrMakeCardTest(code,name) {
  return {
    code,
    name,
    productName:name ? code + "（" + name + "）" : code,
    wrapper:"なし",
    kind:"暗号資産",
    quantity:1,
    value:10000,
    costBasis:null,
    pnl:null,
    status:"recognized",
    reasons:[]
  };
}

function registerCryptoOcrTests(context) {
  const {assert,runTest} = context;

  runTest("S24aパーサ①：BTC・SOLの基本読み取り",() => {
    const text = [
      "BTC",
      "ビットコイン",
      "7,905,838",
      "0.02446",
      "193,376 >",
      "SOL",
      "ソラナ",
      "9,657",
      "2.445579...",
      "23,616 >"
    ].join("\n");

    const result = parseCryptoOcrText(text);

    assert(result.cards.length === 2,
      "BTC・SOLの2銘柄を取得できていません。");
    assert(result.cards[0].code === "BTC",
      "BTCの銘柄コードが一致しません。");
    assert(result.cards[0].productName === "BTC（ビットコイン）",
      "BTCの商品名が指定形式になっていません。");
    assert(result.cards[0].quantity === 0.02446,
      "BTCの数量0.02446が一致しません。");
    assert(result.cards[0].value === 193376,
      "BTCの評価額193,376円が一致しません。");
    assert(result.cards[1].code === "SOL",
      "SOLの銘柄コードが一致しません。");
    assert(result.cards[1].quantity === null,
      "省略表示されたSOL数量がnullになっていません。");
    assert(result.cards[1].value === 23616,
      "SOLの評価額23,616円が一致しません。");
  });

  runTest("S24aパーサ②：取得額・損益の未表示はnull",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "1,234",
      "2.5",
      "3,000 >"
    ].join("\n"));

    const card = result.cards[0];

    assert(card.costBasis === null,
      "取得額が未表示なのに値が設定されています。");
    assert(card.pnl === null,
      "損益が未表示なのに値が設定されています。");
  });

  runTest("S24aパーサ③：明示ラベルの取得額・損益",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "評価額（円）",
      "3,000",
      "取得価額",
      "2,500",
      "評価損益",
      "+500"
    ].join("\n"));

    const card = result.cards[0];

    assert(card.value === 3000,
      "ラベル付き評価額3,000円が取得できていません。");
    assert(card.costBasis === 2500,
      "ラベル付き取得額2,500円が取得できていません。");
    assert(card.pnl === 500,
      "ラベル付き損益500円が取得できていません。");
  });

  runTest("S24aパーサ④：USD表示を評価額にしない",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "USD",
      "20.5"
    ].join("\n"));

    assert(result.cards.length === 1,
      "USD表示の銘柄カードが取得できていません。");
    assert(result.cards[0].value === null,
      "USD表示を円の評価額として取り込んでいます。");
    assert(result.cards[0].status === "unconfirmed",
      "円評価額が不明なのに未確定になっていません。");
  });

  runTest("S24aパーサ⑤：ステーキング・貸暗号資産を除外",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "1,000",
      "1",
      "1,000 >",
      "BBB",
      "貸暗号資産",
      "2,000",
      "CCC",
      "ステーキング",
      "3,000"
    ].join("\n"));

    assert(result.cards.length === 1,
      "対象外の貸暗号資産・ステーキングが取り込まれています。");
    assert(result.ignoredCount === 2,
      "対象外の2行が除外件数に計上されていません。");
  });

  runTest("S24aパーサ⑥：数量の精度を維持",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "1,000",
      "0.02446",
      "500 >"
    ].join("\n"));

    assert(result.cards[0].quantity === 0.02446,
      "数量が丸められているか、数値として取得できていません。");
  });

  runTest("S24a照合①：同一コードの過去保有を自動確定",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-a",
      "crypto-account-a",
      "AAA（架空コイン）",
      "2026-11-30",
      9000,
      1
    );
    const card = cryptoOcrMakeCardTest("AAA","架空コイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "confirmed",
      "同一コードの過去保有が自動確定されていません。");
    assert(result.cards[0].previousHolding.id === "previous-a",
      "照合された過去保有が一致しません。");
  });

  runTest("S24a照合②：名称表記が違ってもコード一致で確定",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-b",
      "crypto-account-a",
      "AAA（架空コイン）",
      "2026-11-30",
      9000
    );
    const card = cryptoOcrMakeCardTest("ＡＡＡ","かくうコイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "confirmed",
      "NFKC正規化後のコード一致が確定されていません。");
  });

  runTest("S24a照合③：コード不一致・名称類似は候補のみ",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-c",
      "crypto-account-a",
      "架空コイン",
      "2026-11-30",
      9000
    );
    const card = cryptoOcrMakeCardTest("BBB","架空コイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus !== "confirmed",
      "コードが異なる銘柄を自動確定しています。");
    assert(result.cards[0].nameCandidates.length > 0,
      "名称類似候補が表示されていません。");
  });

  runTest("S24a照合④：別口座の同コードは照合しない",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-d",
      "crypto-account-b",
      "AAA（架空コイン）",
      "2026-11-30",
      9000
    );
    const card = cryptoOcrMakeCardTest("AAA","架空コイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "new",
      "別口座の銘柄を自動確定しています。");
    assert(result.cards[0].nameCandidates.length === 0,
      "別口座の銘柄が候補に含まれています。");
  });

  runTest("S24a照合⑤：同日・未来日の過去保有は対象外",() => {
    const holdings = [
      cryptoOcrMakeHoldingTest(
        "same-day",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-12",
        9000
      ),
      cryptoOcrMakeHoldingTest(
        "future",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-13",
        10000
      )
    ];
    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest(holdings),
      "crypto-account-a",
      [cryptoOcrMakeCardTest("AAA","架空コイン")],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "new",
      "対象日と同日または未来日の保有を照合しています。");
  });

  runTest("S24a照合⑥：コードを取り出せない過去商品は候補のみ",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-f",
      "crypto-account-a",
      "架空コイン",
      "2026-11-30",
      9000
    );
    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [cryptoOcrMakeCardTest("AAA","架空コイン")],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus !== "confirmed",
      "コードを取り出せない過去商品を自動確定しています。");
    assert(result.cards[0].nameCandidates.length > 0,
      "コードを取り出せない過去商品が候補表示されていません。");
  });

  runTest("S24a照合⑦：比較処理で入力データを変更しない",() => {
    const data = cryptoOcrMakeDataTest([
      cryptoOcrMakeHoldingTest(
        "previous-g",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-11-30",
        9000
      )
    ]);
    const cards = [
      cryptoOcrMakeCardTest("AAA","架空コイン")
    ];
    const beforeData = JSON.stringify(data);
    const beforeCards = JSON.stringify(cards);

    compareCryptoOcrHoldings(
      data,
      "crypto-account-a",
      cards,
      "2026-12-12"
    );

    assert(JSON.stringify(data) === beforeData,
      "比較処理で既存holdingsまたは口座データが変更されています。");
    assert(JSON.stringify(cards) === beforeCards,
      "比較処理でOCRカードが変更されています。");
  });
}
