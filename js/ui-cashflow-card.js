"use strict";

let cashflowCardSelectedId = null;
let cashflowCardSelectedPeriodKey = null;
let cashflowCardSettingState = null;
let cashflowCardRecordDefaults = null;

function cashflowCardUiLatestConfigs(data) {
  return cashflowUiLatestCardConfigs(data);
}

function cashflowCardUiSettingDescription(closeDay,payOffsetMonths,payDay) {
  let periodText = "締め日未設定";
  if (Number.isInteger(closeDay) && closeDay >= 0 && closeDay <= 31) {
    if (closeDay === 0) periodText = "毎月1日〜末日";
    else if (closeDay === 31) periodText = "前月末日翌日〜当月末日";
    else periodText = "前月" + (closeDay + 1) + "日〜当月" + closeDay + "日";
  }

  const offsets = ["当月","翌月","翌々月"];
  const offsetText = Number.isInteger(payOffsetMonths) &&
    payOffsetMonths >= 0 && payOffsetMonths <= 2
      ? offsets[payOffsetMonths]
      : "引落月未設定";
  const dayText = Number.isInteger(payDay) && payDay >= 0 && payDay <= 31
    ? payDay === 0 ? "末日" : payDay + "日"
    : "引落日未設定";

  return "集計期間：" + periodText + "／引落：" + offsetText + dayText;
}

function cashflowCardUiReadDay(form,name) {
  const input = form.querySelector('[name="' + name + '"]');
  if (!input || input.value === "") return null;
  const value = Number(input.value);
  return Number.isInteger(value) && value >= 0 && value <= 31
    ? value
    : null;
}

function cashflowCardUiSelectDay(form,name,value) {
  const input = form.querySelector('[name="' + name + '"]');
  const group = form.querySelector(
    '[data-cashflow-card-day-group="' + name + '"]'
  );
  if (!input || !group) return;

  input.value = String(value);
  group.querySelectorAll("button").forEach(button => {
    const selected = button.dataset.value === String(value);
    button.className = selected
      ? "primary small"
      : "secondary small";
    button.setAttribute("aria-pressed",String(selected));
  });
}

function cashflowCardUiUpdateSettingDescription(form) {
  const closeDay = cashflowCardUiReadDay(form,"closeDay");
  const payDay = cashflowCardUiReadDay(form,"payDay");
  const offsetInput = form.querySelector('[name="payOffsetMonths"]');
  const offset = offsetInput && offsetInput.value !== ""
    ? Number(offsetInput.value)
    : null;
  const description = form.querySelector(
    "[data-cashflow-card-setting-description]"
  );

  if (description) {
    description.textContent = cashflowCardUiSettingDescription(
      closeDay,offset,payDay
    );
  }
}

function cashflowCardUiDayField(form,label,name,value) {
  const wrapper = el("div","field");
  wrapper.appendChild(el("label","",label));

  const input = document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = Number.isInteger(value) ? String(value) : "";
  wrapper.appendChild(input);

  const group = el("div","cashflow-choice-buttons");
  group.dataset.cashflowCardDayGroup = name;

  for (let day=1;day<=31;day+=1) {
    const button = makeButton(
      String(day) + "日",
      "cashflow-card-setting-day",
      day === value ? "primary small" : "secondary small"
    );
    button.type = "button";
    button.dataset.field = name;
    button.dataset.value = String(day);
    button.setAttribute("aria-pressed",String(day === value));
    group.appendChild(button);
  }

  const lastDay = makeButton(
    "末日",
    "cashflow-card-setting-day",
    value === 0 ? "primary small" : "secondary small"
  );
  lastDay.type = "button";
  lastDay.dataset.field = name;
  lastDay.dataset.value = "0";
  lastDay.setAttribute("aria-pressed",String(value === 0));
  group.appendChild(lastDay);

  wrapper.appendChild(group);
  form.appendChild(wrapper);
}

