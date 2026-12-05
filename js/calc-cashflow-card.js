"use strict";

/* ---------- カード期間の計算（純粋関数） ---------- */

function cashflowCardShiftMonth(periodKey,offset) {
  if (!isValidCashflowMonth(periodKey) || !Number.isInteger(offset)) {
    return null;
  }

  const parts = periodKey.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0,0,0,0);
  date.setUTCFullYear(parts[0],parts[1] - 1 + offset,1);

  return date.getUTCFullYear() + "-" +
    String(date.getUTCMonth() + 1).padStart(2,"0");
}

function cashflowCardLastDay(periodKey) {
  if (!isValidCashflowMonth(periodKey)) return null;

  const parts = periodKey.split("-").map(Number);
  const date = new Date(0);
  date.setUTCHours(0,0,0,0);
  date.setUTCFullYear(parts[0],parts[1],0);
  return date.getUTCDate();
}

function cashflowCardDateForDay(periodKey,day) {
  const lastDay = cashflowCardLastDay(periodKey);
  if (lastDay === null || !Number.isInteger(day) || day < 0 || day > 31) {
    return null;
  }

  const actualDay = day === 0 || day > lastDay ? lastDay : day;
  return periodKey + "-" + String(actualDay).padStart(2,"0");
}

function cashflowCardConfigAt(cards,cardId,periodKey) {
  if (!Array.isArray(cards) ||
      typeof cardId !== "string" ||
      !cardId ||
      !isValidCashflowMonth(periodKey)) {
    return null;
  }

  let latest = null;
  for (const card of cards) {
    if (!card || card.cardId !== cardId ||
        !isValidCashflowMonth(card.effectiveFrom) ||
        card.effectiveFrom > periodKey) {
      continue;
    }

    if (!latest || card.effectiveFrom > latest.effectiveFrom) {
      latest = card;
    }
  }

  return latest;
}

function cashflowCardPeriodEnd(periodKey,cards,cardId) {
  const config = cashflowCardConfigAt(cards,cardId,periodKey);
  if (!config) return null;

  return cashflowCardDateForDay(periodKey,config.closeDay);
}

function cashflowCardGetPeriod(cards,cardId,periodKey) {
  if (!isValidCashflowMonth(periodKey)) return null;

  const config = cashflowCardConfigAt(cards,cardId,periodKey);
  if (!config || config.status !== "有効") return null;

  const endDate = cashflowCardDateForDay(periodKey,config.closeDay);
  if (!endDate) return null;

  const previousKey = cashflowCardShiftMonth(periodKey,-1);
  const previousConfig = previousKey
    ? cashflowCardConfigAt(cards,cardId,previousKey)
    : null;
  let startDate = periodKey + "-01";

  if (previousConfig && previousConfig.status === "有効") {
    const previousEnd = cashflowCardDateForDay(
      previousKey,
      previousConfig.closeDay
    );
    if (!previousEnd) return null;

    const nextDate = new Date(previousEnd + "T00:00:00Z");
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    startDate = nextDate.getUTCFullYear() + "-" +
      String(nextDate.getUTCMonth() + 1).padStart(2,"0") + "-" +
      String(nextDate.getUTCDate()).padStart(2,"0");
  }

  if (startDate > endDate) return null;

  const paymentMonth = cashflowCardShiftMonth(
    periodKey,
    config.payOffsetMonths
  );
  const paymentDate = paymentMonth
    ? cashflowCardDateForDay(paymentMonth,config.payDay)
    : null;

  return {
    cardId,
    periodKey,
    startDate,
    endDate,
    paymentDate,
    config
  };
}

