"use strict";

/* ---------- S24b 暗号資産OCR保存 ---------- */

const CRYPTO_OCR_BACKUP_KEY = "pam2_pre_crypto_ocr";

function cryptoOcrIsValidSaveAmount(value) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0;
}

function cryptoOcrGetSaveCards(cards) {
  if (!Array.isArray(cards)) {
    throw new Error("暗号資産OCRの商品データが正しくありません。");
  }

  return cards.filter(card =>
    card && card.duplicate !== true &&
    card.selected !== false &&
    card.excludedByUser !== true
  );
}

function cryptoOcrValidateSaveCards(cards,requireResolution) {
  for (const card of cards) {
    if (!card || typeof card !== "object" ||
        Array.isArray(card)) {
      throw new Error("商品カードの形式が正しくありません。");
    }

    if (typeof card.productName !== "string" ||
        !card.productName.trim()) {
      throw new Error("商品名が未確定の商品があります。");
    }

    if (card.wrapper !== "なし" ||
        card.kind !== "暗号資産") {
      throw new Error("暗号資産の商品区分が正しくありません。");
    }

    if (!cryptoOcrIsValidSaveAmount(card.value)) {
      throw new Error("評価額が未確定の商品があります。");
    }

    if (requireResolution &&
        !cryptoOcrIsResolvedCardState(card)) {
      throw new Error(
        "商品別保有を保存する前に、すべての商品を確定してください。"
      );
    }

    for (const field of ["quantity","costBasis","pnl"]) {
      if (card[field] !== null &&
          card[field] !== undefined &&
          (typeof card[field] !== "number" ||
           !Number.isFinite(card[field]))) {
        throw new Error("商品データの数値が正しくありません。");
      }
    }
  }
}

function cryptoOcrGetSameDateHoldings(
  data,accountId,targetDate
) {
  return data.holdings.filter(item =>
    item.accountId === accountId &&
    item.asOfDate === targetDate &&
    item.wrapper === "なし" &&
    item.kind === "暗号資産"
  );
}

function cryptoOcrGetSameDateSnapshot(
  data,accountId,targetDate
) {
  return data.snapshots
    .filter(item =>
      item.accountId === accountId &&
      item.asOfDate === targetDate
    )
    .sort((a,b) =>
      String(b.recordedAt || "").localeCompare(
        String(a.recordedAt || "")
      )
    )[0] || null;
}

function cryptoOcrGetHoldingsTotal(holdings) {
  if (!Array.isArray(holdings) || holdings.length === 0) {
    return null;
  }

  if (holdings.some(item =>
    !item || !cryptoOcrIsValidSaveAmount(item.value)
  )) {
    return null;
  }

  return holdings.reduce((sum,item) => sum + item.value,0);
}

function cryptoOcrCreateHoldingRecord(
  accountId,targetDate,card,recordedAt,idFactory
) {
  const name = card.productName.trim();

  return {
    id:idFactory(),
    accountId,
    name,
    wrapper:"なし",
    kind:"暗号資産",
    asOfDate:targetDate,
    recordedAt,
    value:card.value,
    quantity:card.quantity === undefined ? null : card.quantity,
    costBasis:card.costBasis === undefined ? null : card.costBasis,
    pnl:card.pnl === undefined ? null : card.pnl,
    memo:"",
    createdAt:recordedAt,
    updatedAt:recordedAt
  };
}

function cryptoOcrCreateSnapshotRecord(
  accountId,targetDate,values,recordedAt,idFactory
) {
  return {
    id:idFactory(),
    accountId,
    asOfDate:targetDate,
    recordedAt,
    value:values.value,
    cumulativeInvested:null,
    effectivePrincipal:values.effectivePrincipal === undefined
      ? null : values.effectivePrincipal,
    pnl:values.pnl === undefined ? null : values.pnl,
    realizedPnlTotal:null,
    realizedPnlDaily:null,
    cash:null,
    swapTotal:null,
    requiredMargin:null,
    principal:null,
    memo:"",
    createdAt:recordedAt,
    updatedAt:recordedAt
  };
}

function cryptoOcrValidateSnapshotValues(values) {
  if (!values || !cryptoOcrIsValidSaveAmount(values.value)) {
    throw new Error("口座全体の評価額を入力してください。");
  }

  if (values.effectivePrincipal !== undefined &&
      values.effectivePrincipal !== null &&
      !cryptoOcrIsValidSaveAmount(values.effectivePrincipal)) {
    throw new Error("実効元本の入力値が正しくありません。");
  }

  if (values.pnl !== undefined && values.pnl !== null &&
      (typeof values.pnl !== "number" ||
       !Number.isFinite(values.pnl))) {
    throw new Error("評価損益の入力値が正しくありません。");
  }
}

