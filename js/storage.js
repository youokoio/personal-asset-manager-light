"use strict";

/* ---------- データ保存 ---------- */

const LOAN_SNAPSHOT_BACKUP_KEY = "pam2_pre_loan";

function createDefaultFieldLabels(account) {
  const defaults = DEFAULT_FX_FIELD_LABELS[account.name];
  return defaults
    ? {...defaults}
    : {
        value:null,
        effectivePrincipal:null,
        pnl:null,
        swapTotal:null
      };
}

function createInitialAccount(item,index,now) {
  const fxSettings = item.type === "fx"
    ? FX_ACCOUNT_SETTINGS[item.name]
    : null;

  return {
    id:createId(),
    name:item.name,
    type:item.type,
    category:item.category,
    sortOrder:index,
    memo:"",
    lossCutRatio:fxSettings ? fxSettings.lossCutRatio : null,
    marginRatePct:fxSettings ? fxSettings.marginRatePct : null,
    fieldLabels:createDefaultFieldLabels(item),
    autoCalc:getDefaultAutoCalc(item),
    ...(item.type === "fx"
      ? {
          realizedBaseAmount:null,
          realizedBaseDate:null
        }
      : {}),
    createdAt:now,
    updatedAt:now
  };
}

function createInitialData() {
  const now = new Date().toISOString();

  return {
    schemaVersion:SCHEMA_VERSION,
    accounts:INITIAL_ACCOUNTS.map((item,index) =>
      createInitialAccount(item,index,now)
    ),
    snapshots:[],
    holdings:[],
    fxPositions:[],
    fxRates:[],
    fxSwapLedger:[],
    loans:[],
    loanSnapshots:[],
    contributionPlans:[],
    contributions:[],
    saleChecks:[],
    cashflowRules:[],
    cashflowRecords:[],
    cashflowFamilies:[{
      id:CASHFLOW_COMMON_FAMILY_ID,
      name:"家族共通",
      sortOrder:0,
      active:true,
      isCommon:true,
      createdAt:now,
      updatedAt:now
    }],
    cashflowCategories:INITIAL_CASHFLOW_CATEGORIES.map(item => ({
      ...item,
      createdAt:now,
      updatedAt:now
    })),
    cashflowCards:[],
    cashflowCardTotals:[],
    settings:{
      taxRatePct:20.315,
      fxYtdRealized:0,
      fxLossCarry:0,
      targetRatio:150
    }
  };
}

function migrateAndSaveV5Data(data,rawV5,storage) {
  const backupKey = "pam2_pre_v6";

  if (storage.getItem(backupKey) === null) {
    storage.setItem(backupKey,rawV5);
  }

  const migrated = migrateDataV5ToV6(data);
  validateData(migrated);
  storage.setItem(STORAGE_KEY,JSON.stringify(migrated));

  return migrated;
}

function migrateAndSaveV4Data(data,rawV4,storage) {
  const backupKey = "pam2_pre_v5";

  if (storage.getItem(backupKey) === null) {
    storage.setItem(backupKey,rawV4);
  }

  const migrated = migrateDataV4ToV5(data);

  return migrateAndSaveV5Data(
    migrated,
    JSON.stringify(migrated),
    storage
  );
}

function migrateAndSaveV3Data(data,rawV3,storage) {
  const backupKey = "pam2_pre_v4";

  if (storage.getItem(backupKey) === null) {
    storage.setItem(backupKey,rawV3);
  }

  const migratedV4 = migrateDataV3ToV4(data);

  return migrateAndSaveV4Data(
    migratedV4,
    JSON.stringify(migratedV4),
    storage
  );
}