function cashflowCardPeriodKeyForDate(cards,cardId,dateValue) {
  if (!isValidCashflowDate(dateValue)) return null;

  const dateMonth = dateValue.slice(0,7);
  const config = cashflowCardConfigAt(cards,cardId,dateMonth);
  if (!config) return null;

  const endDate = cashflowCardDateForDay(dateMonth,config.closeDay);
  if (!endDate) return null;

  const periodKey = dateValue <= endDate
    ? dateMonth
    : cashflowCardShiftMonth(dateMonth,1);
  if (!periodKey) return null;

  const period = cashflowCardGetPeriod(cards,cardId,periodKey);
  if (!period ||
      dateValue < period.startDate ||
      dateValue > period.endDate) {
    return null;
  }

  return periodKey;
}

function cashflowCardCalculatePeriod(data,cardId,periodKey) {
  if (!data ||
      !Array.isArray(data.cashflowCards) ||
      !Array.isArray(data.cashflowCardTotals) ||
      !Array.isArray(data.cashflowRecords)) {
    throw new Error("カード集計に必要なデータがありません。");
  }

  const period = cashflowCardGetPeriod(
    data.cashflowCards,
    cardId,
    periodKey
  );
  if (!period) return null;

  const records = data.cashflowRecords.filter(record =>
    record &&
    record.kind === "支出" &&
    record.paymentMethod === "カード" &&
    record.cardId === cardId &&
    record.cancelled !== true &&
    cashflowCardPeriodKeyForDate(
      data.cashflowCards,
      cardId,
      record.date
    ) === periodKey
  );

  const individualTotal = records.reduce((sum,record) => {
    const next = sum + record.amount;
    if (!Number.isSafeInteger(next)) {
      throw new Error("カード個別支出の合計が安全な整数の範囲を超えています。");
    }
    return next;
  },0);

  const total = data.cashflowCardTotals.find(item =>
    item && item.cardId === cardId && item.periodKey === periodKey
  );
  const totalAmount = total ? total.totalAmount : null;
  const overAmount = totalAmount === null
    ? 0
    : Math.max(0,individualTotal - totalAmount);
  const otherAmount = totalAmount === null
    ? null
    : Math.max(0,totalAmount - individualTotal);

  return {
    ...period,
    totalAmount,
    individualTotal,
    individualCount:records.length,
    otherAmount,
    overAmount,
    status:totalAmount === null
      ? "総額未入力"
      : overAmount > 0
        ? "超過"
        : "正常",
    otherRecord:{
      familyId:CASHFLOW_COMMON_FAMILY_ID,
      categoryId:(data.cashflowCategories || []).find(category =>
        category.kind === "支出" && category.isOther
      )?.id || null,
      paymentMethod:"カード",
      cardId,
      date:period.endDate,
      amount:otherAmount
    }
  };
}

/* ---------- カード設定変更の影響検査 ---------- */

function cashflowCardPeriodSignature(cards,cardId,periodKey) {
  const period = cashflowCardGetPeriod(cards,cardId,periodKey);
  return period
    ? JSON.stringify([
        period.periodKey,
        period.startDate,
        period.endDate
      ])
    : null;
}

function validateCashflowCardSettingChange(data,nextCard) {
  if (!data ||
      !Array.isArray(data.cashflowCards) ||
      !Array.isArray(data.cashflowCardTotals) ||
      !Array.isArray(data.cashflowRecords) ||
      !nextCard ||
      typeof nextCard.cardId !== "string" ||
      !nextCard.cardId) {
    throw new Error("カード設定変更の検査に必要なデータがありません。");
  }

  const beforeCards = data.cashflowCards;
  const afterCards = beforeCards.concat([nextCard]);
  const changes = [];

  for (const total of data.cashflowCardTotals) {
    if (!total || total.cardId !== nextCard.cardId) continue;

    const before = cashflowCardPeriodSignature(
      beforeCards,
      total.cardId,
      total.periodKey
    );
    const after = cashflowCardPeriodSignature(
      afterCards,
      total.cardId,
      total.periodKey
    );

    if (before !== after) {
      changes.push({
        type:"総額",
        id:total.id,
        periodKey:total.periodKey,
        before,
        after
      });
    }
  }

  for (const record of data.cashflowRecords) {
    if (!record ||
        record.kind !== "支出" ||
        record.paymentMethod !== "カード" ||
        record.cardId !== nextCard.cardId) {
      continue;
    }

    const beforeKey = cashflowCardPeriodKeyForDate(
      beforeCards,
      record.cardId,
      record.date
    );
    const afterKey = cashflowCardPeriodKeyForDate(
      afterCards,
      record.cardId,
      record.date
    );
    const before = beforeKey
      ? cashflowCardPeriodSignature(beforeCards,record.cardId,beforeKey)
      : null;
    const after = afterKey
      ? cashflowCardPeriodSignature(afterCards,record.cardId,afterKey)
      : null;

    if (beforeKey !== afterKey || before !== after) {
      changes.push({
        type:"個別支出",
        id:record.id,
        date:record.date,
        beforePeriodKey:beforeKey,
        afterPeriodKey:afterKey,
        before,
        after
      });
    }
  }

  return {
    valid:changes.length === 0,
    changedCount:changes.length,
    firstChange:changes.length ? changes[0] : null,
    changes
  };
}

