"use strict";

/* ---------- 承認後の保存 ---------- */

function saveBulkImportRows(data,rows,storage,options = {}) {
  if (!storage ||
      typeof storage.getItem !== "function" ||
      typeof storage.setItem !== "function") {
    throw new Error("保存先が正しくありません。");
  }

  const plannedRows = rows.filter(row => row.status === "planned");
  if (plannedRows.length === 0) {
    throw new Error("取り込む行がありません。");
  }

  const currentRaw = storage.getItem(STORAGE_KEY);
  if (currentRaw === null) {
    throw new Error("現在の保存データを確認できないため、中止しました。");
  }

  try {
    storage.setItem("pam2_pre_bulk",currentRaw);
  } catch (error) {
    throw normalizeStorageSaveError(error,"backup");
  }

  const nextData = JSON.parse(JSON.stringify(data));
  const now = options.recordedAt || new Date().toISOString();
  const idFactory = options.idFactory || createId;

  for (const row of plannedRows) {
    const account = nextData.accounts.find(item =>
      item.id === row.accountId
    );

    if (!account) {
      throw new Error("取り込み先の口座が見つかりません。");
    }

    nextData.snapshots.push({
      id:idFactory(),
      accountId:account.id,
      asOfDate:row.asOfDate,
      recordedAt:now,
      value:row.value,
      cumulativeInvested:null,
      effectivePrincipal:row.effectivePrincipal,
      pnl:row.pnl,
      realizedPnlTotal:row.realizedPnlTotal,
      cash:row.cash,
      swapTotal:account.type === "fx" ? row.swapTotal : null,
      requiredMargin:null,
      principal:null,
      memo:String(row.memo || "")
    });
  }

  validateData(nextData);

  try {
    storage.setItem(STORAGE_KEY,JSON.stringify(nextData));
  } catch (error) {
    throw normalizeStorageSaveError(error,"main");
  }

  return {
    data:nextData,
    addedCount:plannedRows.length
  };
}


/* ---------- FX OCR評価レートの反映保存 ---------- */

function saveFxOcrRateUpdates(updates,storage = localStorage,options = {}) {
  if (!storage ||
      typeof storage.getItem !== "function" ||
      typeof storage.setItem !== "function") {
    throw new Error("保存先が正しくありません。");
  }
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error("反映するFX評価レートがありません。");
  }

  const seen = new Set();
  for (const update of updates) {
    if (!update ||
        typeof update.accountId !== "string" ||
        !update.accountId ||
        typeof update.pair !== "string" ||
        !Number.isFinite(update.rate) ||
        update.rate <= 0 ||
        !isValidFxOcrRateDate(update.asOfDate)) {
      throw new Error("反映するFX評価レートの内容を確認できません。");
    }

    const key = JSON.stringify([update.accountId,update.pair]);
    if (seen.has(key)) {
      throw new Error("同じ口座・通貨ペアが重複しています。");
    }
    seen.add(key);
  }

  const currentRaw = storage.getItem(STORAGE_KEY);
  if (currentRaw === null) {
    throw new Error("現在の保存データを確認できないため、中止しました。");
  }

  try {
    storage.setItem("pam2_pre_bulk",currentRaw);
  } catch (error) {
    throw normalizeStorageSaveError(error,"backup");
  }

  const nextData = JSON.parse(currentRaw);
  if (!Array.isArray(nextData.fxRates)) {
    throw new Error("保存データのFX評価レートを確認できません。");
  }

  const now = options.recordedAt || new Date().toISOString();
  const idFactory = options.idFactory || createId;

  for (const update of updates) {
    const account = nextData.accounts.find(item =>
      item.id === update.accountId && item.type === "fx"
    );
    if (!account) {
      throw new Error("反映先のFX口座が見つかりません。");
    }

    const permission = canSaveFxOcrRate(
      nextData.fxRates,
      update.accountId,
      update.pair,
      update.asOfDate
    );
    if (!permission.canSave) {
      throw new Error(permission.reason);
    }

    const existing = permission.existingRate;
    if (existing) {
      existing.rate = update.rate;
      existing.asOfDate = update.asOfDate;
      existing.updatedAt = now;
    } else {
      nextData.fxRates.push({
        id:idFactory(),
        accountId:update.accountId,
        pair:update.pair,
        rate:update.rate,
        asOfDate:update.asOfDate,
        createdAt:now,
        updatedAt:now
      });
    }
  }

  validateData(nextData);

  try {
    storage.setItem(STORAGE_KEY,JSON.stringify(nextData));
  } catch (error) {
    throw normalizeStorageSaveError(error,"main");
  }

  return nextData;
}
