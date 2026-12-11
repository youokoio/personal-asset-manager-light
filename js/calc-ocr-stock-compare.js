
"use strict";

/* ---------- S11b 株式OCRの比較 ---------- */

function stockOcrNormalizeCompareNameStock(value) {
  return stockOcrNormalizeCandidateNameStock(value);
}

function stockOcrNormalizeCandidateNameStock(value) {
  const source = typeof normalizeOcrWidth === "function"
    ? normalizeOcrWidth(String(value || ""))
    : String(value || "");

  return source
    .normalize("NFKC")
    .toLocaleLowerCase("ja")
    .replace(/[\s\u3000]/g,"")
    .replace(/[・･.,，．:：/／\\()（）［］\[\]{}「」『』【】_-]/g,"")
    .replace(/[＋+]/g,"")
    .trim();
}

function stockOcrGetImportKeyStock(
  accountId,name,wrapper,targetDate
) {
  return JSON.stringify([
    accountId,
    stockOcrNormalizeCompareNameStock(name),
    wrapper,
    targetDate
  ]);
}

function stockOcrGetPreviousHoldingStock(
  data,accountId,name,wrapper,targetDate
) {
  const normalizedName = stockOcrNormalizeCompareNameStock(name);
  return data.holdings
    .filter(item =>
      item.accountId === accountId &&
      stockOcrNormalizeCompareNameStock(item.name) === normalizedName &&
      item.wrapper === wrapper &&
      item.asOfDate < targetDate
    )
    .sort((a,b) =>
      b.asOfDate.localeCompare(a.asOfDate) ||
      String(b.recordedAt || "").localeCompare(String(a.recordedAt || ""))
    )[0] || null;
}

function stockOcrEditDistanceCompareStock(first,second) {
  const rows = first.length + 1;
  const columns = second.length + 1;
  const matrix = Array.from({length:rows},() => Array(columns).fill(0));

  for (let row = 0; row < rows; row += 1) matrix[row][0] = row;
  for (let column = 0; column < columns; column += 1) {
    matrix[0][column] = column;
  }

  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const cost = first[row - 1] === second[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + cost
      );
    }
  }

  return matrix[first.length][second.length];
}

function stockOcrGetCandidateDistanceLimitStock(length) {
  if (length < 6) return 1;
  if (length < 12) return 2;
  if (length < 24) return 3;
  return Math.min(4,Math.floor(length * 0.08));
}

function stockOcrFindSimilarNamesCompareStock(
  data,accountId,name,wrapper,targetDate
) {
  const normalizedName = stockOcrNormalizeCandidateNameStock(name);
  const priorDate = data.holdings
    .filter(item =>
      item.accountId === accountId && item.asOfDate < targetDate
    )
    .reduce((latest,item) =>
      !latest || item.asOfDate > latest ? item.asOfDate : latest,
      null
    );

  if (!priorDate || normalizedName.length < 4) return [];

  const candidates = data.holdings.filter(item =>
    item.accountId === accountId &&
    item.asOfDate === priorDate &&
    item.wrapper === wrapper &&
    stockOcrNormalizeCandidateNameStock(item.name) !== normalizedName
  );
  const found = new Map();

  for (const item of candidates) {
    const candidateName = stockOcrNormalizeCandidateNameStock(item.name);
    if (candidateName.length < 4) continue;

    const distance = stockOcrEditDistanceCompareStock(
      normalizedName,candidateName
    );
    const limit = stockOcrGetCandidateDistanceLimitStock(
      Math.min(normalizedName.length,candidateName.length)
    );

    const differentTrailingAlphaNumeric =
      normalizedName.length === candidateName.length &&
      normalizedName.slice(0,-1) === candidateName.slice(0,-1) &&
      /[a-z0-9]$/.test(normalizedName) &&
      /[a-z0-9]$/.test(candidateName) &&
      normalizedName[normalizedName.length - 1] !==
        candidateName[candidateName.length - 1];

    if (differentTrailingAlphaNumeric) continue;

    const lengthDifference = Math.abs(
      normalizedName.length - candidateName.length
    );
    const prefixOrSuffixExtension = lengthDifference <= 2 && (
      normalizedName.startsWith(candidateName) ||
      candidateName.startsWith(normalizedName) ||
      normalizedName.endsWith(candidateName) ||
      candidateName.endsWith(normalizedName)
    );

    if (prefixOrSuffixExtension || distance <= limit) {
      found.set(candidateName,item.name);
    }
  }

  return Array.from(found.values());
}

function stockOcrGetLatestPriorHoldingsCompareStock(
  data,accountId,targetDate
) {
  const prior = data.holdings.filter(item =>
    item.accountId === accountId && item.asOfDate < targetDate
  );
  if (prior.length === 0) return {asOfDate:null,holdings:[]};

  const asOfDate = prior.reduce((latest,item) =>
    !latest || item.asOfDate > latest ? item.asOfDate : latest,
    null
  );

  return {
    asOfDate,
    holdings:prior.filter(item => item.asOfDate === asOfDate)
  };
}

