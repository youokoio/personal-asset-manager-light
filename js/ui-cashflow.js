"use strict";

/* ---------- 月次収支画面 ---------- */

let cashflowSelectedMonth = localDateString().slice(0,7);
let cashflowSelectedTab = "monthly";
let cashflowFormState = null;

function cashflowUiSafeData(data) {
  return {
    ...data,
    cashflowRules:Array.isArray(data && data.cashflowRules)
      ? data.cashflowRules
      : [],
    cashflowRecords:Array.isArray(data && data.cashflowRecords)
      ? data.cashflowRecords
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

function cashflowUiRenderMonthly(data,month) {
  const safeData = cashflowUiSafeData(data);
  const section = el("section","card cashflow-monthly");
  section.appendChild(el("h3","","月次収支"));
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
      record.kind + "／" + record.category + "／" +
        formatYen(record.amount) + "／" + record.type +
        (record.cancelled ? "／取消" : "")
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
    cashflowUiAppendMetric(card,"区分・分類",latest.kind + "／" + latest.category);
    cashflowUiAppendMetric(card,"金額",formatYen(latest.amount));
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
        rule.kind + "／" + rule.category + "／" +
          formatYen(rule.amount) + "／" + rule.day + "日"
      ));
      if (rule.memo) row.appendChild(el("div","cashflow-record-memo",rule.memo));
      history.appendChild(row);
    }
    card.appendChild(history);
    section.appendChild(card);
  }

  return section;
}

function cashflowUiFormError(section) {
  const error = el("div","error hidden");
  section.appendChild(error);
  return error;
}

function cashflowUiShowFormError(box,error) {
  box.textContent = error && error.message
    ? error.message
    : "収支を保存できませんでした。";
  box.classList.remove("hidden");
}

function cashflowUiFormValue(form,name) {
  const input = form.querySelector('[name="' + name + '"]');
  return input ? input.value.trim() : "";
}

function cashflowUiFormAmount(form,name) {
  const value = cashflowUiFormValue(form,name);
  const amount = toNumberOrNull(value);
  if (amount === null || !Number.isSafeInteger(amount) || amount < 0) {
    throw new Error("金額は0以上の整数で入力してください。");
  }
  return amount;
}

function cashflowUiChoiceField(form,label,name,values,selected) {
  const wrapper = el("div","field");
  wrapper.appendChild(el("label","",label));
  const group = el("div","cashflow-choice-buttons");
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = selected || "";

  function updateActive() {
    group.querySelectorAll("button").forEach(button => {
      const active = button.dataset.value === input.value;
      button.className = active ? "primary small" : "secondary small";
      button.setAttribute("aria-pressed",String(active));
    });
  }

  function setOptions(nextValues,nextSelected) {
    group.replaceChildren();
    for (const value of nextValues) {
      const button = el("button", "secondary small", value);
      button.type = "button";
      button.dataset.value = value;
      button.setAttribute("aria-pressed","false");
      button.addEventListener("click",() => {
        input.value = value;
        updateActive();
        input.dispatchEvent(new Event("change",{bubbles:true}));
      });
      group.appendChild(button);
    }
    input.value = nextValues.includes(nextSelected) ? nextSelected : "";
    updateActive();
  }

  wrapper.append(group,input);
  form.appendChild(wrapper);
  setOptions(values,selected || "");
  return {input,setOptions,updateActive};
}

function cashflowUiCategoryField(form,kind,selected) {
  return cashflowUiChoiceField(
    form,
    "分類",
    "category",
    getCashflowCategories(kind),
    selected || ""
  );
}

function cashflowUiCandidatePicker(form,data,month,onSelected) {
  const details = el("details","cashflow-candidates");
  details.appendChild(el("summary","","過去の項目から選ぶ"));
  const candidates = getCashflowItemCandidates(
    cashflowUiSafeData(data),
    isValidCashflowMonth(month) ? month : localDateString().slice(0,7)
  );

  if (candidates.length === 0) {
    details.appendChild(el("div","empty","候補はありません。"));
  } else {
    const list = el("div","cashflow-candidate-list");
    for (const candidate of candidates) {
      const row = el("div","cashflow-candidate-row");
      const button = el(
        "button",
        "secondary small",
        candidate.kind + "／" + candidate.itemName + "／" + candidate.category
      );
      button.type = "button";
      button.addEventListener("click",() => onSelected(candidate,form,row));
      row.appendChild(button);
      row.appendChild(el(
        "div",
        "cashflow-candidate-meta",
        "種別候補：" + (candidate.type || "未設定")
      ));
      list.appendChild(row);
    }
    details.appendChild(list);
  }

  form.appendChild(details);
}

