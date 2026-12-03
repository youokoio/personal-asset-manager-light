"use strict";

/* ---------- 収支設定（家族・分類） ---------- */

let cashflowSettingsEditing = null;

function cashflowSettingsSort(items) {
  return items.slice().sort((a,b) => a.sortOrder - b.sortOrder);
}

function cashflowSettingsValidateName(items,name,currentId) {
  const normalized = typeof name === "string" ? name.trim() : "";
  if (!normalized) throw new Error("名称を入力してください。");
  if (items.some(item => item.id !== currentId && item.name === normalized)) {
    throw new Error("同じ名称がすでに登録されています。");
  }
  return normalized;
}

function cashflowSettingsNameField(labelText,name,value,id) {
  const field = makeField(labelText,name,value,{
    type:"text",
    required:true
  });
  const input = field.querySelector("input");
  const label = field.querySelector("label");
  input.id = id;
  label.htmlFor = id;
  return field;
}

function cashflowSettingsSectionTitle(kind) {
  if (kind === "family") return "家族";
  return kind === "expense" ? "分類（支出）" : "分類（収入）";
}

function cashflowSettingsGetItems(data,kind) {
  if (kind === "family") return cashflowSettingsSort(data.cashflowFamilies || []);
  const categoryKind = kind === "expense" ? "支出" : "収入";
  return cashflowSettingsSort((data.cashflowCategories || []).filter(item =>
    item.kind === categoryKind
  ));
}

function cashflowSettingsRenderSection(data,kind) {
  const section = el("section","card cashflow-settings-section");
  section.appendChild(el("h3","",cashflowSettingsSectionTitle(kind)));
  const items = cashflowSettingsGetItems(data,kind);

  if (items.length === 0) {
    section.appendChild(el("div","empty","登録はありません。"));
  }

  items.forEach((item,index) => {
    const row = el("div","cashflow-record-row cashflow-settings-row");
    const details = el("div","cashflow-record-content cashflow-settings-item");
    details.appendChild(el("strong","",item.name));
    details.appendChild(el(
      "span",
      "cashflow-record-detail",
      item.active ? "有効" : "無効"
    ));
    row.appendChild(details);

    if (cashflowSettingsEditing &&
        cashflowSettingsEditing.kind === kind &&
        cashflowSettingsEditing.id === item.id) {
      const editForm = el("form","cashflow-form cashflow-settings-edit-form");
      editForm.dataset.cashflowSettingsEdit = "true";
      editForm.dataset.kind = kind;
      editForm.dataset.id = item.id;
      editForm.appendChild(cashflowSettingsNameField(
        "名称",
        "name",
        item.name,
        "cashflow-settings-edit-" + kind + "-" + item.id
      ));
      const save = makeButton("保存","cashflow-settings-edit-save","primary small");
      save.type = "submit";
      editForm.appendChild(save);
      editForm.appendChild(makeButton("取消","cashflow-settings-edit-cancel","secondary small"));
      row.appendChild(editForm);
    } else {
      const actions = el("div","cashflow-record-actions cashflow-settings-actions");
      const rename = makeButton("名称変更","cashflow-settings-edit","secondary small");
      rename.dataset.kind = kind;
      rename.dataset.id = item.id;
      actions.appendChild(rename);

      const protectedItem = kind === "family"
        ? item.isCommon === true
        : item.isOther === true;
      const toggle = makeButton(
        item.active ? "無効化" : "有効化",
        "cashflow-settings-toggle",
        "secondary small"
      );
      toggle.dataset.kind = kind;
      toggle.dataset.id = item.id;
      toggle.disabled = protectedItem;
      if (protectedItem) {
        toggle.title = kind === "family"
          ? "家族共通は無効化できません。"
          : "支出のその他は無効化できません。";
      }
      actions.appendChild(toggle);

      const up = makeButton("↑","cashflow-settings-up","secondary small");
      up.dataset.kind = kind;
      up.dataset.id = item.id;
      up.disabled = index === 0;
      actions.appendChild(up);

      const down = makeButton("↓","cashflow-settings-down","secondary small");
      down.dataset.kind = kind;
      down.dataset.id = item.id;
      down.disabled = index === items.length - 1;
      actions.appendChild(down);
      row.appendChild(actions);
    }
    section.appendChild(row);
  });

  const addForm = el("form","cashflow-form cashflow-settings-add-form");
  addForm.dataset.cashflowSettingsForm = "true";
  addForm.dataset.kind = kind;
  addForm.appendChild(cashflowSettingsNameField(
    "追加する名称",
    "name",
    "",
    "cashflow-settings-add-" + kind
  ));
  const add = makeButton("追加","cashflow-settings-add","primary");
  add.type = "submit";
  addForm.appendChild(add);
  section.appendChild(addForm);
  return section;
}

function cashflowSettingsRender(data) {
  const root = el("section","cashflow-settings");
  root.appendChild(el("h3","","収支設定"));
  root.appendChild(el(
    "div",
    "help",
    "家族と分類は、名称を変更しても過去の記録との紐づけを維持します。削除はできません。"
  ));
  root.appendChild(el(
    "div",
    "help",
    "カード代金の銀行口座からの引落は登録しないでください（カードの利用が二重に計上されます）。口座引落は、公共料金・保険料など、カードを経由しない直接の引落だけです。"
  ));
  root.appendChild(cashflowSettingsRenderSection(data,"family"));
  root.appendChild(cashflowSettingsRenderSection(data,"expense"));
  root.appendChild(cashflowSettingsRenderSection(data,"income"));
  return root;
}

function cashflowSettingsSave(updateData,storage = localStorage) {
  const saved = saveCashflowData(updateData,storage);
  appData = saved;
  return saved;
}

