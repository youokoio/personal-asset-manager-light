"use strict";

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