/* ---------- 月次集計へのカード未登録分の反映 ---------- */

const cashflowCardBaseMonthlySummary = calculateCashflowMonthlySummary;

function calculateCashflowMonthlySummaryWithCards(data,month) {
  if (!data ||
      !Array.isArray(data.cashflowRecords) ||
      !Array.isArray(data.cashflowCards) ||
      !Array.isArray(data.cashflowCardTotals) ||
      !isValidCashflowMonth(month)) {
    throw new Error("カードを含む月次集計の指定が正しくありません。");
  }

  const categoryById = new Map(
    (data.cashflowCategories || []).map(category => [
      category.id,
      category
    ])
  );

  const monthlyRecords = data.cashflowRecords
    .filter(record =>
      record &&
      typeof record.date === "string" &&
      record.date.slice(0,7) === month &&
      record.cancelled !== true
    )
    .map(record => {
      const category = categoryById.get(record.categoryId);
      return {
        ...record,
        category:category ? category.name : record.category
      };
    });

  const otherRecords = [];

  for (const total of data.cashflowCardTotals) {
    if (!total || total.periodKey > month) continue;

    const period = cashflowCardCalculatePeriod(
      data,
      total.cardId,
      total.periodKey
    );

    if (!period ||
        period.endDate.slice(0,7) !== month ||
        period.otherAmount === null ||
        period.otherAmount <= 0) {
      continue;
    }

    const category = categoryById.get(period.otherRecord.categoryId);

    otherRecords.push({
      id:"cashflow-card-other-" + total.cardId + "-" + total.periodKey,
      kind:"支出",
      itemName:"カード未登録分",
      category:category ? category.name : "その他",
      categoryId:period.otherRecord.categoryId,
      familyId:period.otherRecord.familyId,
      paymentMethod:period.otherRecord.paymentMethod,
      cardId:period.otherRecord.cardId,
      amount:period.otherAmount,
      date:period.otherRecord.date,
      type:"カード未登録分",
      seriesId:null,
      month:null,
      cancelled:false
    });
  }

  const records = monthlyRecords.concat(otherRecords);
  const summary = cashflowCardBaseMonthlySummary({
    ...data,
    cashflowRecords:records
  },month);

  const familyMap = new Map(
    (data.cashflowFamilies || []).map(family => [
      family.id,
      {
        familyId:family.id,
        familyName:family.name,
        sortOrder:family.sortOrder,
        incomeTotal:0,
        expenseTotal:0
      }
    ])
  );

  for (const record of records) {
    const familyId = record.familyId || CASHFLOW_COMMON_FAMILY_ID;
    if (!familyMap.has(familyId)) {
      familyMap.set(familyId,{
        familyId,
        familyName:"家族不明",
        sortOrder:Number.MAX_SAFE_INTEGER,
        incomeTotal:0,
        expenseTotal:0
      });
    }

    const family = familyMap.get(familyId);
    if (record.kind === "収入") {
      family.incomeTotal += record.amount;
    } else if (record.kind === "支出") {
      family.expenseTotal += record.amount;
    }
  }

  const paymentMethodMap = new Map([
    ["カード",0],
    ["現金",0],
    ["口座引落",0],
    ["未設定",0]
  ]);

  for (const record of records) {
    if (record.kind !== "支出") continue;

    const method = paymentMethodMap.has(record.paymentMethod)
      ? record.paymentMethod
      : "未設定";
    paymentMethodMap.set(
      method,
      paymentMethodMap.get(method) + record.amount
    );
  }

  const familyTotals = Array.from(familyMap.values()).sort((a,b) =>
    a.sortOrder - b.sortOrder ||
    a.familyName.localeCompare(b.familyName,"ja")
  );

  const paymentMethodTotals = Array.from(
    paymentMethodMap,
    ([paymentMethod,amount]) => ({paymentMethod,amount})
  );

  const cardUnregisteredExpenseTotal = otherRecords.reduce(
    (sum,record) => sum + record.amount,
    0
  );

  return {
    ...summary,
    familyTotals,
    paymentMethodTotals,
    cardUnregisteredExpenseTotal
  };
}

