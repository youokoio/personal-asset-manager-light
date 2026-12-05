"use strict";

/* ---------- 月次収支画面 ---------- */

let cashflowSelectedMonth = localDateString().slice(0,7);
let cashflowSelectedTab = "monthly";
let cashflowFormState = null;
let cashflowSelectedSummaryMode = "monthly";
let cashflowSelectedYear = Number(cashflowSelectedMonth.slice(0,4));

function cashflowUiSafeData(data) {
  return {
    ...data,
    cashflowRules:Array.isArray(data && data.cashflowRules)
      ? data.cashflowRules
      : [],
    cashflowRecords:Array.isArray(data && data.cashflowRecords)
      ? data.cashflowRecords
      : [],
    cashflowCards:Array.isArray(data && data.cashflowCards)
      ? data.cashflowCards
      : [],
    cashflowCardTotals:Array.isArray(data && data.cashflowCardTotals)
      ? data.cashflowCardTotals
      : []
  };
}

function cashflowUiShiftMonth(month,offset) {
  if (!isValidCashflowMonth(month)) return month;
  const parts = month.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(parts[0],parts[1] - 1 + offset,1);
  return String(date.getUTCFullYear()).padStart(4,"0") + "-" +
    String(date.getUTCMonth() + 1).padStart(2,"0");
}

function cashflowUiAppendMetric(container,label,value) {
  const row = el("div","cashflow-metric-row");
  row.appendChild(el("span","",label));
  row.appendChild(el("strong","",value));
  container.appendChild(row);
}

function cashflowUiMonthControls(container,month) {
  const controls = el("div","cashflow-month-controls");
  controls.appendChild(makeButton("前月","cashflow-month-prev","secondary small"));
  const field = makeField("対象月","cashflow-month",month,{type:"month",required:true});
  const input = field.querySelector("input");
  input.dataset.cashflowMonth = "true";
  controls.appendChild(field);
  controls.appendChild(makeButton("翌月","cashflow-month-next","secondary small"));
  container.appendChild(controls);
}

function cashflowUiSummaryModeToggle(container) {
  const tabs = el("div","cashflow-tabs");
  const items = [
    {value:"monthly",label:"月次"},
    {value:"annual",label:"年次"}
  ];

  for (const item of items) {
    const button = makeButton(
      item.label,
      "cashflow-summary-mode",
      item.value === cashflowSelectedSummaryMode ? "primary" : "secondary"
    );
    button.dataset.mode = item.value;
    button.setAttribute(
      "aria-pressed",
      String(item.value === cashflowSelectedSummaryMode)
    );
    tabs.appendChild(button);
  }

  container.appendChild(tabs);
}

function cashflowUiYearControls(container,year) {
  const controls = el("div","cashflow-month-controls");
  controls.appendChild(makeButton("前年","cashflow-year-prev","secondary small"));
  controls.appendChild(el("strong","","" + year + "年"));
  controls.appendChild(makeButton("翌年","cashflow-year-next","secondary small"));
  container.appendChild(controls);
}

function cashflowUiRenderTabs(root,tab) {
  const tabs = el("div","cashflow-tabs");
  const items = [
    {value:"monthly",label:"月次"},
    {value:"list",label:"一覧"},
    {value:"rules",label:"定期"}
  ];

  for (const item of items) {
    const button = makeButton(
      item.label,
      "cashflow-tab",
      item.value === tab ? "primary" : "secondary"
    );
    button.dataset.tab = item.value;
    button.setAttribute("aria-pressed",String(item.value === tab));
    tabs.appendChild(button);
  }

  root.appendChild(tabs);
}