function cashflowUiApplyCandidate(form,kindField,categoryField,candidate,row) {
  const nameInput = form.querySelector('[name="itemName"]');
  kindField.input.value = candidate.kind;
  kindField.updateActive();
  kindField.input.dispatchEvent(new Event("change",{bubbles:true}));
  nameInput.value = candidate.itemName;
  categoryField.setOptions(
    getCashflowCategories(candidate.kind),
    candidate.category
  );

  const oldHint = row.querySelector(".cashflow-previous-value");
  if (oldHint) oldHint.remove();
  const previousAmount = candidate.previousAmount !== null
    ? candidate.previousAmount
    : candidate.ruleAmount;
  if (previousAmount === null || previousAmount === undefined) return;

  const hint = el("div","cashflow-previous-value");
  hint.appendChild(el(
    "span",
    "",
    "前回の金額：" + formatYen(previousAmount)
  ));
  const apply = makeButton("反映","cashflow-candidate-apply","secondary small");
  apply.addEventListener("click",() => {
    const amountInput = form.querySelector('[name="amount"]');
    if (amountInput) amountInput.value = String(previousAmount);
  });
  hint.appendChild(apply);
  row.appendChild(hint);
}

function cashflowUiRenderRecordForm(data,record) {
  const section = el("section","card cashflow-form-card");
  section.appendChild(el("h3","",record ? "収支の訂正" : "単発の収支を追加"));
  const errorBox = cashflowUiFormError(section);
  const form = el("form","cashflow-form");
  const kindField = cashflowUiChoiceField(
    form,
    "区分",
    "kind",
    CASHFLOW_KINDS,
    record ? record.kind : ""
  );
  const nameField = makeField("項目名","itemName",record ? record.itemName : "",{
    type:"text",
    required:true
  });
  form.appendChild(nameField);
  const categoryField = cashflowUiCategoryField(
    form,
    record ? record.kind : "",
    record ? record.category : ""
  );
  kindField.input.addEventListener("change",() => {
    categoryField.setOptions(getCashflowCategories(kindField.input.value),"");
  });
  form.appendChild(makeNumericField(
    "金額（円）",
    "amount",
    record ? record.amount : ""
  ));
  form.appendChild(makeField(
    "発生日",
    "date",
    record ? record.date : "",
    {type:"date",required:true}
  ));
  form.appendChild(makeField(
    "メモ",
    "memo",
    record ? record.memo : "",
    {type:"text"}
  ));
  form.appendChild(el(
    "div",
    "help",
    record
      ? "種別：" + record.type + (record.type === "定期" ? "（対象月は変更できません）" : "")
      : "種別：単発。定期の収支は「定期」タブから登録してください。"
  ));

  cashflowUiCandidatePicker(form,data,cashflowSelectedMonth,(candidate,sourceRow) => {
    cashflowUiApplyCandidate(form,kindField,categoryField,candidate,sourceRow);
  });

  const actions = el("div","form-actions");
  const save = makeButton(record ? "訂正を保存" : "追加する","cashflow-submit","primary");
  save.type = "submit";
  actions.appendChild(save);
  actions.appendChild(makeButton("キャンセル","cashflow-form-cancel","secondary"));
  form.appendChild(actions);

  form.addEventListener("submit",event => {
    event.preventDefault();
    errorBox.textContent = "";
    errorBox.classList.add("hidden");

    try {
      const kind = cashflowUiFormValue(form,"kind");
      const itemName = cashflowUiFormValue(form,"itemName");
      const category = cashflowUiFormValue(form,"category");
      const amount = cashflowUiFormAmount(form,"amount");
      const date = cashflowUiFormValue(form,"date");
      const memo = cashflowUiFormValue(form,"memo");

      if (!CASHFLOW_KINDS.includes(kind) || !itemName ||
          !isValidCashflowKindCategory(kind,category)) {
        throw new Error("区分・項目名・分類を正しく入力してください。");
      }
      if (!isValidCashflowDate(date)) {
        throw new Error("発生日を正しく入力してください。");
      }
      if (record && record.type === "定期" &&
          date.slice(0,7) !== record.month) {
        throw new Error("定期実績の日付は対象月の中で指定してください。");
      }

      const now = new Date().toISOString();
      const nextRecord = record
        ? {
            ...record,
            kind,
            itemName,
            category,
            amount,
            date,
            memo,
            updatedAt:now
          }
        : {
            id:createId(),
            kind,
            itemName,
            category,
            amount,
            date,
            type:"単発",
            seriesId:null,
            month:null,
            cancelled:false,
            memo,
            createdAt:now,
            updatedAt:now
          };

      const saved = saveCashflowData(nextData => {
        if (record) {
          const index = nextData.cashflowRecords.findIndex(item =>
            item.id === record.id
          );
          if (index < 0) throw new Error("訂正する収支記録が見つかりません。");
          nextData.cashflowRecords[index] = nextRecord;
        } else {
          nextData.cashflowRecords.push(nextRecord);
        }
      });

      appData = saved;
      cashflowFormState = null;
      cashflowSelectedMonth = date.slice(0,7);
      showMessage(record ? "収支を訂正しました。" : "収支を追加しました。");
      render();
    } catch (error) {
      cashflowUiShowFormError(errorBox,error);
    }
  });

  section.appendChild(form);
  return section;
}