function cryptoOcrValidateHoldingsSnapshotTotal(
  data,accountId,targetDate,newHoldings,snapshotValue
) {
  const existing = data.holdings.filter(item =>
    item.accountId === accountId &&
    item.asOfDate === targetDate
  );
  const combined = existing.concat(newHoldings);
  const total = cryptoOcrGetHoldingsTotal(combined);

  if (total === null) {
    throw new Error(
      "同日の商品別保有に評価額未入力の商品があるため、合計を照合できません。"
    );
  }

  if (total !== snapshotValue) {
    throw new Error(
      "商品別評価額の合計と口座全体の評価額が一致しません。" +
      "商品別合計：" + total.toLocaleString("ja-JP") +
      "円、口座全体：" + snapshotValue.toLocaleString("ja-JP") +
      "円。保存前に内容を確認してください。"
    );
  }

  return total;
}

function cryptoOcrValidateNoSameDateDuplicates(
  data,accountId,targetDate,newHoldings
) {
  const existingKeys = new Set(
    data.holdings
      .filter(item =>
        item.accountId === accountId &&
        item.asOfDate === targetDate
      )
      .map(item => getHoldingImportKey(item))
  );

  const newKeys = new Set();

  for (const item of newHoldings) {
    const key = getHoldingImportKey(item);

    if (existingKeys.has(key) || newKeys.has(key)) {
      throw new Error(
        "同じ口座・商品・対象日の商品別保有がすでにあります。"
      );
    }

    newKeys.add(key);
  }
}

function saveCryptoOcrImport(
  accountId,targetDate,cards,options = {}
) {
  if (typeof accountId !== "string" || !accountId ||
      !isValidFxDateForStorage(targetDate)) {
    throw new Error("保存先の口座または対象日が正しくありません。");
  }

  const storage = options.storage || localStorage;
  const saveHoldings = options.saveHoldings !== false;
  const addAccountSnapshot = options.addAccountSnapshot === true;
  const requireResolution = options.requireResolution !== false;
  const selectedCards = cryptoOcrGetSaveCards(cards);

  if (saveHoldings && selectedCards.length === 0) {
    throw new Error("商品別保有の保存対象がありません。");
  }

  if (saveHoldings) {
    cryptoOcrValidateSaveCards(
      selectedCards,requireResolution
    );
  }

  if (!saveHoldings && !addAccountSnapshot) {
    throw new Error("保存する内容がありません。");
  }

  if (addAccountSnapshot) {
    cryptoOcrValidateSnapshotValues(options);
  }

  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) {
    throw new Error("保存データがありません。");
  }

  const currentData = JSON.parse(raw);
  validateData(currentData);

  const account = currentData.accounts.find(item =>
    item.id === accountId &&
    item.type === "crypto" &&
    item.category === "crypto"
  );

  if (!account) {
    throw new Error("保存先の暗号資産口座がありません。");
  }

  const recordedAt = typeof options.recordedAt === "string" &&
    options.recordedAt
      ? options.recordedAt
      : new Date().toISOString();
  const idFactory = typeof options.idFactory === "function"
    ? options.idFactory
    : createId;

  const newHoldings = saveHoldings
    ? selectedCards.map(card =>
        cryptoOcrCreateHoldingRecord(
          accountId,targetDate,card,recordedAt,idFactory
        )
      )
    : [];

  if (saveHoldings) {
    cryptoOcrValidateNoSameDateDuplicates(
      currentData,accountId,targetDate,newHoldings
    );
  }

  const sameDateSnapshot = cryptoOcrGetSameDateSnapshot(
    currentData,accountId,targetDate
  );

  if (saveHoldings && addAccountSnapshot) {
    cryptoOcrValidateHoldingsSnapshotTotal(
      currentData,
      accountId,
      targetDate,
      newHoldings,
      options.value
    );
  } else if (saveHoldings && sameDateSnapshot) {
    cryptoOcrValidateHoldingsSnapshotTotal(
      currentData,
      accountId,
      targetDate,
      newHoldings,
      sameDateSnapshot.value
    );
  }

  const snapshot = addAccountSnapshot
    ? cryptoOcrCreateSnapshotRecord(
        accountId,targetDate,options,recordedAt,idFactory
      )
    : null;

  const savedData = saveDataWithBackup(
    CRYPTO_OCR_BACKUP_KEY,
    data => {
      if (saveHoldings) {
        data.holdings.push(...newHoldings);
      }
      if (snapshot) {
        data.snapshots.push(snapshot);
      }
    },
    storage
  );

  return {
    success:true,
    accountId,
    targetDate,
    addedHoldings:newHoldings.length,
    addedSnapshot:Boolean(snapshot),
    holdingsTotal:saveHoldings
      ? cryptoOcrGetHoldingsTotal(
          cryptoOcrGetSameDateHoldings(
            savedData,accountId,targetDate
          )
        )
      : null,
    snapshotId:snapshot ? snapshot.id : null
  };
}