function cashflowUiRenderAnnual(data,year) {
  const safeData = cashflowUiSafeData(data);
  const section = el("section","card cashflow-monthly");
  section.appendChild(el("h3","","年次収支"));
  cashflowUiSummaryModeToggle(section);
  cashflowUiYearControls(section,year);

  const summary = calculateCashflowAnnualSummary(safeData,year);

  if (!summary.hasRecords) {
    section.appendChild(el("div","empty","記録なし"));
  } else {
    const metrics = el("div","cashflow-metrics");
    cashflowUiAppendMetric(metrics,"年間収入",formatYen(summary.incomeTotal));
    cashflowUiAppendMetric(metrics,"年間支出",formatYen(summary.expenseTotal));
    cashflowUiAppendMetric(metrics,"年間収支差額",formatSignedYen(summary.balance));
    section.appendChild(metrics);
  }

  const monthlyCard = el("section","cashflow-subsection");
  monthlyCard.appendChild(el("h4","","月別推移"));

  for (let index = 0; index < summary.months.length; index += 1) {
    const month = summary.months[index];
    const value = month.hasRecords
      ? "収入 " + formatYen(month.incomeTotal) +
        "／支出 " + formatYen(month.expenseTotal) +
        "／収支差額 " + formatSignedYen(month.balance)
      : "記録なし";
    cashflowUiAppendMetric(
      monthlyCard,
      String(index + 1) + "月",
      value
    );
  }

  section.appendChild(monthlyCard);

  const categoryCard = el("section","cashflow-subsection");
  categoryCard.appendChild(el("h4","","分類別の支出"));
  if (!summary.hasRecords || summary.categories.length === 0) {
    categoryCard.appendChild(el("div","empty","支出の記録はありません。"));
  } else {
    for (const item of summary.categories) {
      cashflowUiAppendMetric(
        categoryCard,
        item.category,
        formatYen(item.amount)
      );
    }
  }
  section.appendChild(categoryCard);

  const familyCard = el("section","cashflow-subsection");
  familyCard.appendChild(el("h4","","家族別の収支"));
  const familyRows = summary.familyTotals.filter(item =>
    item.incomeTotal > 0 || item.expenseTotal > 0
  );

  if (!summary.hasRecords || familyRows.length === 0) {
    familyCard.appendChild(el("div","empty","記録なし"));
  } else {
    for (const item of familyRows) {
      cashflowUiAppendMetric(
        familyCard,
        item.familyName,
        "収入 " + formatYen(item.incomeTotal) +
          "／支出 " + formatYen(item.expenseTotal)
      );
    }
  }
  section.appendChild(familyCard);

  const paymentCard = el("section","cashflow-subsection");
  paymentCard.appendChild(el("h4","","支払方法別の支出"));
  if (!summary.hasRecords || summary.paymentMethodTotals.length === 0) {
    paymentCard.appendChild(el("div","empty","記録なし"));
  } else {
    for (const item of summary.paymentMethodTotals) {
      cashflowUiAppendMetric(
        paymentCard,
        item.paymentMethod,
        formatYen(item.amount)
      );
    }
  }
  section.appendChild(paymentCard);

  return section;
}

function cashflowUiRenderMonthly(data,month) {
  const safeData = cashflowUiSafeData(data);

  if (cashflowSelectedSummaryMode === "annual") {
    return cashflowUiRenderAnnual(safeData,cashflowSelectedYear);
  }

  const section = el("section","card cashflow-monthly");
  section.appendChild(el("h3","","月次収支"));
  cashflowUiSummaryModeToggle(section);
  cashflowUiMonthControls(section,month);

  const summary = calculateCashflowMonthlySummary(safeData,month);
  if (!summary.hasRecords) {
    section.appendChild(el("div","empty","記録なし"));
  } else {
    const metrics = el("div","cashflow-metrics");
    cashflowUiAppendMetric(metrics,"収入合計",formatYen(summary.incomeTotal));
    cashflowUiAppendMetric(metrics,"支出合計",formatYen(summary.expenseTotal));
    cashflowUiAppendMetric(metrics,"収支差額",formatSignedYen(summary.balance));
    cashflowUiAppendMetric(metrics,"定期支出",formatYen(summary.recurringExpenseTotal));
    cashflowUiAppendMetric(metrics,"単発支出",formatYen(summary.oneOffExpenseTotal));
    cashflowUiAppendMetric(
      metrics,
      "定期の割合",
      summary.recurringExpenseRatio === null
        ? "—"
        : summary.recurringExpenseRatio.toFixed(2) + "%"
    );
    section.appendChild(metrics);

    const categoryCard = el("section","cashflow-subsection");
    categoryCard.appendChild(el("h4","","分類別の支出"));
    if (summary.categories.length === 0) {
      categoryCard.appendChild(el("div","empty","支出の記録はありません。"));
    } else {
      for (const item of summary.categories) {
        cashflowUiAppendMetric(
          categoryCard,
          item.category,
          formatYen(item.amount)
        );
      }
    }
    section.appendChild(categoryCard);
  }

  const cumulativeDetails = el("details","cashflow-cumulative");
  cumulativeDetails.appendChild(el("summary","","項目別累積"));
  const cumulative = calculateCashflowCumulative(safeData,month);

  for (const kind of ["支出","収入"]) {
    const group = cumulative.filter(item => item.kind === kind)
      .sort((a,b) => b.totalAmount - a.totalAmount ||
        a.itemName.localeCompare(b.itemName,"ja"));
    const groupSection = el("div","cashflow-cumulative-group");
    groupSection.appendChild(el("h4","",kind));

    if (group.length === 0) {
      groupSection.appendChild(el("div","empty","記録なし"));
    } else {
      for (const item of group) {
        const row = el("div","cashflow-cumulative-row");
        row.appendChild(el("strong","",item.itemName));
        const hasSelectedMonthRecord = safeData.cashflowRecords.some(record =>
          record && !record.cancelled &&
          record.kind === item.kind &&
          typeof record.itemName === "string" &&
          record.itemName.trim() === item.itemName &&
          record.date.slice(0,7) === month
        );
        row.appendChild(el(
          "div",
          "cashflow-cumulative-values",
          "選択月 " + (hasSelectedMonthRecord
            ? formatYen(item.monthAmount)
            : "記録なし") +
            "／累積 " + formatYen(item.totalAmount) +
            "／" + item.count + "件"
        ));
        groupSection.appendChild(row);
      }
    }
    cumulativeDetails.appendChild(groupSection);
  }

  section.appendChild(cumulativeDetails);
  return section;
}