function loadData(storage = localStorage) {
  const raw = storage.getItem(STORAGE_KEY);

  if (raw === null) {
    const initial = createInitialData();
    saveData(initial,storage);
    return initial;
  }

  const parsed = JSON.parse(raw);

  if (parsed && parsed.schemaVersion === 1) {
    const backupV1Key = "pam2_pre_v2";

    if (storage.getItem(backupV1Key) === null) {
      storage.setItem(backupV1Key,raw);
    }

    const migratedV2 = migrateDataV1ToV2(parsed);
    const backupV3Key = "pam2_pre_v3";

    if (storage.getItem(backupV3Key) === null) {
      storage.setItem(backupV3Key,JSON.stringify(migratedV2));
    }

    const migratedV3 = migrateDataV2ToV3(migratedV2);
    return migrateAndSaveV3Data(
      migratedV3,
      JSON.stringify(migratedV3),
      storage
    );
  }

  if (parsed && parsed.schemaVersion === 2) {
    const backupKey = "pam2_pre_v3";

    if (storage.getItem(backupKey) === null) {
      storage.setItem(backupKey,raw);
    }

    const migratedV3 = migrateDataV2ToV3(parsed);
    return migrateAndSaveV3Data(
      migratedV3,
      JSON.stringify(migratedV3),
      storage
    );
  }

  if (parsed && parsed.schemaVersion === 3) {
    return migrateAndSaveV3Data(parsed,raw,storage);
  }

  if (parsed && parsed.schemaVersion === 4) {
    return migrateAndSaveV4Data(parsed,raw,storage);
  }

  if (parsed && parsed.schemaVersion === 5) {
    return migrateAndSaveV5Data(parsed,raw,storage);
  }

  validateData(parsed);
  return parsed;
}

function saveData(data,storage = localStorage) {
  validateData(data);
  storage.setItem(STORAGE_KEY,JSON.stringify(data));
}

/*
 * 積立・売却確認の共通保存。
 * kind は "contribution" または "saleCheck"。
 * updateData は複製したデータをメモリ上で変更する関数。
 */
function saveStockTrackingData(kind,updateData,storage = localStorage) {
  const backupKeys = {
    contribution:"pam2_pre_contrib",
    saleCheck:"pam2_pre_salecheck"
  };
  const backupKey = backupKeys[kind];

  if (!backupKey || typeof updateData !== "function") {
    throw new Error("積立・売却確認の保存指定が正しくありません。");
  }

  const currentRaw = storage.getItem(STORAGE_KEY);
  if (currentRaw === null) {
    throw new Error("保存データがありません。");
  }

  const nextData = JSON.parse(currentRaw);

  try {
    storage.setItem(backupKey,currentRaw);
  } catch (error) {
    throw normalizeStorageSaveError(error,"backup");
  }
  updateData(nextData);
  validateData(nextData);
  try {
    storage.setItem(STORAGE_KEY,JSON.stringify(nextData));
  } catch (error) {
    throw normalizeStorageSaveError(error,"main");
  }

  return nextData;
}

function saveDataWithBackup(backupKey,updateData,storage = localStorage) {
  if (typeof updateData !== "function") {
    throw new Error("データの保存指定が正しくありません。");
  }

  const currentRaw = storage.getItem(STORAGE_KEY);
  if (currentRaw === null) {
    throw new Error("保存データがありません。");
  }

  const nextData = JSON.parse(currentRaw);

  try {
    storage.setItem(backupKey,currentRaw);
  } catch (error) {
    throw normalizeStorageSaveError(error,"backup");
  }
  updateData(nextData);
  validateData(nextData);
  try {
    storage.setItem(STORAGE_KEY,JSON.stringify(nextData));
  } catch (error) {
    throw normalizeStorageSaveError(error,"main");
  }

  return nextData;
}

/*
 * 収支データの共通保存。
 * 既存データを pam2_pre_cashflow に複製してから、
 * 複製データを変更・検証し、本体へ1回だけ書き込む。
 */
function saveCashflowData(updateData,storage = localStorage) {
  if (typeof updateData !== "function") {
    throw new Error("収支データの保存指定が正しくありません。");
  }

  return saveDataWithBackup(
    "pam2_pre_cashflow",
    updateData,
    storage
  );
}

function saveLoanSnapshotData(updateData,storage = localStorage) {
  try {
    const data = saveDataWithBackup(
      LOAN_SNAPSHOT_BACKUP_KEY,
      updateData,
      storage
    );

    return {
      success:true,
      data
    };
  } catch (error) {
    return {
      success:false,
      error:error && error.message
        ? error.message
        : "住宅ローン履歴を保存できませんでした。"
    };
  }
}

