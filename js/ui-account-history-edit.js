"use strict";

/* ---------- S20b・S20c 口座別履歴一括編集 ---------- */

let accountHistoryEditAccountIdS20 = null;
let accountHistoryEditRowSequenceS20 = 0;
let accountHistoryEditStateS20 = {
  accountId:null,
  changes:new Map(),
  errors:[],
  message:""
};

const ACCOUNT_HISTORY_HOLDING_EDIT_FIELDS_S20 = [
  {field:"value",label:"評価額（円）",type:"number"},
  {field:"costBasis",label:"取得額（円）",type:"number"},
  {field:"pnl",label:"評価損益（円）",type:"number"},
  {field:"quantity",label:"数量",type:"number"},
  {field:"kind",label:"種別",type:"text"},
  {field:"memo",label:"メモ",type:"text"}
];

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
  ].find(item => item.field === field) ||
    ACCOUNT_HISTORY_HOLDING_EDIT_FIELDS_S20.find(item => item.field === field);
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

function getAccountHistoryEditTodayS20() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2,"0");
  const day = String(today.getDate()).padStart(2,"0");
  return year + "-" + month + "-" + day;
}

function getAccountHistoryEditSharedDateS20(section) {
  const dateInput = section.querySelector(
    '.account-history-edit-new-row input[data-history-field="asOfDate"]'
  );
  return dateInput
    ? dateInput.value
    : getAccountHistoryEditTodayS20();
}

function bindAccountHistoryEditDateS20(section,row) {
  const dateInput = row.querySelector('input[data-history-field="asOfDate"]');
  if (!dateInput) return;
  dateInput.addEventListener("change",() => {
    section.querySelectorAll(
      '.account-history-edit-new-row input[data-history-field="asOfDate"]'
    ).forEach(item => {
      if (item !== dateInput) item.value = dateInput.value;
    });
  });
}

