"use strict";

/* ---------- S20a 口座別履歴編集の計算・検証・保存 ---------- */

const ACCOUNT_HISTORY_SNAPSHOT_FIELDS_S20 = {
  bank:["value","memo"],
  stock:[
    "value",
    "effectivePrincipal",
    "pnl",
    "realizedPnlTotal",
    "cash",
    "memo"
  ]
};

const ACCOUNT_HISTORY_HOLDING_FIELDS_S20 = [
  "value",
  "costBasis",
  "pnl",
  "quantity",
  "kind",
  "memo"
];

function normalizeAccountHistoryNumberS20(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return {value:null,error:null};
  }

  const text = String(rawValue).replace(/,/g,"").trim();

  if (text === "") {
    return {value:null,error:null};
  }

  const value = Number(text);

  return {
    value:Number.isFinite(value) ? value : null,
    error:null
  };
}

function isValidAccountHistoryDateS20(value) {
  return typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function validateAccountHistoryEditsS20(data,accountId,changes) {
  const errors = [];
  const normalizedChanges = [];
  const seenUpdateKeys = new Set();

  const addError = (change,field,message) => {
    errors.push({
      collection:change && change.collection || null,
      recordId:change && change.id || null,
      field:field || null,
      message
    });
  };

  if (!data ||
      !Array.isArray(data.accounts) ||
      !Array.isArray(data.snapshots) ||
      !Array.isArray(data.holdings) ||
      !Array.isArray(changes)) {
    return {
      errors:[{
        collection:null,
        recordId:null,
        field:null,
        message:"編集データの形式が正しくありません。"
      }],
      normalizedChanges:[],
      changedCellCount:0,
      updatedRecordCount:0,
      addedRecordCount:0
    };
  }

  const account = data.accounts.find(item => item.id === accountId);

  if (!account) {
    return {
      errors:[{
        collection:null,
        recordId:null,
        field:"accountId",
        message:"選択した口座が見つかりません。"
      }],
      normalizedChanges:[],
      changedCellCount:0,
      updatedRecordCount:0,
      addedRecordCount:0
    };
  }

  const category = getCategory(account);

  if (!["bank","stock"].includes(category)) {
    return {
      errors:[{
        collection:null,
        recordId:null,
        field:"accountId",
        message:"銀行または株式口座を選択してください。"
      }],
      normalizedChanges:[],
      changedCellCount:0,
      updatedRecordCount:0,
      addedRecordCount:0
    };
  }

  const snapshotAddKeys = new Set();
  const holdingAddKeys = new Set();

  for (const change of changes) {
    if (!change ||
        !["snapshots","holdings"].includes(change.collection) ||
        !["add","update"].includes(change.action) ||
        !change.fields ||
        typeof change.fields !== "object" ||
        Array.isArray(change.fields)) {
      addError(change,null,"編集対象の形式が正しくありません。");
      continue;
    }

    const collection = change.collection;

    if (collection === "holdings" &&
        (category !== "stock" || !isHoldingsAccount(account))) {
      addError(change,null,"商品別保有は株式口座だけ編集できます。");
      continue;
    }

    if (change.action === "update") {
      if (typeof change.id !== "string" || !change.id) {
        addError(change,"id","編集対象のIDが正しくありません。");
        continue;
      }

      const updateKey = collection + ":" + change.id;

      if (seenUpdateKeys.has(updateKey)) {
        addError(change,"id","同じ履歴が重複して指定されています。");
        continue;
      }
      seenUpdateKeys.add(updateKey);
    }

    const sourceRows = collection === "snapshots"
      ? data.snapshots
      : data.holdings;

    const existing = change.action === "update"
      ? sourceRows.find(item => item.id === change.id)
      : null;

    if (change.action === "update" &&
        !existing) {
      addError(change,"id","編集対象の履歴が見つかりません。");
      continue;
    }

    if (existing && existing.accountId !== accountId) {
      addError(change,"accountId","選択した口座以外の履歴は編集できません。");
      continue;
    }

    const allowedFields = collection === "snapshots"
      ? ACCOUNT_HISTORY_SNAPSHOT_FIELDS_S20[category]
      : ACCOUNT_HISTORY_HOLDING_FIELDS_S20;

    const normalizedFields = {};
    let changedCount = 0;
    let rowHasError = false;

    for (const [field,rawValue] of Object.entries(change.fields)) {
      if (change.action === "add" &&
          (field === "asOfDate" ||
           (collection === "holdings" &&
            ["name","wrapper"].includes(field)))) {
        continue;
      }

      if (!allowedFields.includes(field)) {
        addError(change,field,
          collection === "holdings" &&
          ["asOfDate","name","wrapper","accountId","id"].includes(field)
            ? "識別項目は変更できません。"
            : "編集できない項目です。");
        rowHasError = true;
        continue;
      }

      if (field === "memo") {
        if (typeof rawValue !== "string") {
          addError(change,field,"メモの形式が正しくありません。");
          rowHasError = true;
          continue;
        }

        if (!existing || rawValue !== existing.memo) {
          normalizedFields[field] = rawValue;
          changedCount++;
        }
        continue;
      }

      if (field === "kind") {
        if (!HOLDING_KINDS.includes(rawValue)) {
          addError(change,field,"種別を選択してください。");
          rowHasError = true;
          continue;
        }

        if (!existing || rawValue !== existing.kind) {
          normalizedFields[field] = rawValue;
          changedCount++;
        }
        continue;
      }

      const normalized = normalizeAccountHistoryNumberS20(rawValue);

      if (normalized.error) {
        addError(change,field,normalized.error);
        rowHasError = true;
        continue;
      }

      if (field === "value" && normalized.value === null) {
        addError(change,field,"評価額は必須です。");
        rowHasError = true;
        continue;
      }

      if (!existing || normalized.value !== existing[field]) {
        normalizedFields[field] = normalized.value;
        changedCount++;
      }
    }

    if (change.action === "add") {
      const date = change.fields.asOfDate;

      if (!isValidAccountHistoryDateS20(date) ||
          (collection === "holdings" &&
           formatDateWithWeekday(date) === date)) {
        addError(change,"asOfDate","対象日を正しく入力してください。");
        rowHasError = true;
      }

      if (collection === "holdings") {
        if (typeof change.fields.name !== "string" ||
            !change.fields.name.trim()) {
          addError(change,"name","商品名を入力してください。");
          rowHasError = true;
        }

        if (!HOLDING_WRAPPERS.includes(change.fields.wrapper)) {
          addError(change,"wrapper","wrapperを選択してください。");
          rowHasError = true;
        }

        if (!HOLDING_KINDS.includes(change.fields.kind)) {
          addError(change,"kind","種別を選択してください。");
          rowHasError = true;
        }
      }

      if (!Object.prototype.hasOwnProperty.call(change.fields,"value")) {
        addError(change,"value","評価額を入力してください。");
        rowHasError = true;
      }

      if (collection === "snapshots" && !rowHasError) {
        const duplicate = data.snapshots.some(item =>
          item.accountId === accountId && item.asOfDate === date
        ) || snapshotAddKeys.has(date);

        if (duplicate) {
          addError(change,"asOfDate","同じ口座・対象日の履歴がすでにあります。");
          rowHasError = true;
        }
        snapshotAddKeys.add(date);
      }

      if (collection === "holdings" && !rowHasError) {
        const key = JSON.stringify([
          accountId,
          change.fields.name.trim(),
          change.fields.wrapper,
          date
        ]);
        const duplicate = data.holdings.some(item =>
          item.accountId === accountId &&
          item.name.trim() === change.fields.name.trim() &&
          item.wrapper === change.fields.wrapper &&
          item.asOfDate === date
        ) || holdingAddKeys.has(key);

        if (duplicate) {
          addError(change,"name","同じ口座・対象日・商品名・wrapperの履歴がすでにあります。");
          rowHasError = true;
        }
        holdingAddKeys.add(key);
      }

      if (collection === "snapshots") {
        for (const field of ["effectivePrincipal","pnl","realizedPnlTotal","cash"]) {
          if (!Object.prototype.hasOwnProperty.call(change.fields,field)) {
            normalizedFields[field] = null;
          }
        }
        if (!Object.prototype.hasOwnProperty.call(change.fields,"memo")) {
          normalizedFields.memo = "";
        }
      } else {
        if (!Object.prototype.hasOwnProperty.call(change.fields,"quantity")) {
          normalizedFields.quantity = null;
        }
        if (!Object.prototype.hasOwnProperty.call(change.fields,"costBasis")) {
          normalizedFields.costBasis = null;
        }
        if (!Object.prototype.hasOwnProperty.call(change.fields,"pnl")) {
          normalizedFields.pnl = null;
        }
        if (!Object.prototype.hasOwnProperty.call(change.fields,"memo")) {
          normalizedFields.memo = "";
        }
      }

      normalizedFields.asOfDate = date;

      if (collection === "holdings") {
        normalizedFields.name = change.fields.name.trim();
        normalizedFields.wrapper = change.fields.wrapper;
        normalizedFields.kind = change.fields.kind;
      }

      if (!rowHasError) {
        normalizedChanges.push({
          collection,
          action:"add",
          fields:normalizedFields,
          changedCount:Object.keys(normalizedFields).length
        });
      }
      continue;
    }

    if (!rowHasError && changedCount > 0) {
      normalizedChanges.push({
        collection,
        action:"update",
        id:change.id,
        fields:normalizedFields,
        changedCount
      });
    }
  }

  return {
    errors,
    normalizedChanges,
    changedCellCount:normalizedChanges.reduce(
      (sum,item) => sum + item.changedCount,
      0
    ),
    updatedRecordCount:normalizedChanges.filter(
      item => item.action === "update"
    ).length,
    addedRecordCount:normalizedChanges.filter(
      item => item.action === "add"
    ).length
  };
}

function applyAccountHistoryEditsS20(data,accountId,normalizedChanges,now) {
  if (!data ||
      !Array.isArray(data.accounts) ||
      !Array.isArray(data.snapshots) ||
      !Array.isArray(data.holdings) ||
      !Array.isArray(normalizedChanges)) {
    throw new Error("編集データの形式が正しくありません。");
  }

  const account = data.accounts.find(item => item.id === accountId);

  if (!account) {
    throw new Error("選択した口座が見つかりません。");
  }

  const updatedData = JSON.parse(JSON.stringify(data));

  for (const change of normalizedChanges) {
    if (change.collection === "snapshots") {
      if (change.action === "update") {
        const snapshot = updatedData.snapshots.find(item =>
          item.id === change.id
        );

        if (!snapshot || snapshot.accountId !== accountId) {
          throw new Error("編集対象の履歴が見つかりません。");
        }

        Object.assign(snapshot,change.fields);
        snapshot.updatedAt = now;
        continue;
      }

      if (change.action === "add") {
        updatedData.snapshots.push({
          id:createId(),
          accountId,
          asOfDate:change.fields.asOfDate,
          recordedAt:now,
          createdAt:now,
          updatedAt:now,
          value:change.fields.value,
          cumulativeInvested:null,
          effectivePrincipal:change.fields.effectivePrincipal ?? null,
          pnl:change.fields.pnl ?? null,
          realizedPnlTotal:change.fields.realizedPnlTotal ?? null,
          realizedPnlDaily:null,
          cash:change.fields.cash ?? null,
          swapTotal:null,
          requiredMargin:null,
          principal:null,
          memo:change.fields.memo ?? ""
        });
        continue;
      }
    }

    if (change.collection === "holdings") {
      if (change.action === "update") {
        const holding = updatedData.holdings.find(item =>
          item.id === change.id
        );

        if (!holding || holding.accountId !== accountId) {
          throw new Error("編集対象の商品別履歴が見つかりません。");
        }

        Object.assign(holding,change.fields);
        holding.updatedAt = now;
        continue;
      }

      if (change.action === "add") {
        updatedData.holdings.push({
          id:createId(),
          accountId,
          asOfDate:change.fields.asOfDate,
          name:change.fields.name,
          wrapper:change.fields.wrapper,
          kind:change.fields.kind,
          recordedAt:now,
          createdAt:now,
          updatedAt:now,
          quantity:change.fields.quantity ?? null,
          costBasis:change.fields.costBasis ?? null,
          value:change.fields.value,
          pnl:change.fields.pnl ?? null,
          memo:change.fields.memo ?? ""
        });
      }
    }
  }

  return updatedData;
}

function saveAccountHistoryEditsS20(data,accountId,changes,storage,now) {
  const checked = validateAccountHistoryEditsS20(
    data,
    accountId,
    changes
  );

  if (checked.errors.length) {
    return {
      ok:false,
      data:null,
      errors:checked.errors,
      error:"入力内容にエラーがあります。",
      changedCellCount:checked.changedCellCount,
      updatedRecordCount:checked.updatedRecordCount,
      addedRecordCount:checked.addedRecordCount
    };
  }

  if (checked.normalizedChanges.length === 0) {
    return {
      ok:false,
      data:null,
      errors:[],
      error:"保存する変更がありません。",
      changedCellCount:0,
      updatedRecordCount:0,
      addedRecordCount:0
    };
  }

  if (!storage ||
      typeof storage.getItem !== "function" ||
      typeof storage.setItem !== "function") {
    return {
      ok:false,
      data:null,
      errors:[],
      error:"保存先を利用できません。",
      changedCellCount:checked.changedCellCount,
      updatedRecordCount:checked.updatedRecordCount,
      addedRecordCount:checked.addedRecordCount
    };
  }

  try {
    const currentRaw = storage.getItem("pam2");

    if (typeof currentRaw !== "string") {
      throw new Error("現在の保存データを取得できません。");
    }

    try {
      storage.setItem("pam2_pre_histedit",currentRaw);
    } catch (error) {
      throw normalizeStorageSaveError(error,"backup");
    }

    const updatedData = applyAccountHistoryEditsS20(
      data,
      accountId,
      checked.normalizedChanges,
      now || new Date().toISOString()
    );

    validateData(updatedData);

    try {
      storage.setItem("pam2",JSON.stringify(updatedData));
    } catch (error) {
      throw normalizeStorageSaveError(error,"main");
    }

    return {
      ok:true,
      data:updatedData,
      errors:[],
      error:null,
      changedCellCount:checked.changedCellCount,
      updatedRecordCount:checked.updatedRecordCount,
      addedRecordCount:checked.addedRecordCount
    };
  } catch (error) {
    return {
      ok:false,
      data:null,
      errors:[],
      error:error && error.message
        ? error.message
        : "履歴の保存に失敗しました。",
      changedCellCount:checked.changedCellCount,
      updatedRecordCount:checked.updatedRecordCount,
      addedRecordCount:checked.addedRecordCount
    };
  }
}