function cashflowUiRenderList(data,month) {
  const safeData = cashflowUiSafeData(data);
  const section = el("section","card cashflow-list");
  section.appendChild(el("h3","","収支一覧"));
  cashflowUiMonthControls(section,month);
  section.appendChild(makeButton(
    "単発の収支を追加",
    "cashflow-record-new",
    "primary"
  ));

  const records = safeData.cashflowRecords
    .filter(record => record &&
      typeof record.date === "string" &&
      record.date.slice(0,7) === month)
    .slice()
    .sort((a,b) =>
      b.date.localeCompare(a.date) ||
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );

  if (records.length === 0) {
    section.appendChild(el("div","empty","記録なし"));
    return section;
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
      cashflowUiFamilyName(safeData,record.familyId) + "／" +
        record.kind + "／" +
        cashflowUiCategoryName(safeData,record.categoryId,record.category) + "／" +
        formatYen(record.amount) + "／" + record.type +
        (record.cancelled ? "／取消" : "")
    ));
    content.appendChild(el(
      "div",
      "cashflow-record-detail",
      "支払方法：" + cashflowUiPaymentMethodLabel(safeData,record)
    ));
    if (record.memo) {
      content.appendChild(el("div","cashflow-record-memo",record.memo));
    }
    row.appendChild(content);

    const actions = el("div","cashflow-record-actions");
    if (record.cancelled) {
      const restore = makeButton(
        "復元",
        "cashflow-record-restore",
        "secondary small"
      );
      restore.dataset.id = record.id;
      actions.appendChild(restore);
    } else {
      const edit = makeButton(
        "訂正",
        "cashflow-record-edit",
        "secondary small"
      );
      edit.dataset.id = record.id;
      actions.appendChild(edit);
      const remove = makeButton(
        record.type === "定期" ? "取消" : "削除",
        "cashflow-record-delete",
        "secondary small"
      );
      remove.dataset.id = record.id;
      actions.appendChild(remove);
    }
    row.appendChild(actions);
    section.appendChild(row);
  }

  return section;
}

function cashflowUiLatestRule(rules) {
  return rules.slice().sort((a,b) =>
    b.effectiveFrom.localeCompare(a.effectiveFrom) ||
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  )[0] || null;
}