function createAccountHistoryEditNewRowS20(account,asOfDate) {
  accountHistoryEditRowSequenceS20 += 1;
  const row = document.createElement("tr");
  row.className = "history-edit-row account-history-edit-new-row";
  row.dataset.historyRowKey = "new-" + accountHistoryEditRowSequenceS20;
  row.dataset.historyAction = "add";
  row.dataset.historyCollection = "snapshots";
  const dateCell = document.createElement("td");
  dateCell.className = "fx-history-date-cell";
  dateCell.dataset.historyField = "asOfDate";
  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.required = true;
  dateInput.value = asOfDate === undefined
    ? getAccountHistoryEditTodayS20()
    : asOfDate;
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
    if (!Object.keys(fields).length) continue;
    const collection = appData.holdings.some(item => item.id === id)
      ? "holdings"
      : "snapshots";
    changes.push({collection,action:"update",id,fields:{...fields}});
  }
  for (const row of section.querySelectorAll(
    '.account-history-edit-new-row[data-history-action="add"]'
  )) {
    const fields = {};
    for (const input of row.querySelectorAll("[data-history-field]")) {
      if (input.value !== undefined) fields[input.dataset.historyField] = input.value;
    }
    changes.push({
      collection:row.dataset.historyCollection || "snapshots",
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

function createAccountHistoryHoldingNewRowS20(asOfDate) {
  accountHistoryEditRowSequenceS20 += 1;
  const row = document.createElement("tr");
  row.className = "history-edit-row account-history-edit-new-row";
  row.dataset.historyRowKey = "new-" + accountHistoryEditRowSequenceS20;
  row.dataset.historyAction = "add";
  row.dataset.historyCollection = "holdings";
  const dateCell = document.createElement("td");
  dateCell.className = "fx-history-date-cell";
  dateCell.dataset.historyField = "asOfDate";
  const dateInput = document.createElement("input");
  dateInput.type = "date";
  dateInput.required = true;
  dateInput.value = asOfDate === undefined
    ? getAccountHistoryEditTodayS20()
    : asOfDate;
  dateInput.dataset.historyField = "asOfDate";
  dateInput.setAttribute("aria-label","商品別の追加対象日");
  dateCell.appendChild(dateInput);
  row.appendChild(dateCell);
  for (const [field,label] of [["name","商品名"],["wrapper","wrapper"]]) {
    const cell = document.createElement("td");
    cell.dataset.historyField = field;
    const input = document.createElement("input");
    input.type = "text";
    input.autocomplete = "off";
    input.className = "fx-history-cell-input";
    input.dataset.historyField = field;
    input.setAttribute("aria-label",label + "（追加行）");
    cell.appendChild(input);
    row.appendChild(cell);
  }
  for (const item of ACCOUNT_HISTORY_HOLDING_EDIT_FIELDS_S20) {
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
  section.dataset.accountHistoryCategory = category;
  section.appendChild(el("h3","","履歴をまとめて編集"));
  section.appendChild(el(
    "div",
    "help",
    "セルをタップして直接編集します。追加行も表に入力し、「まとめて保存」を押してください。表は左右にスクロールできます。"
  ));
  section.appendChild(renderAccountHistoryEditToolbarS20());
  if (category === "stock") section.appendChild(el("h4","","口座全体（snapshots）"));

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

  const snapshotAddActions = el("div","actions account-history-edit-add-actions");
  const snapshotAddButton = makeButton(
    "今日追加",
    "history-edit-add-row",
    "secondary"
  );
  snapshotAddButton.dataset.historyAddTarget = "snapshots";
  snapshotAddButton.addEventListener("click",() => {
    const row = createAccountHistoryEditNewRowS20(
      account,
      getAccountHistoryEditSharedDateS20(section)
    );
    body.appendChild(row);
    bindAccountHistoryEditDateS20(section,row);
  });
  snapshotAddActions.appendChild(snapshotAddButton);
  section.appendChild(snapshotAddActions);

  if (category === "stock") {
    const holdings = appData.holdings
      .filter(item => item.accountId === account.id)
      .slice()
      .sort((a,b) => {
        const dateOrder = String(b.asOfDate || "").localeCompare(String(a.asOfDate || ""));
        return dateOrder || String(b.recordedAt || "").localeCompare(String(a.recordedAt || ""));
      });
    section.appendChild(el("h4","","商品別（holdings）"));
    section.appendChild(el("div","help","対象日・商品名・wrapperは変更できません。評価額・取得額・評価損益・数量・種別・メモを編集できます。"));
    const holdingScroll = el("div","fx-history-table-wrap");
    const holdingTable = document.createElement("table");
    holdingTable.className = "fx-history-table account-history-edit-table account-history-holdings-table";
    const holdingHead = document.createElement("thead");
    const holdingHeader = document.createElement("tr");
    for (const label of ["対象日","商品名","wrapper"]) {
      const cell = document.createElement("th");
      cell.textContent = label;
      holdingHeader.appendChild(cell);
    }
    for (const item of ACCOUNT_HISTORY_HOLDING_EDIT_FIELDS_S20) {
      const cell = document.createElement("th");
      cell.textContent = item.label;
      holdingHeader.appendChild(cell);
    }
    holdingHead.appendChild(holdingHeader);
    holdingTable.appendChild(holdingHead);
    const holdingBody = document.createElement("tbody");
    for (const holding of holdings) {
      const row = document.createElement("tr");
      row.className = "history-edit-row";
      row.dataset.historyAction = "update";
      row.dataset.historyRecordId = holding.id;
      const dateCell = document.createElement("td");
      dateCell.className = "fx-history-date-cell";
      dateCell.textContent = formatDateWithWeekday(holding.asOfDate);
      row.appendChild(dateCell);
      const nameCell = document.createElement("td");
      nameCell.textContent = holding.name;
      row.appendChild(nameCell);
      const wrapperCell = document.createElement("td");
      wrapperCell.textContent = holding.wrapper;
      row.appendChild(wrapperCell);
      for (const item of ACCOUNT_HISTORY_HOLDING_EDIT_FIELDS_S20) {
        row.appendChild(renderAccountHistoryEditCellS20(holding,item.field,item));
      }
      holdingBody.appendChild(row);
    }
    holdingTable.appendChild(holdingBody);
    holdingScroll.appendChild(holdingTable);
    section.appendChild(holdingScroll);

    const holdingAddActions = el("div","actions account-history-edit-add-actions");
    const holdingAddButton = makeButton(
      "今日追加",
      "history-edit-add-holding-row",
      "secondary"
    );
    holdingAddButton.dataset.historyAddTarget = "holdings";
    holdingAddButton.addEventListener("click",() => {
      const holdingBody = section.querySelector(".account-history-holdings-table tbody");
      if (!holdingBody) return;
      const row = createAccountHistoryHoldingNewRowS20(
        getAccountHistoryEditSharedDateS20(section)
      );
      holdingBody.appendChild(row);
      bindAccountHistoryEditDateS20(section,row);
    });
    holdingAddActions.appendChild(holdingAddButton);
    section.appendChild(holdingAddActions);
  }

  const actions = el("div","actions");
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
  actions.appendChild(closeButton);
  section.appendChild(actions);
  return section;
}