function cashflowUiRenderRuleForm(data,formState) {
  const safeData = cashflowUiSafeData(data);
  const seriesRules = formState.seriesId
    ? safeData.cashflowRules.filter(rule => rule.seriesId === formState.seriesId)
    : [];
  const latest = cashflowUiLatestRule(seriesRules);
  const section = el("section","card cashflow-form-card");
  section.appendChild(el(
    "h3",
    "",
    latest ? "定期登録の変更" : "定期登録の追加"
  ));
  section.appendChild(el(
    "div",
    "help",
    "変更・停止・再開は、適用開始月を指定して新しい履歴として登録します。過去の登録内容は変更しません。"
  ));
  const errorBox = cashflowUiFormError(section);
  const form = el("form","cashflow-form");
  const kindField = cashflowUiChoiceField(
    form,
    "区分",
    "kind",
    CASHFLOW_KINDS,
    latest ? latest.kind : ""
  );
  form.appendChild(makeField(
    "項目名",
    "itemName",
    latest ? latest.itemName : "",
    {type:"text",required:true}
  ));
  const categoryField = cashflowUiCategoryField(
    form,
    latest ? latest.kind : "",
    latest ? latest.category : ""
  );
  kindField.input.addEventListener("change",() => {
    categoryField.setOptions(getCashflowCategories(kindField.input.value),"");
  });
  form.appendChild(makeNumericField(
    "金額（円）",
    "amount",
    latest ? latest.amount : ""
  ));
  form.appendChild(makeNumericField(
    "発生日（日）",
    "day",
    latest ? latest.day : ""
  ));
  form.appendChild(makeField(
    "適用開始月",
    "effectiveFrom",
    "",
    {type:"month",required:true}
  ));
  form.appendChild(makeField(
    "メモ",
    "memo",
    latest ? latest.memo : "",
    {type:"text"}
  ));
  form.appendChild(el(
    "div",
    "help",
    "登録状態：" + formState.status
  ));

  cashflowUiCandidatePicker(form,safeData,cashflowSelectedMonth,(candidate,sourceRow) => {
    cashflowUiApplyCandidate(form,kindField,categoryField,candidate,sourceRow);
  });

  const actions = el("div","form-actions");
  const save = makeButton("この内容で登録","cashflow-submit","primary");
  save.type = "submit";
  actions.appendChild(save);
  actions.appendChild(makeButton("キャンセル","cashflow-form-cancel","secondary"));
  form.appendChild(actions);

  form.addEventListener("submit",event => {
    event.preventDefault();
    errorBox.textContent = "";
    errorBox.classList.add("hidden");

    try {
      const kind = cashflowUiFormValue(form,"kind");
      const itemName = cashflowUiFormValue(form,"itemName");
      const category = cashflowUiFormValue(form,"category");
      const amount = cashflowUiFormAmount(form,"amount");
      const day = toNumberOrNull(cashflowUiFormValue(form,"day"));
      const effectiveFrom = cashflowUiFormValue(form,"effectiveFrom");
      const memo = cashflowUiFormValue(form,"memo");

      if (!CASHFLOW_KINDS.includes(kind) || !itemName ||
          !isValidCashflowKindCategory(kind,category)) {
        throw new Error("区分・項目名・分類を正しく入力してください。");
      }
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        throw new Error("発生日は1〜31の整数で入力してください。");
      }
      if (!isValidCashflowMonth(effectiveFrom)) {
        throw new Error("適用開始月を正しく入力してください。");
      }

      const seriesId = formState.seriesId || createId();
      if (safeData.cashflowRules.some(rule =>
        rule.seriesId === seriesId && rule.effectiveFrom === effectiveFrom
      )) {
        throw new Error("同じ適用開始月の登録があります。別の月を指定してください。");
      }

      const now = new Date().toISOString();
      const rule = {
        id:createId(),
        seriesId,
        effectiveFrom,
        status:formState.status,
        kind,
        itemName,
        category,
        amount,
        day,
        memo,
        createdAt:now,
        updatedAt:now
      };
      const today = localDateString();
      const preview = previewCashflowRule(rule,safeData,today);
      const generated = generateCashflowRecords(today,{
        ...safeData,
        cashflowRules:safeData.cashflowRules.concat([rule])
      });

      if (preview.count > 0) {
        const monthText = preview.months.join("、");
        const confirmed = window.confirm(
          "この登録により、未作成の過去・当月分を" + preview.count +
          "件補完します。\n対象月：" + monthText + "\n続けますか？"
        );
        if (!confirmed) return;
      }

      const saved = saveCashflowData(nextData => {
        nextData.cashflowRules.push(rule);
        nextData.cashflowRecords.push(...generated);
      });

      appData = saved;
      cashflowFormState = null;
      cashflowSelectedTab = "rules";
      showMessage(
        preview.count > 0
          ? "定期登録を保存し、" + preview.count + "件の実績を補完しました。"
          : "定期登録を保存しました。"
      );
      render();
    } catch (error) {
      cashflowUiShowFormError(errorBox,error);
    }
  });

  section.appendChild(form);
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
  } else if (action === "cashflow-month-prev" || action === "cashflow-month-next") {
    cashflowSelectedMonth = cashflowUiShiftMonth(
      cashflowSelectedMonth,
      action === "cashflow-month-prev" ? -1 : 1
    );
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
  showMessage("");
  cashflowUiRenderCurrent();
});