function cashflowUiRenderRules(data) {
  const safeData = cashflowUiSafeData(data);
  const section = el("section","card cashflow-rules");
  section.appendChild(el("h3","","定期登録"));
  section.appendChild(makeButton(
    "定期登録を追加",
    "cashflow-rule-new",
    "primary"
  ));

  const grouped = new Map();
  for (const rule of safeData.cashflowRules) {
    if (!rule || typeof rule.seriesId !== "string") continue;
    if (!grouped.has(rule.seriesId)) grouped.set(rule.seriesId,[]);
    grouped.get(rule.seriesId).push(rule);
  }

  const series = Array.from(grouped.entries()).map(([seriesId,rules]) => ({
    seriesId,
    rules:rules.slice().sort((a,b) =>
      a.effectiveFrom.localeCompare(b.effectiveFrom)
    ),
    latest:cashflowUiLatestRule(rules)
  })).sort((a,b) =>
    a.latest.itemName.localeCompare(b.latest.itemName,"ja") ||
    a.seriesId.localeCompare(b.seriesId)
  );

  if (series.length === 0) {
    section.appendChild(el("div","empty","定期登録はありません。"));
    return section;
  }

  for (const item of series) {
    const card = el("section","cashflow-rule-card");
    const latest = item.latest;
    card.appendChild(el("h4","",latest.itemName));
    cashflowUiAppendMetric(
      card,
      "家族・区分・分類",
      cashflowUiFamilyName(safeData,latest.familyId) + "／" +
        latest.kind + "／" +
        cashflowUiCategoryName(safeData,latest.categoryId,latest.category)
    );
    cashflowUiAppendMetric(card,"金額",formatYen(latest.amount));
    cashflowUiAppendMetric(
      card,
      "支払方法",
      cashflowUiPaymentMethodLabel(safeData,latest)
    );
    cashflowUiAppendMetric(card,"発生日",String(latest.day) + "日（その月の末日を超える場合は月末）");
    cashflowUiAppendMetric(card,"適用開始月",latest.effectiveFrom);
    cashflowUiAppendMetric(card,"状態",latest.status);

    const actions = el("div","form-actions");
    const change = makeButton(
      "内容を変更",
      "cashflow-rule-change",
      "secondary small"
    );
    change.dataset.id = item.seriesId;
    actions.appendChild(change);

    const statusAction = makeButton(
      latest.status === "有効" ? "停止" : "再開",
      latest.status === "有効" ? "cashflow-rule-stop" : "cashflow-rule-resume",
      "secondary small"
    );
    statusAction.dataset.id = item.seriesId;
    actions.appendChild(statusAction);
    card.appendChild(actions);

    const history = el("details","cashflow-rule-history");
    history.appendChild(el("summary","","過去の変更履歴"));
    for (const rule of item.rules.slice().reverse()) {
      const row = el("div","cashflow-rule-history-row");
      row.appendChild(el(
        "strong",
        "",
        rule.effectiveFrom + "　" + rule.status
      ));
      row.appendChild(el(
        "div",
        "cashflow-record-detail",
        cashflowUiFamilyName(safeData,rule.familyId) + "／" +
          rule.kind + "／" +
          cashflowUiCategoryName(safeData,rule.categoryId,rule.category) + "／" +
          formatYen(rule.amount) + "／" + rule.day + "日" +
          "／支払方法：" + cashflowUiPaymentMethodLabel(safeData,rule)
      ));
      if (rule.memo) row.appendChild(el("div","cashflow-record-memo",rule.memo));
      history.appendChild(row);
    }
    card.appendChild(history);
    section.appendChild(card);
  }

  return section;
}

function renderCashflowScreen(
  data,
  tab = cashflowSelectedTab,
  month = cashflowSelectedMonth,
  formState = cashflowFormState
) {
  const safeData = cashflowUiSafeData(data);
  const root = el("section","cashflow-screen");
  root.appendChild(heading("収支"));
  cashflowUiRenderTabs(root,tab);

  if (formState && formState.type === "record") {
    const record = formState.recordId
      ? safeData.cashflowRecords.find(item => item.id === formState.recordId)
      : null;
    root.appendChild(cashflowUiRenderRecordForm(safeData,record || null));
  } else if (formState && formState.type === "rule") {
    root.appendChild(cashflowUiRenderRuleForm(safeData,formState));
  } else if (tab === "monthly") {
    root.appendChild(cashflowUiRenderMonthly(safeData,month));
  } else if (tab === "list") {
    root.appendChild(cashflowUiRenderList(safeData,month));
  } else {
    root.appendChild(cashflowUiRenderRules(safeData));
  }

  return root;
}

function cashflowUiRenderCurrent() {
  render();
}