calculateCashflowMonthlySummary =
  calculateCashflowMonthlySummaryWithCards;

function calculateCashflowAnnualSummary(data,year) {
  const yearNumber = Number(year);
  if (!Number.isInteger(yearNumber) ||
      yearNumber < 1 ||
      String(yearNumber) !== String(year)) {
    throw new Error("年次集計の指定が正しくありません。");
  }

  const months = [];
  let incomeTotal = 0;
  let expenseTotal = 0;
  const categoryMap = new Map();
  const familyMap = new Map();
  const paymentMethodMap = new Map();

  for (let monthNumber = 1; monthNumber <= 12; monthNumber += 1) {
    const month = String(yearNumber).padStart(4,"0") + "-" +
      String(monthNumber).padStart(2,"0");
    const summary = calculateCashflowMonthlySummary(data,month);
    months.push(summary);
    if (!summary.hasRecords) continue;

    incomeTotal += summary.incomeTotal;
    expenseTotal += summary.expenseTotal;

    for (const item of summary.categories) {
      categoryMap.set(
        item.category,
        (categoryMap.get(item.category) || 0) + item.amount
      );
    }

    for (const item of summary.familyTotals) {
      if (!familyMap.has(item.familyId)) {
        familyMap.set(item.familyId,{
          familyId:item.familyId,
          familyName:item.familyName,
          sortOrder:item.sortOrder,
          incomeTotal:0,
          expenseTotal:0
        });
      }
      const family = familyMap.get(item.familyId);
      family.incomeTotal += item.incomeTotal;
      family.expenseTotal += item.expenseTotal;
    }

    for (const item of summary.paymentMethodTotals) {
      paymentMethodMap.set(
        item.paymentMethod,
        (paymentMethodMap.get(item.paymentMethod) || 0) + item.amount
      );
    }
  }

  const categories = Array.from(
    categoryMap,
    ([category,amount]) => ({category,amount})
  ).sort((a,b) =>
    b.amount - a.amount ||
    a.category.localeCompare(b.category,"ja")
  );

  const familyTotals = Array.from(familyMap.values()).sort((a,b) =>
    a.sortOrder - b.sortOrder ||
    a.familyName.localeCompare(b.familyName,"ja")
  );

  const paymentMethodTotals = Array.from(
    paymentMethodMap,
    ([paymentMethod,amount]) => ({paymentMethod,amount})
  );

  return {
    year:yearNumber,
    hasRecords:months.some(item => item.hasRecords),
    incomeTotal,
    expenseTotal,
    balance:incomeTotal - expenseTotal,
    months,
    categories,
    familyTotals,
    paymentMethodTotals
  };
}