function cashflowCardUiAppendOffsetField(form,value) {
  const wrapper = el("div","field");
  wrapper.appendChild(el("label","","引落月"));
  const select = document.createElement("select");
  select.name = "payOffsetMonths";
  select.required = true;

  for (const item of [
    {value:"",label:"選択してください"},
    {value:"0",label:"当月"},
    {value:"1",label:"翌月"},
    {value:"2",label:"翌々月"}
  ]) {
    const option = document.createElement("option");
    option.value = item.value;
    option.textContent = item.label;
    select.appendChild(option);
  }

  select.value = Number.isInteger(value) ? String(value) : "";
  wrapper.appendChild(select);
  form.appendChild(wrapper);
}

function cashflowCardUiRenderSettingForm(data) {
  if (!cashflowCardSettingState) return null;

  const state = cashflowCardSettingState;
  const latest = state.cardId
    ? cashflowCardUiLatestConfigs(data).find(card =>
        card.cardId === state.cardId
      )
    : null;

  const section = el("section","card cashflow-form-card");
  section.appendChild(el(
    "h4",
    "",
    latest ? "カード設定の変更" : "カードの追加"
  ));
  section.appendChild(el(
    "div",
    "help",
    "変更・停止・再開は、適用開始月を指定して新しい履歴として登録します。過去の設定は変更しません。"
  ));

  const form = el("form","cashflow-form");
  form.dataset.cashflowCardSetting = "true";
  cashflowUiFormError(form);

  form.appendChild(makeField(
    "カード名",
    "name",
    latest ? latest.name : "",
    {type:"text",required:true}
  ));
  form.appendChild(makeField(
    "適用開始月",
    "effectiveFrom",
    "",
    {type:"month",required:true}
  ));
  cashflowCardUiDayField(
    form,"締め日","closeDay",latest ? latest.closeDay : null
  );
  cashflowCardUiAppendOffsetField(
    form,latest ? latest.payOffsetMonths : null
  );
  cashflowCardUiDayField(
    form,"引落日","payDay",latest ? latest.payDay : null
  );
  form.appendChild(makeField(
    "メモ","memo",latest ? latest.memo : "",{type:"text"}
  ));
  form.appendChild(el("div","help","登録状態：" + state.status));

  const description = el("div","help","");
  description.dataset.cashflowCardSettingDescription = "true";
  form.appendChild(description);
  cashflowCardUiUpdateSettingDescription(form);

  form.addEventListener("change",() => {
    cashflowCardUiUpdateSettingDescription(form);
  });

  const actions = el("div","form-actions");
  const save = makeButton(
    "この内容で登録",
    "cashflow-card-setting-submit",
    "primary"
  );
  save.type = "submit";
  actions.appendChild(save);
  actions.appendChild(makeButton(
    "キャンセル",
    "cashflow-card-setting-cancel",
    "secondary"
  ));
  form.appendChild(actions);
  section.appendChild(form);
  return section;
}

function cashflowCardUiRenderSettingsSection(data) {
  const section = el("section","card cashflow-settings-section");
  section.appendChild(el("h3","","カード"));
  section.appendChild(el(
    "div",
    "help",
    "カードの設定変更は履歴として保存します。既存の期間や個別支出の振り分けが変わる変更は保存できません。"
  ));
  section.appendChild(makeButton(
    "カードを追加",
    "cashflow-card-setting-add",
    "primary"
  ));

  const cards = cashflowCardUiLatestConfigs(data);
  if (cards.length === 0) {
    section.appendChild(el("div","empty","カードは登録されていません。"));
  }

  for (const card of cards) {
    const cardSection = el("section","cashflow-rule-card");
    cardSection.appendChild(el("h4","",card.name));
    cashflowUiAppendMetric(cardSection,"状態",card.status);
    cashflowUiAppendMetric(cardSection,"適用開始",card.effectiveFrom);
    cashflowUiAppendMetric(
      cardSection,
      "設定",
      cashflowCardUiSettingDescription(
        card.closeDay,card.payOffsetMonths,card.payDay
      )
    );

    const actions = el("div","form-actions");
    const change = makeButton(
      "変更","cashflow-card-setting-edit","secondary small"
    );
    change.dataset.id = card.cardId;
    actions.appendChild(change);

    const statusAction = makeButton(
      card.status === "有効" ? "停止" : "再開",
      card.status === "有効"
        ? "cashflow-card-setting-stop"
        : "cashflow-card-setting-resume",
      "secondary small"
    );
    statusAction.dataset.id = card.cardId;
    actions.appendChild(statusAction);
    cardSection.appendChild(actions);

    const history = el("details","cashflow-rule-history");
    history.appendChild(el("summary","","過去の設定履歴"));
    const historyItems = (data.cashflowCards || [])
      .filter(item => item.cardId === card.cardId)
      .slice()
      .sort((a,b) =>
        b.effectiveFrom.localeCompare(a.effectiveFrom)
      );

    for (const item of historyItems) {
      const row = el("div","cashflow-rule-history-row");
      row.appendChild(el(
        "strong",
        "",
        item.effectiveFrom + "　" + item.status + "　" + item.name
      ));
      row.appendChild(el(
        "div",
        "cashflow-record-detail",
        cashflowCardUiSettingDescription(
          item.closeDay,item.payOffsetMonths,item.payDay
        )
      ));
      if (item.memo) {
        row.appendChild(el("div","cashflow-record-memo",item.memo));
      }
      history.appendChild(row);
    }

    cardSection.appendChild(history);
    section.appendChild(cardSection);
  }

  const form = cashflowCardUiRenderSettingForm(data);
  if (form) section.appendChild(form);
  return section;
}