function cashflowSettingsAdd(data,kind,name,now,idFactory) {
  const collection = kind === "family"
    ? data.cashflowFamilies
    : data.cashflowCategories;
  const matchingItems = kind === "family"
    ? collection
    : collection.filter(item =>
        item.kind === (kind === "expense" ? "支出" : "収入")
      );
  const normalized = cashflowSettingsValidateName(matchingItems,name,null);
  const sortOrder = matchingItems.reduce((max,item) =>
    Math.max(max,item.sortOrder),-1
  ) + 1;

  if (kind === "family") {
    collection.push({
      id:idFactory(),
      name:normalized,
      sortOrder,
      active:true,
      isCommon:false,
      createdAt:now,
      updatedAt:now
    });
  } else {
    collection.push({
      id:idFactory(),
      kind:kind === "expense" ? "支出" : "収入",
      name:normalized,
      sortOrder,
      active:true,
      isOther:false,
      createdAt:now,
      updatedAt:now
    });
  }
}

function cashflowSettingsRename(data,kind,id,name,now) {
  const items = cashflowSettingsGetItems(data,kind);
  const item = items.find(entry => entry.id === id);
  if (!item) throw new Error("変更する項目が見つかりません。");
  item.name = cashflowSettingsValidateName(items,name,id);
  item.updatedAt = now;
}

function cashflowSettingsToggle(data,kind,id,now) {
  const items = cashflowSettingsGetItems(data,kind);
  const item = items.find(entry => entry.id === id);
  if (!item) throw new Error("変更する項目が見つかりません。");
  if ((kind === "family" && item.isCommon) ||
      (kind !== "family" && item.isOther)) {
    throw new Error("この項目は無効化できません。");
  }
  item.active = !item.active;
  item.updatedAt = now;
}

function cashflowSettingsMove(data,kind,id,direction,now) {
  const collection = kind === "family"
    ? data.cashflowFamilies
    : data.cashflowCategories;
  const items = cashflowSettingsGetItems(data,kind);
  const index = items.findIndex(item => item.id === id);
  if (index < 0) throw new Error("並び順を変更する項目が見つかりません。");
  const nextIndex = index + direction;
  if (nextIndex < 0 || nextIndex >= items.length) return;
  const moved = items[index];
  items.splice(index,1);
  items.splice(nextIndex,0,moved);
  items.forEach((item,position) => {
    const target = collection.find(entry => entry.id === item.id);
    target.sortOrder = position;
    target.updatedAt = now;
  });
}

function cashflowSettingsHandleAction(button) {
  const action = button.dataset.action;
  const kind = button.dataset.kind;
  const id = button.dataset.id;

  if (action === "cashflow-settings-edit") {
    cashflowSettingsEditing = {kind,id};
    cashflowUiRenderCurrent();
    return;
  }
  if (action === "cashflow-settings-edit-cancel") {
    cashflowSettingsEditing = null;
    cashflowUiRenderCurrent();
    return;
  }
  if (action === "cashflow-settings-toggle" ||
      action === "cashflow-settings-up" ||
      action === "cashflow-settings-down") {
    try {
      const now = new Date().toISOString();
      cashflowSettingsSave(data => {
        if (action === "cashflow-settings-toggle") {
          cashflowSettingsToggle(data,kind,id,now);
        } else {
          cashflowSettingsMove(
            data,
            kind,
            id,
            action === "cashflow-settings-up" ? -1 : 1,
            now
          );
        }
      });
      showMessage("設定を保存しました。");
    } catch (error) {
      showMessage(error.message || "設定を保存できませんでした。",true);
    }
    cashflowUiRenderCurrent();
  }
}

app.addEventListener("click",event => {
  const button = event.target.closest("button[data-action^='cashflow-settings-']");
  if (!button) return;
  cashflowSettingsHandleAction(button);
});

app.addEventListener("submit",event => {
  const form = event.target.closest("form[data-cashflow-settings-form],form[data-cashflow-settings-edit]");
  if (!form) return;
  event.preventDefault();
  const input = form.querySelector('[name="name"]');
  const name = input ? input.value : "";
  const kind = form.dataset.kind;
  const now = new Date().toISOString();

  try {
    cashflowSettingsSave(data => {
      if (form.dataset.cashflowSettingsEdit === "true") {
        cashflowSettingsRename(data,kind,form.dataset.id,name,now);
      } else {
        cashflowSettingsAdd(data,kind,name,now,createId);
      }
    });
    cashflowSettingsEditing = null;
    showMessage("設定を保存しました。");
  } catch (error) {
    showMessage(error.message || "設定を保存できませんでした。",true);
  }
  cashflowUiRenderCurrent();
});

const cashflowSettingsBaseRenderTabs = cashflowUiRenderTabs;
cashflowUiRenderTabs = function(root,tab) {
  cashflowSettingsBaseRenderTabs(root,tab);
  const tabs = root.querySelector(".cashflow-tabs");
  const button = makeButton(
    "設定",
    "cashflow-tab",
    tab === "settings" ? "primary" : "secondary"
  );
  button.dataset.tab = "settings";
  button.setAttribute("aria-pressed",String(tab === "settings"));
  tabs.appendChild(button);
};

const cashflowSettingsBaseRenderScreen = renderCashflowScreen;
renderCashflowScreen = function(
  data,
  tab = cashflowSelectedTab,
  month = cashflowSelectedMonth,
  formState = cashflowFormState
) {
  if (tab !== "settings") {
    return cashflowSettingsBaseRenderScreen(data,tab,month,formState);
  }

  const safeData = cashflowUiSafeData(data);
  const root = el("section","cashflow-screen");
  root.appendChild(heading("収支"));
  cashflowUiRenderTabs(root,tab);
  root.appendChild(cashflowSettingsRender(safeData));
  return root;
};
