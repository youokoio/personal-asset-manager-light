"use strict";

/* ---------- S20b 銀行・株式の口座全体履歴一括編集 ---------- */

let accountHistoryEditAccountIdS20 = null;
let accountHistoryEditRowSequenceS20 = 0;
let accountHistoryEditStateS20 = {
  accountId:null,
  changes:new Map(),
  errors:[],
  message:""
};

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

function getAccountHistoryEditPendingFieldsS20(recordId) {
  return accountHistoryEditStateS20.changes.get(recordId) || {};
}

function getAccountHistoryEditPendingValueS20(snapshot,field) {
  const fields = getAccountHistoryEditPendingFieldsS20(snapshot.id);
  return Object.prototype.hasOwnProperty.call(fields,field)
    ? fields[field]
    : snapshot[field];
}

function setAccountHistoryEditPendingValueS20(snapshot,field,rawValue) {
  const fields = {
    ...getAccountHistoryEditPendingFieldsS20(snapshot.id)
  };
  const definition = ACCOUNT_HISTORY_EDIT_FIELDS_S20[
    getCategory(appData.accounts.find(item => item.id === snapshot.accountId))
  ].find(item => item.field === field);
  const originalValue = snapshot[field] ?? null;
  const normalized = definition && definition.type === "number"
    ? normalizeAccountHistoryNumberS20(rawValue)
    : {value:rawValue,error:null};

  if (!normalized.error && normalized.value === originalValue) {
    delete fields[field];
  } else {
    fields[field] = rawValue;
  }

  if (Object.keys(fields).length) {
    accountHistoryEditStateS20.changes.set(snapshot.id,fields);
  } else {
    accountHistoryEditStateS20.changes.delete(snapshot.id);
  }
  accountHistoryEditStateS20.errors = [];
  accountHistoryEditStateS20.message = "";
}

function getAccountHistoryEditChangedCellCountS20() {
  let count = 0;
  for (const fields of accountHistoryEditStateS20.changes.values()) {
    count += Object.keys(fields).length;
  }
  return count;
}

function renderAccountHistoryEditCellS20(snapshot,field,definition) {
  const cell = document.createElement("td");
  const pending = getAccountHistoryEditPendingValueS20(snapshot,field);
  const originalValue = snapshot[field] ?? null;
  const normalized = definition.type === "number"
    ? normalizeAccountHistoryNumberS20(pending)
    : {value:pending,error:null};
  const changed = normalized.error || normalized.value !== originalValue;

  cell.dataset.historyRecordId = snapshot.id;
  cell.dataset.historyField = field;
  if (changed) cell.classList.add("fx-history-cell-dirty");

  const display = el(
    "span",
    "fx-history-cell-value",
    pending === null || pending === undefined
      ? ""
      : definition.type === "number" && !normalized.error
        ? formatInputNumber(normalized.value)
        : String(pending)
  );
  cell.appendChild(display);
  cell.tabIndex = 0;
  cell.setAttribute("role","button");
  cell.setAttribute("aria-label",definition.label + "を編集");

  const edit = () => {
    if (cell.querySelector("input")) return;
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = definition.type === "number" ? "decimal" : "text";
    input.autocomplete = "off";
    input.className = "fx-history-cell-input";
    input.value = pending === null || pending === undefined
      ? ""
      : String(pending);
    input.setAttribute("aria-label",definition.label + "を編集");
    const scroll = cell.closest(".fx-history-table-wrap");
    const scrollLeft = scroll ? scroll.scrollLeft : null;
    cell.replaceChildren(input);
    input.focus();
    input.select();
    let cancelled = false;

    const finish = () => {
      if (!cell.contains(input)) return;
      if (!cancelled) {
        setAccountHistoryEditPendingValueS20(
          snapshot,
          field,
          input.value
        );
      }
      const updatedCell = renderAccountHistoryEditCellS20(
        snapshot,
        field,
        definition
      );
      cell.replaceWith(updatedCell);
      const toolbar = app.querySelector(".account-history-edit-toolbar");
      if (toolbar) {
        toolbar.replaceWith(renderAccountHistoryEditToolbarS20());
      }
      if (scroll && scrollLeft !== null) scroll.scrollLeft = scrollLeft;
    };

    input.addEventListener("keydown",event => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelled = true;
        input.blur();
      }
    });
    input.addEventListener("blur",finish,{once:true});
  };

  cell.addEventListener("click",edit);
  cell.addEventListener("keydown",event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      edit();
    }
  });
  return cell;
}