function cashflowUiSaveRecordCancellation(recordId,cancelled) {
  const now = new Date().toISOString();
  const saved = saveCashflowData(data => {
    const record = data.cashflowRecords.find(item => item.id === recordId);
    if (!record) throw new Error("対象の収支記録が見つかりません。");
    if (record.type !== "定期") {
      throw new Error("単発の収支は取消ではなく削除してください。");
    }
    record.cancelled = cancelled;
    record.updatedAt = now;
  });
  appData = saved;
}

function cashflowUiDeleteRecord(recordId) {
  const record = appData.cashflowRecords.find(item => item.id === recordId);
  if (!record) throw new Error("削除する収支記録が見つかりません。");
  const description = record.date + "／" + record.itemName + "／" + formatYen(record.amount);
  if (record.type === "定期") {
    if (!window.confirm(description + " を取消にします。記録は残り、自動再作成されません。よろしいですか？")) return false;
    cashflowUiSaveRecordCancellation(recordId,true);
  } else {
    if (!window.confirm(description + " を削除します。よろしいですか？")) return false;
    const saved = saveCashflowData(data => {
      data.cashflowRecords = data.cashflowRecords.filter(item => item.id !== recordId);
    });
    appData = saved;
  }
  return true;
}

function cashflowUiHandleAction(button) {
  const action = button.dataset.action;
  const id = button.dataset.id;

  if (action === "cashflow-tab") {
    cashflowSelectedTab = button.dataset.tab;
    cashflowFormState = null;
    showMessage("");
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-summary-mode") {
    const nextMode = button.dataset.mode;
    if (nextMode === "annual" &&
        cashflowSelectedSummaryMode !== "annual") {
      cashflowSelectedYear = Number(cashflowSelectedMonth.slice(0,4));
    }
    cashflowSelectedSummaryMode = nextMode;
    showMessage("");
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-year-prev" ||
             action === "cashflow-year-next") {
    const offset = action === "cashflow-year-prev" ? -1 : 1;
    const nextYear = cashflowSelectedYear + offset;
    if (nextYear >= 1 && nextYear <= 9999) {
      cashflowSelectedYear = nextYear;
    }
    showMessage("");
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-month-prev" || action === "cashflow-month-next") {
    cashflowSelectedMonth = cashflowUiShiftMonth(
      cashflowSelectedMonth,
      action === "cashflow-month-prev" ? -1 : 1
    );
    cashflowSelectedYear = Number(cashflowSelectedMonth.slice(0,4));
    showMessage("");
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-record-new") {
    cashflowFormState = {type:"record",recordId:null};
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-record-edit") {
    cashflowFormState = {type:"record",recordId:id};
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-record-delete") {
    try {
      const changed = cashflowUiDeleteRecord(id);
      if (changed) showMessage("収支一覧を更新しました。");
    } catch (error) {
      showMessage(error.message || "収支を削除できませんでした。",true);
    }
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-record-restore") {
    try {
      cashflowUiSaveRecordCancellation(id,false);
      showMessage("取消した定期収支を復元しました。");
    } catch (error) {
      showMessage(error.message || "収支を復元できませんでした。",true);
    }
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-rule-new") {
    cashflowFormState = {type:"rule",seriesId:null,status:"有効"};
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-rule-change" ||
             action === "cashflow-rule-stop" ||
             action === "cashflow-rule-resume") {
    const rules = appData.cashflowRules.filter(rule => rule.seriesId === id);
    const latest = cashflowUiLatestRule(rules);
    if (!latest) return;
    const status = action === "cashflow-rule-stop"
      ? "停止"
      : action === "cashflow-rule-resume"
        ? "有効"
        : latest.status;
    cashflowFormState = {type:"rule",seriesId:id,status};
    cashflowUiRenderCurrent();
  } else if (action === "cashflow-form-cancel") {
    cashflowFormState = null;
    showMessage("");
    cashflowUiRenderCurrent();
  }
}

app.addEventListener("click",event => {
  const button = event.target.closest("button[data-action^='cashflow-']");
  if (!button) return;
  cashflowUiHandleAction(button);
});

app.addEventListener("change",event => {
  const input = event.target.closest("input[data-cashflow-month]");
  if (!input) return;
  if (!isValidCashflowMonth(input.value)) return;
  cashflowSelectedMonth = input.value;
  cashflowSelectedYear = Number(input.value.slice(0,4));
  showMessage("");
  cashflowUiRenderCurrent();
});