function cashflowCardUiPeriodKeys(data,cardId) {
  const configs = (data.cashflowCards || []).filter(card =>
    card.cardId === cardId
  );
  if (configs.length === 0) return [];

  const firstMonth = configs.reduce((earliest,card) =>
    card.effectiveFrom < earliest ? card.effectiveFrom : earliest,
    configs[0].effectiveFrom
  );
  const today = localDateString();
  const todayPeriod = cashflowCardPeriodKeyForDate(
    data.cashflowCards,cardId,today
  );
  const lastMonth = todayPeriod || today.slice(0,7);
  if (firstMonth > lastMonth) return [];

  const result = [];
  let month = firstMonth;
  while (month <= lastMonth) {
    if (cashflowCardGetPeriod(data.cashflowCards,cardId,month)) {
      result.push(month);
    }
    month = cashflowUiShiftMonth(month,1);
  }
  return result.reverse();
}

function cashflowCardUiRenderPeriodList(data,cardId,periodKeys) {
  const section = el("section","cashflow-subsection");
  section.appendChild(el("h4","","期間一覧"));

  if (periodKeys.length === 0) {
    section.appendChild(el("div","empty","表示できる期間はありません。"));
    return section;
  }

  for (const periodKey of periodKeys) {
    const result = cashflowCardCalculatePeriod(data,cardId,periodKey);
    if (!result) continue;

    const button = document.createElement("button");
    button.type = "button";
    button.className = periodKey === cashflowCardSelectedPeriodKey
      ? "cashflow-card-period-row primary"
      : "cashflow-card-period-row secondary";
    button.dataset.action = "cashflow-card-period-select";
    button.dataset.periodKey = periodKey;

    button.appendChild(el(
      "div",
      "cashflow-card-period-line",
      formatDateWithWeekday(result.startDate) + "〜" +
        formatDateWithWeekday(result.endDate) +
        "／引落 " + formatDateWithWeekday(result.paymentDate)
    ));

    const secondLine = el(
      "div",
      "cashflow-card-period-line",
      "総額 " + formatYen(result.totalAmount) +
        "／個別 " + formatYen(result.individualTotal) +
        "／その他 " +
        (result.otherAmount === null
          ? "総額未入力"
          : formatYen(result.otherAmount))
    );
    const status = el(
      "span",
      "cashflow-status-badge",
      result.status
    );
    secondLine.appendChild(status);
    if (result.overAmount > 0) {
      secondLine.appendChild(el(
        "span",
        "cashflow-record-detail",
        "超過 " + formatYen(result.overAmount)
      ));
    }
    button.appendChild(secondLine);
    section.appendChild(button);
  }

  return section;
}