function stockOcrCalculateHoldingsTotalComparisonStock(
  data,accountId,cards,targetDate
) {
  if (!data || !Array.isArray(data.holdings) ||
      !Array.isArray(cards)) {
    throw new Error("株式OCRの合計比較データが正しくありません。");
  }

  const prior = stockOcrGetLatestPriorHoldingsCompareStock(
    data,accountId,targetDate
  );
  const previousValuesKnown = prior.holdings.length > 0 &&
    prior.holdings.every(item =>
      typeof item.value === "number" && Number.isFinite(item.value)
    );
  const previousTotal = previousValuesKnown
    ? prior.holdings.reduce((total,item) => total + item.value,0)
    : null;

  const confirmationPending = cards.some(card =>
    !card ||
    card.status !== "recognized" ||
    typeof card.value !== "number" ||
    !Number.isFinite(card.value)
  );
  const currentTotal = confirmationPending
    ? null
    : cards.reduce((total,card) => total + card.value,0);

  let status = "calculated";
  if (confirmationPending) {
    status = "pending";
  } else if (prior.holdings.length === 0) {
    status = "no-previous";
  }

  const change = status === "calculated" && previousTotal !== null
    ? currentTotal - previousTotal
    : null;

  return {
    status,
    previousDate:prior.asOfDate,
    previousTotal,
    currentTotal,
    change
  };
}

function stockOcrCompareCardsStock(
  data,accountId,cards,targetDate
) {
  if (!data || !Array.isArray(data.holdings) ||
      !Array.isArray(cards)) {
    throw new Error("株式OCRの比較データが正しくありません。");
  }

  const account = data.accounts.find(item =>
    item.id === accountId && item.category === "stock"
  );
  if (!account) throw new Error("比較対象の株式口座がありません。");

  const comparedCards = cards.map(card => {
    const previous = card.name && card.wrapper
      ? stockOcrGetPreviousHoldingStock(
          data,accountId,card.name,card.wrapper,targetDate
        )
      : null;
    const similarNames = !previous && card.name && card.wrapper
      ? stockOcrFindSimilarNamesCompareStock(
          data,accountId,card.name,card.wrapper,targetDate
        )
      : [];
    const selectedNameCandidate = card.candidateSelections &&
      card.candidateSelections.name &&
      card.candidateSelections.name.value === card.name;
    const nameCandidates = selectedNameCandidate &&
      Array.isArray(card.nameCandidates)
        ? card.nameCandidates
        : similarNames;

    let comparison = "new";
    let costDifference = null;
    let quantityDifference = null;
    let wrapperWarning = false;

    if (previous) {
      if (card.costBasis === null || card.costBasis === undefined ||
          previous.costBasis === null || previous.costBasis === undefined ||
          card.value === null || card.value === undefined ||
          previous.value === null || previous.value === undefined) {
        comparison = "unavailable";
      } else {
        costDifference = card.costBasis - previous.costBasis;

        if (costDifference > 0) {
          comparison = "cost-increase";
        } else if (costDifference < 0) {
          comparison = "cost-decrease";
        } else if (card.value !== previous.value) {
          comparison = "value-change";
        } else {
          comparison = "unchanged";
        }

        if (typeof previous.costBasis === "number" &&
            previous.costBasis !== 0) {
          wrapperWarning =
            Math.abs(costDifference / previous.costBasis) > 0.5;
        }
      }

      if (typeof card.quantity === "number" &&
          typeof previous.quantity === "number") {
        quantityDifference = card.quantity - previous.quantity;
      }
    }

    const duplicateKey = stockOcrGetImportKeyStock(
      accountId,card.name,card.wrapper,targetDate
    );
    const duplicate = data.holdings.some(item =>
      stockOcrGetImportKeyStock(
        item.accountId,item.name,item.wrapper,item.asOfDate
      ) === duplicateKey
    );

    return {
      ...card,
      comparison,
      previousHolding:previous,
      costDifference,
      quantityDifference,
      wrapperWarning,
      similarNames,
      nameCandidates,
      duplicate
    };
  });

  const prior = stockOcrGetLatestPriorHoldingsCompareStock(
    data,accountId,targetDate
  );
  const currentKeys = new Set(comparedCards
    .filter(card => card.name && card.wrapper)
    .map(card => JSON.stringify([
      stockOcrNormalizeCompareNameStock(card.name),card.wrapper
    ]))
  );
  const missingHoldings = prior.holdings.filter(item =>
    !currentKeys.has(JSON.stringify([
      stockOcrNormalizeCompareNameStock(item.name),item.wrapper
    ]))
  );
  const aggregateComparison =
    stockOcrCalculateHoldingsTotalComparisonStock(
      data,accountId,cards,targetDate
    );

  return {
    accountId,
    accountName:account.name,
    targetDate,
    cards:comparedCards,
    previousDate:prior.asOfDate,
    missingHoldings,
    aggregateComparison
  };
}
