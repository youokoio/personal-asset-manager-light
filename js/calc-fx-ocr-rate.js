"use strict";

/* ---------- FX OCRレート逆算（純粋関数） ---------- */

function isValidFxOcrRateDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parts = value.split("-").map(Number);
  const date = new Date(Date.UTC(parts[0],parts[1] - 1,parts[2]));
  return date.getUTCFullYear() === parts[0] &&
    date.getUTCMonth() === parts[1] - 1 &&
    date.getUTCDate() === parts[2];
}

function getFxOcrRateDatePart(value) {
  if (typeof value !== "string") return null;
  const datePart = value.slice(0,10);
  return isValidFxOcrRateDate(datePart) ? datePart : null;
}

function analyzeFxOcrRatePositions(
  positions,
  accountId,
  targetDate,
  pnl,
  ocrFields = null
) {
  const reasons = [];
  const addReason = (code,message) => {
    if (!reasons.some(item => item.code === code)) {
      reasons.push({code,message});
    }
  };

  if (!Array.isArray(positions)) {
    addReason("positions_invalid","建玉データを確認できません。");
  }
  if (typeof accountId !== "string" || !accountId) {
    addReason("account_invalid","口座を確認できません。");
  }
  if (!isValidFxOcrRateDate(targetDate)) {
    addReason("target_date_invalid","OCR対象日が正しくありません。");
  }

  const accountPositions = Array.isArray(positions)
    ? positions.filter(position => position && position.accountId === accountId)
    : [];

  if (isValidFxOcrRateDate(targetDate)) {
    for (const position of accountPositions) {
      const openDate = getFxOcrRateDatePart(position.openDate);
      if (!openDate) {
        addReason("open_date_invalid","建玉の新規日を確認できません。");
      } else if (openDate > targetDate) {
        addReason("position_opened_after_target_date","対象日より後に開設された建玉があります。");
      }

      if (position.status === "決済済") {
        if (!isValidFxOcrRateDate(position.closeDate)) {
          addReason("close_date_invalid","決済済み建玉の決済日を確認できません。");
        } else if (position.closeDate > targetDate) {
          addReason("position_closed_after_target_date","対象日より後に決済された建玉があります。");
        }
      } else if (position.status !== "保有中") {
        addReason("position_status_invalid","建玉の保有状態を確認できません。");
      }
    }
  }

  const targetPositions = isValidFxOcrRateDate(targetDate)
    ? accountPositions.filter(position =>
        position.status === "保有中" &&
        getFxOcrRateDatePart(position.openDate) !== null &&
        getFxOcrRateDatePart(position.openDate) <= targetDate
      )
    : [];

  if (!targetPositions.length) {
    addReason("no_positions","対象日の保有中建玉がありません。");
  }

  const pairs = [...new Set(targetPositions.map(position => position.pair))];
  if (pairs.length > 1) {
    addReason("multiple_pairs","対象建玉に複数の通貨ペアがあります。");
  }
  if (targetPositions.some(position =>
      typeof position.pair !== "string" || !/^[A-Z]{3}\/JPY$/.test(position.pair))) {
    addReason("pair_invalid","対象建玉の通貨ペアが正しくありません。");
  }

  const sides = [...new Set(targetPositions.map(position => position.side))];
  if (sides.length > 1) {
    addReason("mixed_sides","買いと売りの建玉が混在しています。");
  }
  if (targetPositions.some(position => !["買","売"].includes(position.side))) {
    addReason("side_invalid","対象建玉の売買方向が正しくありません。");
  }

  let quantity = 0;
  let weightedRateTotal = 0;
  for (const position of targetPositions) {
    if (!Number.isSafeInteger(position.quantity) || position.quantity < 0 ||
        !Number.isFinite(position.openRate) || position.openRate <= 0) {
      addReason("position_value_invalid","建玉の数量またはopenRateが正しくありません。");
      continue;
    }
    quantity += position.quantity;
    weightedRateTotal += position.quantity * position.openRate;
  }

  if (!Number.isSafeInteger(quantity)) {
    addReason("quantity_overflow","建玉の数量合計が安全に計算できる範囲を超えています。");
  } else if (quantity <= 0) {
    addReason("quantity_zero","対象建玉の総数量が0です。");
  }
  if (!Number.isFinite(weightedRateTotal)) {
    addReason("weighted_rate_overflow","平均openRateを計算できません。");
  }

  const averageOpenRate = Number.isSafeInteger(quantity) && quantity > 0 &&
    Number.isFinite(weightedRateTotal)
      ? weightedRateTotal / quantity
      : null;

  if (!Number.isFinite(pnl)) {
    addReason("pnl_missing","OCRの建玉評価損益が読み取れていません。");
  }

  let identityDifference = null;
  if (ocrFields && [
    ocrFields.value,
    ocrFields.effectivePrincipal,
    ocrFields.pnl,
    ocrFields.swapTotal
  ].every(Number.isFinite)) {
    identityDifference = ocrFields.value - ocrFields.effectivePrincipal -
      ocrFields.pnl - ocrFields.swapTotal;
    if (identityDifference !== 0) {
      addReason("ocr_identity_mismatch","OCRの恒等式に差額があります。4項目を確認してください。");
    }
  }

  return {
    canCalculate:reasons.length === 0,
    reasons,
    accountId,
    targetDate,
    pair:pairs.length === 1 ? pairs[0] : null,
    side:sides.length === 1 ? sides[0] : null,
    positionCount:targetPositions.length,
    quantity,
    averageOpenRate,
    targetPositions:targetPositions.map(position => ({...position})),
    identityDifference
  };
}