function cashflowCardUiRenderTotalForm(data,result) {
  const form = el("form","cashflow-form cashflow-card-total-form");
  form.dataset.cashflowCardTotal = "true";
  form.dataset.cardId = result.cardId;
  form.dataset.periodKey = result.periodKey;
  cashflowUiFormError(form);

  const savedTotal = (data.cashflowCardTotals || []).find(item =>
    item.cardId === result.cardId &&
    item.periodKey === result.periodKey
  );

  form.appendChild(makeNumericField(
    "利用総額（円）",
    "totalAmount",
    result.totalAmount === null ? "" : result.totalAmount
  ));
  form.appendChild(makeField(
    "メモ",
    "memo",
    savedTotal ? savedTotal.memo : "",
    {type:"text"}
  ));
  form.appendChild(el(
    "div",
    "help",
    "空欄で保存すると、総額未入力に戻ります。"
  ));

  const actions = el("div","form-actions");
  const save = makeButton(
    "総額を保存",
    "cashflow-card-total-submit",
    "primary"
  );
  save.type = "submit";
  actions.appendChild(save);
  form.appendChild(actions);
  return form;
}

function cashflowCardUiRenderIndividualList(data,cardId,periodKey) {
  const section = el("section","cashflow-subsection");
  section.appendChild(el("h4","","個別支出"));

  const records = (data.cashflowRecords || [])
    .filter(record =>
      record &&
      record.kind === "支出" &&
      record.paymentMethod === "カード" &&
      record.cardId === cardId &&
      cashflowCardPeriodKeyForDate(
        data.cashflowCards,cardId,record.date
      ) === periodKey
    )
    .slice()
    .sort((a,b) =>
      b.date.localeCompare(a.date) ||
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );

  if (records.length === 0) {
    section.appendChild(el("div","empty","個別支出はありません。"));
  }

  for (const record of records) {
    const row = el(
      "div",
      record.cancelled
        ? "cashflow-record-row cashflow-record-cancelled"
        : "cashflow-record-row"
    );
    const content = el("div","cashflow-record-content");
    content.appendChild(el(
      "strong",
      "cashflow-record-title",
      formatDateWithWeekday(record.date) + "　" + record.itemName
    ));
    content.appendChild(el(
      "div",
      "cashflow-record-detail",
      cashflowUiFamilyName(data,record.familyId) + "／" +
        cashflowUiCategoryName(data,record.categoryId,record.category) +
        "／" + formatYen(record.amount) +
        (record.cancelled ? "／取消" : "")
    ));
    if (record.memo) {
      content.appendChild(el("div","cashflow-record-memo",record.memo));
    }
    row.appendChild(content);
    section.appendChild(row);
  }

  return section;
}

function cashflowCardUiRenderPeriodDetail(data,cardId,periodKey) {
  const section = el("section","card cashflow-card-period-detail");
  const result = cashflowCardCalculatePeriod(data,cardId,periodKey);

  if (!result) {
    section.appendChild(el("div","empty","対象期間がありません。"));
    return section;
  }

  section.appendChild(el("h4","",periodKey + "　" + result.status));
  cashflowUiAppendMetric(
    section,
    "利用期間",
    formatDateWithWeekday(result.startDate) + "〜" +
      formatDateWithWeekday(result.endDate)
  );
  cashflowUiAppendMetric(
    section,
    "引落日（表示のみ）",
    formatDateWithWeekday(result.paymentDate)
  );
  cashflowUiAppendMetric(section,"利用総額",formatYen(result.totalAmount));
  cashflowUiAppendMetric(section,"個別支出合計",formatYen(result.individualTotal));
  cashflowUiAppendMetric(
    section,
    "その他",
    result.otherAmount === null ? "総額未入力" : formatYen(result.otherAmount)
  );

  if (result.overAmount > 0) {
    section.appendChild(el(
      "div",
      "error",
      "個別支出合計が利用総額を " +
        formatYen(result.overAmount) + " 超過しています。"
    ));
  }

  section.appendChild(cashflowCardUiRenderTotalForm(data,result));
  section.appendChild(cashflowCardUiRenderIndividualList(
    data,cardId,periodKey
  ));

  const add = makeButton(
    "個別支出を追加",
    "cashflow-card-add-record",
    "primary"
  );
  add.dataset.cardId = cardId;
  add.dataset.periodKey = periodKey;
  section.appendChild(add);
  return section;
}

