"use strict";

/* ---------- S20b 銀行・株式の口座全体履歴一括編集 ---------- */

let accountHistoryEditAccountIdS20 = null;
let accountHistoryEditRowSequenceS20 = 0;

const ACCOUNT_HISTORY_EDIT_FIELDS_S20 = {
  bank:[
    {field:"value",label:"口座残高（円）",type:"number"},
    {field:"memo",label:"メモ",type:"text"}
  ],
  stock:[
    {field:"value",label:"総資産（円）",type:"number"},
    {field:"effectivePrincipal",label:"有効元本（円）",type:"number"},
    {field:"pnl",label:"評価損益（円）",type:"number"},
    {field:"realizedPnlTotal",label:"累積確定損益（円）",type:"number"},
    {field:"cash",label:"現金（円）",type:"number"},
    {field:"memo",label:"メモ",type:"text"}
  ]
};

function createAccountHistoryEditFieldS20(
  row,
  rowKey,
  field,
  label,
  value,
  type
) {
  const inputName = "history-" + rowKey + "-" + field;
  const wrapper = type === "text"
    ? makeField(label,inputName,value ?? "",{textarea:true})
    : makeNumericField(label,inputName,value ?? "",{});

  const input = wrapper.querySelector("input,textarea");
  input.dataset.historyField = field;
  input.dataset.originalValue = value === null ||
    value === undefined
      ? ""
      : String(value).replace(/,/g,"").trim();

  row.appendChild(wrapper);
  return input;
}

function createAccountHistoryEditRowS20(
  account,
  snapshot,
  rowKey,
  isNew
) {
  const category = getCategory(account);
  const row = el("section","card history-edit-row");
  row.dataset.historyRowKey = rowKey;
  row.dataset.historyAction = isNew ? "add" : "update";

  if (!isNew) {
    row.dataset.historyRecordId = snapshot.id;
    row.appendChild(el(
      "h4",
      "",
      "対象日：" + formatDateWithWeekday(snapshot.asOfDate)
    ));
  } else {
    const dateField = makeField(
      "対象日",
      "history-" + rowKey + "-asOfDate",
      "",
      {type:"date",required:true}
    );
    const dateInput = dateField.querySelector("input");
    dateInput.dataset.historyField = "asOfDate";
    row.appendChild(dateField);
  }

  for (const item of ACCOUNT_HISTORY_EDIT_FIELDS_S20[category]) {
    createAccountHistoryEditFieldS20(
      row,
      rowKey,
      item.field,
      item.label,
      isNew ? "" : snapshot[item.field],
      item.type
    );
  }

  return row;
}

function collectAccountHistoryEditChangesS20(section) {
  const changes = [];

  for (const row of section.querySelectorAll(".history-edit-row")) {
    const action = row.dataset.historyAction;
    const fields = {};

    for (const input of row.querySelectorAll(
      "[data-history-field]"
    )) {
      const field = input.dataset.historyField;
      const rawValue = input.value;

      if (action === "add") {
        fields[field] = rawValue;
        continue;
      }

      const normalizedRaw = input.tagName === "TEXTAREA"
        ? rawValue
        : rawValue.replace(/,/g,"").trim();
      const originalValue = input.dataset.originalValue ?? "";

      if (normalizedRaw !== originalValue) {
        fields[field] = rawValue;
      }
    }

    if (action === "add") {
      changes.push({
        collection:"snapshots",
        action:"add",
        id:row.dataset.historyRowKey,
        fields
      });
    } else if (Object.keys(fields).length > 0) {
      changes.push({
        collection:"snapshots",
        action:"update",
        id:row.dataset.historyRecordId,
        fields
      });
    }
  }

  return changes;
}

