"use strict";

/* ---------- 住宅ローン返済入力の予測 ---------- */

function calculateLoanEntryPrediction(
  previousSnapshot,
  targetDate,
  monthlyPayment
) {
  const unavailable = reason => ({
    available:false,
    reason
  });

  const isValidDate = value => {
    if (typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }
    const parts = value.split("-").map(Number);
    const date = new Date(Date.UTC(
      parts[0],parts[1] - 1,parts[2]
    ));
    return date.getUTCFullYear() === parts[0] &&
      date.getUTCMonth() === parts[1] - 1 &&
      date.getUTCDate() === parts[2];
  };

  if (!previousSnapshot) {
    return unavailable("前回の履歴がありません。手入力してください。");
  }

  if (!isValidDate(previousSnapshot.asOfDate) ||
      !isValidDate(targetDate)) {
    return unavailable("前回履歴または対象日の形式が正しくありません。手入力してください。");
  }

  const previousParts = previousSnapshot.asOfDate.split("-").map(Number);
  const targetParts = targetDate.split("-").map(Number);
  const previousMonth = previousParts[0] * 12 + previousParts[1] - 1;
  const targetMonth = targetParts[0] * 12 + targetParts[1] - 1;

  if (targetMonth !== previousMonth + 1) {
    return unavailable("対象月が前回履歴の翌月ではありません。手入力してください。");
  }

  if (monthlyPayment === null ||
      monthlyPayment === undefined ||
      monthlyPayment === "") {
    return unavailable("毎月の返済額が未登録です。ローン情報に登録してください。");
  }

  if (!Number.isSafeInteger(previousSnapshot.balance) ||
      previousSnapshot.balance < 0 ||
      typeof previousSnapshot.rate !== "number" ||
      !Number.isFinite(previousSnapshot.rate) ||
      previousSnapshot.rate < 0 ||
      !Number.isSafeInteger(monthlyPayment) ||
      monthlyPayment < 0) {
    return unavailable("前回残高・金利・毎月返済額が正しくありません。手入力してください。");
  }

  const interestAmount = Math.floor(
    previousSnapshot.balance * previousSnapshot.rate / 100 / 12
  );
  const principalPaid = monthlyPayment - interestAmount;

  if (monthlyPayment > previousSnapshot.balance + interestAmount) {
    return unavailable("最終回の返済額に該当するため予測できません。実績を手入力してください。");
  }

  if (principalPaid < 0) {
    return unavailable("返済額が利息額を下回るため、元本返済額を記録できません。実績を手入力してください。");
  }

  return {
    available:true,
    reason:null,
    balance:previousSnapshot.balance,
    rate:previousSnapshot.rate,
    paymentAmount:monthlyPayment,
    interestAmount,
    principalPaid,
    nextBalance:previousSnapshot.balance - principalPaid
  };
}