function cashflowCardUiRenderTab(data) {
  const section = el("section","card cashflow-card-tab");
  section.appendChild(el("h3","","カード利用"));

  const cards = cashflowCardUiLatestConfigs(data);
  if (cards.length === 0) {
    section.appendChild(el(
      "div",
      "empty",
      "カードは登録されていません。設定タブから追加してください。"
    ));
    return section;
  }

  if (!cards.some(card => card.cardId === cashflowCardSelectedId)) {
    cashflowCardSelectedId = cards[0].cardId;
    cashflowCardSelectedPeriodKey = null;
  }

  const selectorField = el("div","field");
  selectorField.appendChild(el("label","","カード"));
  const selector = document.createElement("select");
  selector.name = "cashflowCardSelectedId";

  for (const card of cards) {
    const option = document.createElement("option");
    option.value = card.cardId;
    option.textContent = card.name +
      (card.status === "停止" ? "（停止・履歴閲覧）" : "");
    selector.appendChild(option);
  }

  selector.value = cashflowCardSelectedId;
  selectorField.appendChild(selector);
  section.appendChild(selectorField);

  const periodKeys = cashflowCardUiPeriodKeys(
    data,cashflowCardSelectedId
  );
  if (!periodKeys.includes(cashflowCardSelectedPeriodKey)) {
    cashflowCardSelectedPeriodKey = periodKeys[0] || null;
  }

  section.appendChild(cashflowCardUiRenderPeriodList(
    data,cashflowCardSelectedId,periodKeys
  ));

  if (cashflowCardSelectedPeriodKey) {
    section.appendChild(cashflowCardUiRenderPeriodDetail(
      data,cashflowCardSelectedId,cashflowCardSelectedPeriodKey
    ));
  }
  return section;
}

/* ---------- 既存画面への接続 ---------- */

const cashflowCardBaseRenderTabs = cashflowUiRenderTabs;
cashflowUiRenderTabs = function(root,tab) {
  cashflowCardBaseRenderTabs(root,tab);
  const tabs = root.querySelector(".cashflow-tabs");
  if (!tabs) return;

  const button = makeButton(
    "カード",
    "cashflow-tab",
    tab === "cards" ? "primary" : "secondary"
  );
  button.dataset.tab = "cards";
  button.setAttribute("aria-pressed",String(tab === "cards"));

  const settingsButton = tabs.querySelector(
    'button[data-tab="settings"]'
  );
  if (settingsButton) tabs.insertBefore(button,settingsButton);
  else tabs.appendChild(button);
};

const cashflowCardBaseSettingsRender = cashflowSettingsRender;
cashflowSettingsRender = function(data) {
  const root = cashflowCardBaseSettingsRender(data);
  root.appendChild(cashflowCardUiRenderSettingsSection(data));
  return root;
};

const cashflowCardBaseRecordForm = cashflowUiRenderRecordForm;
cashflowUiRenderRecordForm = function(data,record) {
  const section = cashflowCardBaseRecordForm(data,record);
  const defaults = cashflowCardRecordDefaults;

  if (!record && defaults) {
    const kindButton = section.querySelector('button[data-value="支出"]');
    if (kindButton) kindButton.click();

    const paymentButton = section.querySelector('button[data-value="カード"]');
    if (paymentButton) paymentButton.click();

    const familySelect = section.querySelector('[name="familyId"]');
    if (familySelect) {
      familySelect.value = CASHFLOW_COMMON_FAMILY_ID;
    }

    const dateInput = section.querySelector('[name="date"]');
    if (dateInput) dateInput.value = defaults.date;

    const cardSelect = section.querySelector('[name="cardId"]');
    if (cardSelect) {
      let option = Array.from(cardSelect.options).find(item =>
        item.value === defaults.cardId
      );
      if (!option) {
        option = document.createElement("option");
        option.value = defaults.cardId;
        option.textContent = cashflowUiCardName(data,defaults.cardId);
        cardSelect.appendChild(option);
      }
      cardSelect.value = defaults.cardId;
    }
  }

  return section;
};