function appendAccountHistoryEditErrorsS20(section,errors) {
  section.querySelectorAll(".history-edit-errors").forEach(item =>
    item.remove()
  );

  const grouped = new Map();

  for (const error of errors) {
    const key = error.recordId || "";
    if (!grouped.has(key)) grouped.set(key,[]);
    grouped.get(key).push(error.message);
  }

  for (const row of section.querySelectorAll(".history-edit-row")) {
    const key = row.dataset.historyAction === "add"
      ? row.dataset.historyRowKey
      : row.dataset.historyRecordId;
    const messages = grouped.get(key) || [];

    if (!messages.length) continue;

    const errorBox = el("div","error history-edit-errors");
    errorBox.textContent = messages.join(" ");
    row.appendChild(errorBox);
  }

  const generalErrors = errors.filter(error => !error.recordId);
  if (generalErrors.length) {
    const errorBox = el("div","error history-edit-errors");
    errorBox.textContent = generalErrors.map(item =>
      item.message
    ).join(" ");
    section.prepend(errorBox);
  }
}

function saveAccountHistoryEditFromUiS20(
  accountId,
  changes,
  storage
) {
  const result = saveAccountHistoryEditsS20(
    appData,
    accountId,
    changes,
    storage,
    new Date().toISOString()
  );

  if (result.ok) {
    appData = result.data;
  }

  return result;
}

function renderAccountHistoryEditSectionS20(account) {
  const category = getCategory(account);

  if (!["bank","stock"].includes(category)) return null;

  const section = el("section","card");
  section.appendChild(el("h3","","履歴をまとめて編集"));
  section.appendChild(el(
    "div",
    "help",
    "変更したセルと追加した行をまとめて保存します。削除はできません。"
  ));

  const snapshots = appData.snapshots
    .filter(item => item.accountId === account.id)
    .slice()
    .sort((a,b) => {
      const dateOrder = String(b.asOfDate || "").localeCompare(
        String(a.asOfDate || "")
      );
      if (dateOrder !== 0) return dateOrder;
      return String(b.recordedAt || "").localeCompare(
        String(a.recordedAt || "")
      );
    });

  const rows = el("div","history-edit-rows");
  section.appendChild(rows);

  if (!snapshots.length) {
    rows.appendChild(el(
      "div",
      "empty",
      "この口座の履歴はまだありません。"
    ));
  } else {
    for (const snapshot of snapshots) {
      const rowKey = "existing-" + snapshot.id;
      rows.appendChild(createAccountHistoryEditRowS20(
        account,
        snapshot,
        rowKey,
        false
      ));
    }
  }

  const addRow = () => {
    accountHistoryEditRowSequenceS20 += 1;
    const rowKey = "new-" + accountHistoryEditRowSequenceS20;
    const row = createAccountHistoryEditRowS20(
      account,
      null,
      rowKey,
      true
    );
    rows.appendChild(row);
  };

  const actions = el("div","actions");
  const addButton = makeButton(
    "追加行を作る",
    "history-edit-add-row",
    "secondary"
  );
  addButton.addEventListener("click",addRow);

  const saveButton = makeButton(
    "まとめて保存",
    "history-edit-save"
  );
  saveButton.addEventListener("click",() => {
    const changes = collectAccountHistoryEditChangesS20(section);

    const result = saveAccountHistoryEditFromUiS20(
      account.id,
      changes,
      window.localStorage
    );

    if (!result.ok) {
      appendAccountHistoryEditErrorsS20(
        section,
        result.errors || []
      );

      const message = el(
        "div",
        "error history-edit-errors",
        result.error || "保存できませんでした。"
      );
      section.prepend(message);
      return;
    }

    accountHistoryEditAccountIdS20 = null;
    showMessage(
      "履歴をまとめて保存しました。変更 " +
      result.updatedRecordCount + "件、追加 " +
      result.addedRecordCount + "件。"
    );
    render();
  });

  const cancelButton = makeButton(
    "閉じる",
    "history-edit-close",
    "secondary"
  );
  cancelButton.addEventListener("click",() => {
    accountHistoryEditAccountIdS20 = null;
    render();
  });

  actions.append(addButton,saveButton,cancelButton);
  section.appendChild(actions);

  return section;
}