function calculateFxOcrRateFromPnl(analysis,pnl) {
  if (!analysis || analysis.canCalculate !== true ||
      !Number.isFinite(pnl) ||
      !Number.isFinite(analysis.averageOpenRate) ||
      !Number.isSafeInteger(analysis.quantity) ||
      analysis.quantity <= 0 ||
      !["買","売"].includes(analysis.side)) {
    return {
      canCalculate:false,
      rate:null,
      unroundedRate:null,
      reason:"逆算に必要な建玉情報またはpnlが不足しています。"
    };
  }

  const direction = analysis.side === "買" ? 1 : -1;
  const unroundedRate = analysis.averageOpenRate +
    direction * (pnl / analysis.quantity);
  if (!Number.isFinite(unroundedRate) || unroundedRate <= 0) {
    return {
      canCalculate:false,
      rate:null,
      unroundedRate,
      reason:"逆算レートが0以下、または数値範囲外です。"
    };
  }

  const rate = Math.round(unroundedRate * 10000) / 10000;
  if (!Number.isFinite(rate) || rate <= 0) {
    return {
      canCalculate:false,
      rate:null,
      unroundedRate,
      reason:"小数4桁に丸めたレートが0以下です。"
    };
  }

  return {canCalculate:true,rate,unroundedRate,reason:null};
}

function verifyFxOcrRatePnl(analysis,rate,pnl) {
  if (!analysis || !Array.isArray(analysis.targetPositions) ||
      !Number.isFinite(rate) || rate <= 0 || !Number.isFinite(pnl)) {
    return {
      canVerify:false,
      calculatedPnl:null,
      difference:null
    };
  }

  let calculatedPnl = 0;
  for (const position of analysis.targetPositions) {
    const exchangePnl = position.side === "買"
      ? (rate - position.openRate) * position.quantity
      : position.side === "売"
        ? (position.openRate - rate) * position.quantity
        : null;
    if (!Number.isFinite(exchangePnl)) {
      return {canVerify:false,calculatedPnl:null,difference:null};
    }
    calculatedPnl += exchangePnl;
  }

  if (!Number.isFinite(calculatedPnl)) {
    return {canVerify:false,calculatedPnl:null,difference:null};
  }

  return {
    canVerify:true,
    calculatedPnl,
    difference:calculatedPnl - pnl
  };
}

function evaluateFxOcrRateDeviation(rate,existingRateRecord) {
  if (!Number.isFinite(rate) || rate <= 0 || !existingRateRecord ||
      !Number.isFinite(existingRateRecord.rate) || existingRateRecord.rate <= 0) {
    return {hasComparison:false,warning:false,deviationRatio:null};
  }

  const deviationRatio = Math.abs(rate - existingRateRecord.rate) /
    existingRateRecord.rate;
  return {
    hasComparison:true,
    warning:deviationRatio > 0.1,
    deviationRatio,
    existingRate:existingRateRecord.rate,
    existingAsOfDate:existingRateRecord.asOfDate ?? null
  };
}

function canSaveFxOcrRate(fxRates,accountId,pair,targetDate) {
  if (!Array.isArray(fxRates) || typeof accountId !== "string" ||
      !accountId || typeof pair !== "string" ||
      !/^[A-Z]{3}\/JPY$/.test(pair) ||
      !isValidFxOcrRateDate(targetDate)) {
    return {canSave:false,reason:"保存対象を確認できません。",existingRate:null};
  }

  const existingRate = fxRates.find(item =>
    item && item.accountId === accountId && item.pair === pair
  ) || null;

  if (existingRate && typeof existingRate.asOfDate === "string" &&
      existingRate.asOfDate > targetDate) {
    return {
      canSave:false,
      reason:"既存の評価レートの対象日が新しいため、上書きできません。",
      existingRate
    };
  }

  if (existingRate && existingRate.asOfDate !== null &&
      !isValidFxOcrRateDate(existingRate.asOfDate)) {
    return {
      canSave:false,
      reason:"既存の評価レートの対象日を確認できません。",
      existingRate
    };
  }

  return {canSave:true,reason:null,existingRate};
}

function canSelectOtherFxOcrRate(rateRecord,targetAccountId,pair,targetDate) {
  if (!rateRecord) {
    return {canSelect:false,reason:"選択元の評価レートがありません。"};
  }
  if (rateRecord.accountId === targetAccountId) {
    return {canSelect:false,reason:"同じ口座のレートは選択できません。"};
  }
  if (rateRecord.pair !== pair) {
    return {canSelect:false,reason:"通貨ペアが異なるため選択できません。"};
  }
  if (rateRecord.asOfDate !== targetDate) {
    return {canSelect:false,reason:"対象日が異なるため選択できません。"};
  }
  if (!Number.isFinite(rateRecord.rate) || rateRecord.rate <= 0) {
    return {canSelect:false,reason:"選択元の評価レートが正しくありません。"};
  }
  return {canSelect:true,reason:null};
}