function createAccountHistoryEditNewRowS20(account) {
  accountHistoryEditRowSequenceS20 += 1;
  const rowKey = "new-" + accountHistoryEditRowSequenceS20;
  const row = document.createElement("tr");
  row.className = "history-edit-row account-history-edit-new-row";
  row.dataset.historyRowKey = rowKey;
  row.dataset.historyAction = "add";

  const dateCell = document.createElement("td");
  dateCell.className = "fx-history-date-cell";
  dateCell.dataset.historyField = "asOfDate";
  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.required = true;
  dateInput.dataset.historyField = "asOfDate";
  dateInput.setAttribute("aria-label","追加する履歴の対象日");
  dateCell.appendChild(dateInput);
  row.appendChild(dateCell);

  for (const item of ACCOUNT_HISTORY_EDIT_FIELDS_S20[getCategory(account)]) {
    const cell = document.createElement("td");
    cell.dataset.historyField = item.field;
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = item.type === "number" ? "decimal" : "text";
    input.autocomplete = "off";
    input.className = "fx-history-cell-input";
    input.dataset.historyField = item.field;
    input.setAttribute("aria-label",item.label + "（追加行）");
    cell.appendChild(input);
    row.appendChild(cell);
  }

  return row;
}

function collectAccountHistoryEditChangesS20(section) {
  const changes = [];
  for (const [id,fields] of accountHistoryEditStateS20.changes.entries()) {
    if (Object.keys(fields).length) {
      changes.push({
        collection:"snapshots",
        action:"update",
        id,
        fields:{...fields}
      });
    }
  }

  for (const row of section.querySelectorAll(
    '.account-history-edit-new-row[data-history-action="add"]'
  )) {
    const fields = {};
    for (const input of row.querySelectorAll("[data-history-field]")) {
      fields[input.dataset.historyField] = input.value;
    }
    changes.push({
      collection:"snapshots",
      action:"add",
      id:row.dataset.historyRowKey,
      fields
    });
  }
  return changes;
}

function appendAccountHistoryEditErrorsS20(section,errors) {
  section.querySelectorAll(".history-edit-errors").forEach(item =>
    item.remove()
  );
  section.querySelectorAll(".fx-history-cell-invalid").forEach(item =>
    item.classList.remove("fx-history-cell-invalid")
  );

  for (const error of errors) {
    const row = Array.from(section.querySelectorAll(".history-edit-row"))
      .find(item =>
        item.dataset.historyRecordId === error.recordId ||
        item.dataset.historyRowKey === error.recordId
      );
    if (!row) continue;
    const cell = error.field
      ? row.querySelector('[data-history-field="' + error.field + '"]')
      : null;
    const target = cell || row;
    target.classList.add("fx-history-cell-invalid");
    const errorBox = el("div","fx-history-cell-error",error.message);
    target.appendChild(errorBox);
  }

  const generalErrors = errors.filter(error => !error.recordId);
  if (generalErrors.length) {
    section.prepend(el(
      "div",
      "error history-edit-errors",
      generalErrors.map(item => item.message).join(" ")
    ));
  }
}

function saveAccountHistoryEditFromUiS20(accountId,changes,storage) {
  const result = saveAccountHistoryEditsS20(
    appData,
    accountId,
    changes,
    storage,
    new Date().toISOString()
  );
  if (result.ok) appData = result.data;
  return result;
}