const cashflowCardBaseRenderScreen = renderCashflowScreen;
renderCashflowScreen = function(
  data,
  tab = cashflowSelectedTab,
  month = cashflowSelectedMonth,
  formState = cashflowFormState
) {
  if (tab !== "cards") {
    return cashflowCardBaseRenderScreen(data,tab,month,formState);
  }

  const safeData = cashflowUiSafeData(data);
  const root = el("section","cashflow-screen");
  root.appendChild(heading("収支"));
  cashflowUiRenderTabs(root,tab);

  if (formState && formState.type === "card-record") {
    cashflowCardRecordDefaults = formState;
    root.appendChild(cashflowUiRenderRecordForm(safeData,null));
    cashflowCardRecordDefaults = null;
  } else {
    root.appendChild(cashflowCardUiRenderTab(safeData));
  }

  return root;
};

/* ---------- 月次画面への集計表示 ---------- */

const cashflowCardBaseMonthlyRender = cashflowUiRenderMonthly;
cashflowUiRenderMonthly = function(data,month) {
  const section = cashflowCardBaseMonthlyRender(data,month);
  const summary = calculateCashflowMonthlySummary(data,month);
  const metrics = section.querySelector(".cashflow-metrics");

  if (metrics) {
    cashflowUiAppendMetric(
      metrics,
      "カード未登録分",
      formatYen(summary.cardUnregisteredExpenseTotal)
    );
  }

  const familyDetails = el("details","cashflow-subsection");
  familyDetails.open = true;
  familyDetails.appendChild(el("summary","","家族別"));

  for (const family of summary.familyTotals) {
    cashflowUiAppendMetric(
      familyDetails,
      family.familyName,
      "支出 " + formatYen(family.expenseTotal) +
        "／収入 " + formatYen(family.incomeTotal)
    );
  }

  const paymentDetails = el("details","cashflow-subsection");
  paymentDetails.open = true;
  paymentDetails.appendChild(el("summary","","支払方法別"));

  for (const item of summary.paymentMethodTotals) {
    cashflowUiAppendMetric(
      paymentDetails,
      item.paymentMethod,
      formatYen(item.amount)
    );
  }

  const cumulative = section.querySelector(".cashflow-cumulative");
  if (cumulative) {
    section.insertBefore(familyDetails,cumulative);
    section.insertBefore(paymentDetails,cumulative);
  } else {
    section.append(familyDetails,paymentDetails);
  }

  return section;
};

/* ---------- カード設定・期間総額・個別支出のイベント ---------- */

function cashflowCardUiStartSetting(cardId,status) {
  const latest = cardId
    ? cashflowCardUiLatestConfigs(appData).find(card =>
        card.cardId === cardId
      )
    : null;

  cashflowCardSettingState = {
    cardId:cardId || null,
    status:status || (latest ? latest.status : "有効")
  };
  cashflowUiRenderCurrent();
}

function cashflowCardUiHandleClick(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;

  if (action === "cashflow-card-setting-add") {
    cashflowCardUiStartSetting(null,"有効");
  } else if (action === "cashflow-card-setting-edit") {
    cashflowCardUiStartSetting(id,null);
  } else if (action === "cashflow-card-setting-stop") {
    cashflowCardUiStartSetting(id,"停止");
  } else if (action === "cashflow-card-setting-resume") {
    cashflowCardUiStartSetting(id,"有効");
  } else if (action === "cashflow-card-setting-cancel") {
    cashflowCardSettingState = null;
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-card-setting-day") {
    const form = button.closest("form");
    if (!form) return;
    cashflowCardUiSelectDay(
      form,
      button.dataset.field,
      Number(button.dataset.value)
    );
    cashflowCardUiUpdateSettingDescription(form);
  } else if (action === "cashflow-card-period-select") {
    cashflowCardSelectedPeriodKey = button.dataset.periodKey;
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-card-add-record") {
    const cardId = button.dataset.cardId;
    const periodKey = button.dataset.periodKey;
    const period = cashflowCardGetPeriod(
      appData.cashflowCards,cardId,periodKey
    );

    if (!period) {
      showMessage("対象のカード期間がありません。",true);
      return;
    }

    cashflowFormState = {
      type:"card-record",
      cardId,
      periodKey,
      date:period.startDate
    };
    cashflowUiRenderCurrent();
  }
}