function saveLoanSnapshotEdit(snapshotId,newValues,now,storage = localStorage) {
  return saveLoanSnapshotData(data => {
    const result = editLoanSnapshotRecord(
      data,
      snapshotId,
      newValues,
      now
    );

    if (!result.success) {
      throw new Error(result.error);
    }

    data.loanSnapshots = result.data.loanSnapshots;
  },storage);
}

function saveLoanSnapshotDelete(snapshotId,storage = localStorage) {
  return saveLoanSnapshotData(data => {
    const result = deleteLoanSnapshotRecord(data,snapshotId);

    if (!result.success) {
      throw new Error(result.error);
    }

    data.loanSnapshots = result.data.loanSnapshots;
  },storage);
}

/* ---------- カード設定・期間総額の保存 ---------- */

function saveCashflowCardSetting(input,storage = localStorage) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("カード設定の保存内容が正しくありません。");
  }

  if (input.cardId !== undefined &&
      input.cardId !== null &&
      (typeof input.cardId !== "string" || !input.cardId.trim())) {
    throw new Error("カードIDが正しくありません。");
  }

  const currentRaw = storage.getItem(STORAGE_KEY);
  if (currentRaw === null) {
    throw new Error("保存データがありません。");
  }

  const currentData = JSON.parse(currentRaw);
  const cardId = typeof input.cardId === "string" && input.cardId
    ? input.cardId
    : createId();
  const isExistingCard = currentData.cashflowCards.some(card =>
    card.cardId === cardId
  );

  if (input.cardId && !isExistingCard) {
    throw new Error("変更するカードが見つかりません。");
  }

  const now = new Date().toISOString();
  const nextCard = {
    id:createId(),
    cardId,
    effectiveFrom:input.effectiveFrom,
    status:input.status,
    name:typeof input.name === "string" ? input.name.trim() : "",
    closeDay:input.closeDay,
    payOffsetMonths:input.payOffsetMonths,
    payDay:input.payDay,
    memo:typeof input.memo === "string" ? input.memo : "",
    createdAt:now,
    updatedAt:now
  };

  const inspection = validateCashflowCardSettingChange(
    currentData,
    nextCard
  );

  if (!inspection.valid) {
    const first = inspection.firstChange;
    const example = first.type === "個別支出"
      ? first.date + "の個別支出"
      : first.periodKey + "の総額";
    throw new Error(
      "カード設定を変更すると、すでに入力済みの期間が変わります。" +
      "対象 " + inspection.changedCount + " 件。最初の例：" +
      example + "。適用開始月を後ろにするなど、既存の期間が変わらない設定にしてください。"
    );
  }

  return saveCashflowData(data => {
    data.cashflowCards.push(nextCard);
  },storage);
}

function saveCashflowCardTotal(
  cardId,
  periodKey,
  totalAmount,
  memo = "",
  storage = localStorage
) {
  if (typeof cardId !== "string" ||
      !cardId ||
      !isValidCashflowMonth(periodKey) ||
      (totalAmount !== null &&
       (!Number.isSafeInteger(totalAmount) || totalAmount < 0)) ||
      typeof memo !== "string") {
    throw new Error("カード期間総額の保存内容が正しくありません。");
  }

  const currentRaw = storage.getItem(STORAGE_KEY);
  if (currentRaw === null) {
    throw new Error("保存データがありません。");
  }

  const currentData = JSON.parse(currentRaw);
  if (!cashflowCardGetPeriod(
    currentData.cashflowCards,
    cardId,
    periodKey
  )) {
    throw new Error("対象のカード期間がありません。");
  }

  const now = new Date().toISOString();

  return saveCashflowData(data => {
    const index = data.cashflowCardTotals.findIndex(item =>
      item.cardId === cardId && item.periodKey === periodKey
    );

    if (totalAmount === null) {
      if (index >= 0) {
        data.cashflowCardTotals.splice(index,1);
      }
      return;
    }

    if (index >= 0) {
      data.cashflowCardTotals[index] = {
        ...data.cashflowCardTotals[index],
        totalAmount,
        memo,
        updatedAt:now
      };
      return;
    }

    data.cashflowCardTotals.push({
      id:createId(),
      cardId,
      periodKey,
      totalAmount,
      memo,
      createdAt:now,
      updatedAt:now
    });
  },storage);
}