function renderAccountHistoryEditToolbarS20() {
  const section = el("section","account-history-edit-toolbar");
  if (accountHistoryEditStateS20.message) {
    section.appendChild(el("div","error",accountHistoryEditStateS20.message));
  }
  if (accountHistoryEditStateS20.errors.length) {
    section.appendChild(el(
      "div",
      "fx-history-edit-errors",
      "入力エラー " + accountHistoryEditStateS20.errors.length +
      "件。赤く表示されたセルを修正してください。"
    ));
  }
  const actions = el("div","actions");
  const saveButton = makeButton(
    "まとめて保存（変更 " + getAccountHistoryEditChangedCellCountS20() + "セル）",
    "history-edit-save"
  );
  saveButton.addEventListener("click",() => {
    const section = app.querySelector(".account-history-edit-section");
    if (!section) return;
    const changes = collectAccountHistoryEditChangesS20(section);
    const result = saveAccountHistoryEditFromUiS20(
      accountHistoryEditStateS20.accountId,
      changes,
      window.localStorage
    );
    if (!result.ok) {
      accountHistoryEditStateS20.errors = result.errors || [];
      accountHistoryEditStateS20.message = result.error ||
        "保存できませんでした。";
      appendAccountHistoryEditErrorsS20(section,result.errors || []);
      const oldMessage = section.querySelector(".history-edit-save-error");
      if (oldMessage) oldMessage.remove();
      section.prepend(el(
        "div",
        "error history-edit-errors history-edit-save-error",
        accountHistoryEditStateS20.message
      ));
      const toolbar = section.querySelector(".account-history-edit-toolbar");
      if (toolbar) toolbar.replaceWith(renderAccountHistoryEditToolbarS20());
      return;
    }
    accountHistoryEditStateS20.changes.clear();
    accountHistoryEditStateS20.errors = [];
    accountHistoryEditStateS20.message = "";
    accountHistoryEditAccountIdS20 = null;
    showMessage(
      "履歴をまとめて保存しました。変更 " +
      result.updatedRecordCount + "件、追加 " +
      result.addedRecordCount + "件。"
    );
    render();
  });
  actions.appendChild(saveButton);
  section.appendChild(actions);
  return section;
}

function renderAccountHistoryEditSectionS20(account) {
  const category = getCategory(account);
  if (!["bank","stock"].includes(category)) return null;

  if (accountHistoryEditStateS20.accountId !== account.id) {
    accountHistoryEditStateS20 = {
      accountId:account.id,
      changes:new Map(),
      errors:[],
      message:""
    };
  }

  const section = el("section","card account-history-edit-section");
  section.appendChild(el("h3","","履歴をまとめて編集"));
  section.appendChild(el(
    "div",
    "help",
    "セルをタップして直接編集します。追加行も表に入力し、「まとめて保存」を押してください。表は左右にスクロールできます。"
  ));
  section.appendChild(renderAccountHistoryEditToolbarS20());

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

  const scroll = el("div","fx-history-table-wrap");
  const table = document.createElement("table");
  table.className = "fx-history-table account-history-edit-table";
  const head = document.createElement("thead");
  const header = document.createElement("tr");
  const dateHeader = document.createElement("th");
  dateHeader.className = "fx-history-date-cell";
  dateHeader.textContent = "対象日";
  header.appendChild(dateHeader);
  for (const item of ACCOUNT_HISTORY_EDIT_FIELDS_S20[category]) {
    const cell = document.createElement("th");
    cell.textContent = item.label;
    header.appendChild(cell);
  }
  head.appendChild(header);
  table.appendChild(head);

  const body = document.createElement("tbody");
  for (const snapshot of snapshots) {
    const row = document.createElement("tr");
    row.className = "history-edit-row";
    row.dataset.historyAction = "update";
    row.dataset.historyRecordId = snapshot.id;
    const dateCell = document.createElement("td");
    dateCell.className = "fx-history-date-cell";
    dateCell.dataset.historyField = "asOfDate";
    dateCell.textContent = formatDateWithWeekday(snapshot.asOfDate);
    row.appendChild(dateCell);
    for (const item of ACCOUNT_HISTORY_EDIT_FIELDS_S20[category]) {
      row.appendChild(renderAccountHistoryEditCellS20(
        snapshot,
        item.field,
        item
      ));
    }
    body.appendChild(row);
  }
  table.appendChild(body);
  scroll.appendChild(table);
  section.appendChild(scroll);

  const actions = el("div","actions");
  const addButton = makeButton(
    "追加行を作る",
    "history-edit-add-row",
    "secondary"
  );
  addButton.addEventListener("click",() => {
    body.appendChild(createAccountHistoryEditNewRowS20(account));
  });
  const closeButton = makeButton(
    "閉じる",
    "history-edit-close",
    "secondary"
  );
  closeButton.addEventListener("click",() => {
    const hasNewRows = section.querySelectorAll(
      ".account-history-edit-new-row"
    ).length > 0;
    const hasChanges = getAccountHistoryEditChangedCellCountS20() > 0;
    if ((hasNewRows || hasChanges) && !window.confirm(
      "未保存の入力があります。閉じると破棄されます。よろしいですか？"
    )) return;
    accountHistoryEditStateS20 = {
      accountId:account.id,
      changes:new Map(),
      errors:[],
      message:""
    };
    accountHistoryEditAccountIdS20 = null;
    render();
  });
  actions.append(addButton,closeButton);
  section.appendChild(actions);
  return section;
}