function cashflowCardUiHandleSubmit(event) {
  const settingForm = event.target.closest(
    "form[data-cashflow-card-setting]"
  );

  if (settingForm) {
    event.preventDefault();

    try {
      const nameInput = settingForm.querySelector('[name="name"]');
      const effectiveInput = settingForm.querySelector('[name="effectiveFrom"]');
      const memoInput = settingForm.querySelector('[name="memo"]');
      const offsetInput = settingForm.querySelector('[name="payOffsetMonths"]');
      const name = nameInput ? nameInput.value.trim() : "";
      const effectiveFrom = effectiveInput ? effectiveInput.value : "";
      const memo = memoInput ? memoInput.value : "";
      const closeDay = cashflowCardUiReadDay(settingForm,"closeDay");
      const payDay = cashflowCardUiReadDay(settingForm,"payDay");
      const payOffsetMonths = offsetInput && offsetInput.value !== ""
        ? Number(offsetInput.value)
        : null;

      if (!name) throw new Error("カード名を入力してください。");
      if (!isValidCashflowMonth(effectiveFrom)) {
        throw new Error("適用開始月を正しく入力してください。");
      }
      if (closeDay === null || payDay === null) {
        throw new Error("締め日と引落日を選択してください。");
      }
      if (!Number.isInteger(payOffsetMonths) ||
          payOffsetMonths < 0 || payOffsetMonths > 2) {
        throw new Error("引落月を選択してください。");
      }

      const duplicate = cashflowCardUiLatestConfigs(appData).some(card =>
        card.cardId !== cashflowCardSettingState.cardId &&
        card.name === name
      );
      if (duplicate) {
        throw new Error("同じカード名がすでに登録されています。");
      }

      const saved = saveCashflowCardSetting({
        cardId:cashflowCardSettingState.cardId,
        effectiveFrom,
        status:cashflowCardSettingState.status,
        name,
        closeDay,
        payOffsetMonths,
        payDay,
        memo
      });

      appData = saved;
      const newCard = cashflowCardUiLatestConfigs(saved).find(card =>
        card.name === name
      );
      if (newCard) cashflowCardSelectedId = newCard.cardId;
      cashflowCardSelectedPeriodKey = null;
      cashflowCardSettingState = null;
      showMessage("カード設定を保存しました。");
      cashflowUiRenderCurrent();
    } catch (error) {
      cashflowUiShowFormError(
        settingForm.querySelector(".error"),
        error
      );
    }
    return;
  }

  const totalForm = event.target.closest(
    "form[data-cashflow-card-total]"
  );
  if (totalForm) {
    event.preventDefault();

    try {
      const amountInput = totalForm.querySelector('[name="totalAmount"]');
      const memoInput = totalForm.querySelector('[name="memo"]');
      const rawAmount = amountInput ? amountInput.value.trim() : "";
      const totalAmount = rawAmount === ""
        ? null
        : toNumberOrNull(rawAmount);

      if (rawAmount !== "" &&
          (totalAmount === null ||
           !Number.isSafeInteger(totalAmount) ||
           totalAmount < 0)) {
        throw new Error("利用総額は0以上の整数で入力してください。");
      }

      appData = saveCashflowCardTotal(
        totalForm.dataset.cardId,
        totalForm.dataset.periodKey,
        totalAmount,
        memoInput ? memoInput.value : ""
      );
      showMessage("カード利用総額を保存しました。");
      cashflowUiRenderCurrent();
    } catch (error) {
      cashflowUiShowFormError(
        totalForm.querySelector(".error"),
        error
      );
    }
  }
}

app.addEventListener("click",event => {
  const button = event.target.closest(
    "button[data-action^='cashflow-card-']"
  );
  if (button) cashflowCardUiHandleClick(button);
});

app.addEventListener("change",event => {
  const selector = event.target.closest(
    'select[name="cashflowCardSelectedId"]'
  );
  if (!selector) return;
  cashflowCardSelectedId = selector.value;
  cashflowCardSelectedPeriodKey = null;
  cashflowUiRenderCurrent();
});

app.addEventListener("submit",cashflowCardUiHandleSubmit);
