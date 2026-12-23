/* 排班小幫手 — 公平＋人力最大化＋臺灣勞基法合規排班核心模組
   核心規則：
   1. 確保人力最大化（盡量不要缺人）：完整覆蓋優先、支援不重疊拆班配對，並於初排後執行缺人搶救移轉。
   2. 以公平為主：在維持最高覆蓋率下，優先讓每人排班天數（班次數）與總工時盡量平均，並以直接交換與兩段交換再平衡。
   3. 固定早班與晚班，交接 1 小時重疊（重疊上限 4 人，其餘上限 2 人）；單次最少 3 小時、單日上限 9 小時。
   4. 臺灣勞動基準法與連班保護：
      - 禁止連續上 5 天班（預設最多連續上班 4 天）
      - 每 7 日至少休 2 日（任意連續 7 日最多上班 5 天，依勞基法第 36 條一例一休）
      - 單週（週一至週日）正常工時上限 40 小時（依勞基法第 30 條，可於設定調整）
      - 兩班換班間隔至少 11 小時（依勞基法第 34 條） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./parser.js'));
  } else {
    root.ShiftScheduler = factory(root.ShiftParser);
  }
}(typeof self !== 'undefined' ? self : this, function (Parser) {
  'use strict';

  var DEFAULT_CONFIG = {
    openTime: '10:30',
    closeTime: '22:00',
    earlyStart: '10:30',
    earlyEnd: '16:30',
    lateStart: '15:30',
    lateEnd: '22:00',
    maxPerShift: 2,
    minShiftHours: 3,
    maxDailyHours: 9,
    maxConsecutiveDays: 4,
    maxDaysPer7Days: 5,
    maxWeeklyHours: 40,
    minRestBetweenShiftsHours: 11
  };

  function isoToDayNum(isoDate) {
    var p = isoDate.split('-');
    return Math.floor(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)) / 86400000);
  }

  function getIsoWeekKey(isoDate) {
    // 以週一至週日為單一工作週
    var p = isoDate.split('-');
    var d = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)));
    var dow = d.getUTCDay();
    var diffToMon = dow === 0 ? -6 : 1 - dow;
    d.setUTCDate(d.getUTCDate() + diffToMon);
    return d.getUTCFullYear() + '-' +
      String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0');
  }

  function validateConfig(rawConfig) {
    var cfg = Object.assign({}, DEFAULT_CONFIG, rawConfig || {});
    var openMin = Parser.parseTimeToMinutes(cfg.openTime);
    var closeMin = Parser.parseTimeToMinutes(cfg.closeTime);
    var earlyStart = Parser.parseTimeToMinutes(cfg.earlyStart);
    var earlyEnd = Parser.parseTimeToMinutes(cfg.earlyEnd);
    var lateStart = Parser.parseTimeToMinutes(cfg.lateStart);
    var lateEnd = Parser.parseTimeToMinutes(cfg.lateEnd);
    var maxPerShift = Number(cfg.maxPerShift);
    var minShiftHours = Number(cfg.minShiftHours);
    var maxDailyHours = Number(cfg.maxDailyHours);
    var maxConsecutiveDays = Number(cfg.maxConsecutiveDays);
    var maxDaysPer7Days = Number(cfg.maxDaysPer7Days);
    var maxWeeklyHours = Number(cfg.maxWeeklyHours);
    var minRestHours = Number(cfg.minRestBetweenShiftsHours);

    var errors = [];
    var warnings = [];

    if (openMin === null || closeMin === null || closeMin <= openMin) {
      errors.push('營業時間設定錯誤，結束時間必須晚於開始時間。');
    }
    if (earlyStart === null || earlyEnd === null || earlyEnd <= earlyStart) {
      errors.push('早班時間設定錯誤，結束時間必須晚於開始時間。');
    }
    if (lateStart === null || lateEnd === null || lateEnd <= lateStart) {
      errors.push('晚班時間設定錯誤，結束時間必須晚於開始時間。');
    }
    if (!Number.isInteger(maxPerShift) || maxPerShift < 1 || maxPerShift > 10) {
      errors.push('單班人數上限應為 1 至 10 的整數。');
    }
    if (!Number.isFinite(minShiftHours) || minShiftHours <= 0 || minShiftHours > 9) {
      errors.push('單次最短時數應介於 0.5 至 9 小時之間。');
    }
    if (!Number.isFinite(maxDailyHours) || maxDailyHours <= 0 || maxDailyHours > 12) {
      errors.push('單日上限時數應介於 1 至 12 小時之間。');
    }
    if (Number.isFinite(minShiftHours) && Number.isFinite(maxDailyHours) && minShiftHours > maxDailyHours) {
      errors.push('單次最短時數不可大於單日上限時數。');
    }
    if (!Number.isInteger(maxConsecutiveDays) || maxConsecutiveDays < 1 || maxConsecutiveDays > 6) {
      errors.push('最多連續上班天數應為 1 至 6 天的整數（不可連上 5 天請設為 4）。');
    }
    if (!Number.isInteger(maxDaysPer7Days) || maxDaysPer7Days < 1 || maxDaysPer7Days > 6) {
      errors.push('每 7 日最多上班天數應為 1 至 6 天（依勞基法一例一休預設為 5 天）。');
    }
    if (!Number.isFinite(maxWeeklyHours) || maxWeeklyHours < 8 || maxWeeklyHours > 60) {
      errors.push('每週工時上限應介於 8 至 60 小時之間（勞基法正常工時上限為 40 小時）。');
    }
    if (!Number.isFinite(minRestHours) || minRestHours < 0 || minRestHours > 24) {
      errors.push('換班休息間隔應介於 0 至 24 小時之間（勞基法預設為 11 小時）。');
    }

    if (errors.length === 0) {
      if (earlyStart < openMin || earlyEnd > closeMin || lateStart < openMin || lateEnd > closeMin) {
        errors.push('早班與晚班時間必須落在每日營業時間範圍內。');
      }
      if (earlyEnd < lateStart) {
        warnings.push('早班結束時間早於晚班開始時間，中間將出現無人排班空窗。');
      }
      var overlapMin = Math.max(0, Math.min(earlyEnd, lateEnd) - Math.max(earlyStart, lateStart));
      if (overlapMin !== 60) {
        warnings.push('目前早晚班交接重疊為 ' + (overlapMin / 60) + ' 小時（預設規則為 1 小時）。');
      }
      if (earlyEnd - earlyStart > maxDailyHours * 60) {
        errors.push('早班總時數超過單日上限時數，請調整班別時間。');
      }
      if (lateEnd - lateStart > maxDailyHours * 60) {
        errors.push('晚班總時數超過單日上限時數，請調整班別時間。');
      }
      if (maxWeeklyHours > 40) {
        warnings.push('每週工時上限目前設為 ' + maxWeeklyHours + ' 小時（超過勞基法正常工時 40 小時之時數須依法計入延長工時）。');
      }
    }

    var overlapStart = earlyStart !== null && lateStart !== null ? Math.max(earlyStart, lateStart) : 0;
    var overlapEnd = earlyEnd !== null && lateEnd !== null ? Math.min(earlyEnd, lateEnd) : 0;
    var overlapMinutes = Math.max(0, overlapEnd - overlapStart);

    return {
      ok: errors.length === 0,
      errors: errors,
      warnings: warnings,
      normalized: {
        openMin: openMin,
        closeMin: closeMin,
        earlyStart: earlyStart,
        earlyEnd: earlyEnd,
        lateStart: lateStart,
        lateEnd: lateEnd,
        overlapStart: overlapStart,
        overlapEnd: overlapEnd,
        overlapMinutes: overlapMinutes,
        maxPerShift: maxPerShift,
        maxOverlapStaff: maxPerShift * 2,
        minShiftMinutes: Math.round(minShiftHours * 60),
        maxDailyMinutes: Math.round(maxDailyHours * 60),
        minShiftHours: minShiftHours,
        maxDailyHours: maxDailyHours,
        maxConsecutiveDays: maxConsecutiveDays,
        maxDaysPer7Days: maxDaysPer7Days,
        maxWeeklyHours: maxWeeklyHours,
        maxWeeklyMinutes: Math.round(maxWeeklyHours * 60),
        minRestBetweenShiftsHours: minRestHours,
        minRestBetweenShiftsMinutes: Math.round(minRestHours * 60)
      }
    };
  }

  function findBestCandidateInterval(availIntervals, winStart, winEnd, minMinutes, maxMinutes) {
    var best = null;
    for (var i = 0; i < availIntervals.length; i += 1) {
      var s = Math.max(availIntervals[i].start, winStart);
      var e = Math.min(availIntervals[i].end, winEnd);
      if (e - s > maxMinutes) {
        e = s + maxMinutes;
      }
      var dur = e - s;
      if (dur >= minMinutes) {
        if (!best || dur > best.duration) {
          best = {
            start: s,
            end: e,
            duration: dur,
            isFull: s === winStart && e === winEnd
          };
        }
      }
    }
    return best;
  }

  function buildCandidateMatrix(parsedData, normCfg) {
    var matrix = {};
    var shiftDefs = [
      { id: 'early', label: '早班', start: normCfg.earlyStart, end: normCfg.earlyEnd },
      { id: 'late', label: '晚班', start: normCfg.lateStart, end: normCfg.lateEnd }
    ];
    var eligibleDaysByStaff = {};

    parsedData.staff.forEach(function (st) {
      eligibleDaysByStaff[st.id] = 0;
    });

    parsedData.dates.forEach(function (dateIso) {
      matrix[dateIso] = { early: {}, late: {} };
      parsedData.staff.forEach(function (st) {
        var intervals = st.availability[dateIso] || [];
        var anyShiftEligible = false;
        shiftDefs.forEach(function (sh) {
          var cand = findBestCandidateInterval(
            intervals,
            sh.start,
            sh.end,
            normCfg.minShiftMinutes,
            normCfg.maxDailyMinutes
          );
          if (cand) {
            matrix[dateIso][sh.id][st.id] = cand;
            anyShiftEligible = true;
          }
        });
        if (anyShiftEligible) {
          eligibleDaysByStaff[st.id] += 1;
        }
      });
    });

    return { matrix: matrix, eligibleDaysByStaff: eligibleDaysByStaff };
  }

  function createEmptySchedule(dates) {
    var days = {};
    dates.forEach(function (dateIso) {
      days[dateIso] = { date: dateIso, early: [], late: [] };
    });
    return days;
  }

  function computeStaffTrackers(staffList, scheduleByDate) {
    var trackers = {};
    staffList.forEach(function (st) {
      trackers[st.id] = {
        days: 0,
        minutes: 0,
        earlyCount: 0,
        lateCount: 0,
        assignedDates: {},   // iso -> { shiftId, start, end }
        dayNums: {},         // dayNum -> { start, end, iso }
        weeklyMinutes: {}    // weekKey -> minutes
      };
    });

    Object.keys(scheduleByDate).forEach(function (dateIso) {
      var day = scheduleByDate[dateIso];
      var dNum = isoToDayNum(dateIso);
      var wk = getIsoWeekKey(dateIso);
      ['early', 'late'].forEach(function (shiftId) {
        day[shiftId].forEach(function (asgn) {
          var tr = trackers[asgn.staffId];
          if (!tr) {
            return;
          }
          var dur = asgn.end - asgn.start;
          if (!tr.assignedDates[dateIso]) {
            tr.assignedDates[dateIso] = { shiftId: shiftId, start: asgn.start, end: asgn.end };
            tr.dayNums[dNum] = { start: asgn.start, end: asgn.end, iso: dateIso };
            tr.days += 1;
          } else {
            tr.dayNums[dNum].start = Math.min(tr.dayNums[dNum].start, asgn.start);
            tr.dayNums[dNum].end = Math.max(tr.dayNums[dNum].end, asgn.end);
          }
          tr.minutes += dur;
          tr.weeklyMinutes[wk] = (tr.weeklyMinutes[wk] || 0) + dur;
          if (shiftId === 'early') {
            tr.earlyCount += 1;
          } else {
            tr.lateCount += 1;
          }
        });
      });
    });

    return trackers;
  }

  // 檢查指派 (dateIso, start, end) 給某人員是否符合所有勞基法與連班硬性規定
  function checkLaborLawAllowed(tracker, dateIso, startMin, endMin, normCfg, ignoreDateIso) {
    var dNum = isoToDayNum(dateIso);
    var ignoreNum = ignoreDateIso ? isoToDayNum(ignoreDateIso) : null;
    var dur = endMin - startMin;

    // 0. 同日不可重複排班（若為 ignoreDateIso 則視為替換）
    if (tracker.assignedDates[dateIso] && dateIso !== ignoreDateIso) {
      return { ok: false, reason: 'same_day' };
    }

    // 1. 禁止連續上班超過 maxConsecutiveDays（預設 4 天，絕不連上 5 天）
    var left = 0;
    while (tracker.dayNums[dNum - left - 1] && (dNum - left - 1) !== ignoreNum) {
      left += 1;
    }
    var right = 0;
    while (tracker.dayNums[dNum + right + 1] && (dNum + right + 1) !== ignoreNum) {
      right += 1;
    }
    if (left + 1 + right > normCfg.maxConsecutiveDays) {
      return { ok: false, reason: 'consecutive_limit' };
    }

    // 2. 任意連續 7 日最多上班 maxDaysPer7Days（勞基法一例一休，預設 5 天）
    for (var winStart = dNum - 6; winStart <= dNum; winStart += 1) {
      var cnt = 1; // 含當日 dNum
      for (var k = winStart; k <= winStart + 6; k += 1) {
        if (k === dNum || k === ignoreNum) {
          continue;
        }
        if (tracker.dayNums[k]) {
          cnt += 1;
        }
      }
      if (cnt > normCfg.maxDaysPer7Days) {
        return { ok: false, reason: 'rolling_7day_limit' };
      }
    }

    // 3. 換班休息間隔至少 minRestBetweenShiftsMinutes（勞基法第 34 條，預設 11 小時）
    var prev = (dNum - 1 !== ignoreNum) ? tracker.dayNums[dNum - 1] : null;
    if (prev) {
      var restFromPrev = (1440 - prev.end) + startMin;
      if (restFromPrev < normCfg.minRestBetweenShiftsMinutes) {
        return { ok: false, reason: 'rest_interval' };
      }
    }
    var next = (dNum + 1 !== ignoreNum) ? tracker.dayNums[dNum + 1] : null;
    if (next) {
      var restToNext = (1440 - endMin) + next.start;
      if (restToNext < normCfg.minRestBetweenShiftsMinutes) {
        return { ok: false, reason: 'rest_interval' };
      }
    }

    // 4. 單週（週一至週日）工時上限（勞基法第 30 條，預設 40 小時）
    var wk = getIsoWeekKey(dateIso);
    var existingWkMin = tracker.weeklyMinutes[wk] || 0;
    if (ignoreDateIso && getIsoWeekKey(ignoreDateIso) === wk && tracker.assignedDates[ignoreDateIso]) {
      var oldSlot = tracker.assignedDates[ignoreDateIso];
      existingWkMin -= (oldSlot.end - oldSlot.start);
    }
    if (existingWkMin + dur > normCfg.maxWeeklyMinutes) {
      return { ok: false, reason: 'weekly_hours_limit' };
    }

    return { ok: true, streakIfAssigned: left + 1 + right };
  }

  function getConsecutivePenalty(tracker, dateIso, shiftId) {
    var dNum = isoToDayNum(dateIso);
    var prev = tracker.dayNums[dNum - 1];
    var next = tracker.dayNums[dNum + 1];
    var penalty = 0;
    if (prev) {
      penalty += 1;
      if (tracker.assignedDates[prev.iso] && tracker.assignedDates[prev.iso].shiftId === 'late' && shiftId === 'early') {
        penalty += 3;
      }
    }
    if (next) {
      penalty += 1;
      if (tracker.assignedDates[next.iso] && tracker.assignedDates[next.iso].shiftId === 'early' && shiftId === 'late') {
        penalty += 3;
      }
    }
    return penalty;
  }

  // 人力最大化優先＋公平排序比較器
  function compareCandidatesMaximizeCoverageThenFair(a, b) {
    // 1. 確保人力最大化：能完整承接整個班別者，一律優先於留缺口的部分班次
    if (a.isFull !== b.isFull) {
      return a.isFull ? -1 : 1;
    }
    // 2. 若皆為部分班次，能覆蓋較長時數者優先（減少缺人空窗）
    if (!a.isFull && !b.isFull && a.duration !== b.duration) {
      return b.duration - a.duration;
    }
    // 3. 在同樣不缺人的前提下，公平為最高原則：排班天數少者最優先
    if (a.days !== b.days) {
      return a.days - b.days;
    }
    // 4. 同天數時，累計總工時少者優先
    if (a.minutes !== b.minutes) {
      return a.minutes - b.minutes;
    }
    // 5. 可配合天數較少者優先（保障稀缺人員也分得到班）
    if (a.eligibleDays !== b.eligibleDays) {
      return a.eligibleDays - b.eligibleDays;
    }
    // 6. 優先避免連續上班拉長或晚接早
    if (a.streakIfAssigned !== b.streakIfAssigned) {
      return a.streakIfAssigned - b.streakIfAssigned;
    }
    if (a.consecutivePenalty !== b.consecutivePenalty) {
      return a.consecutivePenalty - b.consecutivePenalty;
    }
    return a.orderIndex - b.orderIndex;
  }

  function addAssignmentToTracker(tracker, dateIso, shiftId, startMin, endMin) {
    var dNum = isoToDayNum(dateIso);
    var wk = getIsoWeekKey(dateIso);
    var dur = endMin - startMin;
    tracker.assignedDates[dateIso] = { shiftId: shiftId, start: startMin, end: endMin };
    tracker.dayNums[dNum] = { start: startMin, end: endMin, iso: dateIso };
    tracker.days += 1;
    tracker.minutes += dur;
    tracker.weeklyMinutes[wk] = (tracker.weeklyMinutes[wk] || 0) + dur;
    if (shiftId === 'early') {
      tracker.earlyCount += 1;
    } else {
      tracker.lateCount += 1;
    }
  }

  function tryFillGapInSeat(staffList, dateIso, shiftId, seatIndex, firstAsgn, winStart, winEnd, normCfg, trackers, eligibleDaysByStaff, scheduleByDate) {
    var gaps = [];
    if (firstAsgn.start - winStart >= normCfg.minShiftMinutes) {
      gaps.push({ start: winStart, end: firstAsgn.start });
    }
    if (winEnd - firstAsgn.end >= normCfg.minShiftMinutes) {
      gaps.push({ start: firstAsgn.end, end: winEnd });
    }
    if (gaps.length === 0) {
      return;
    }

    for (var g = 0; g < gaps.length; g += 1) {
      var gap = gaps[g];
      var gapCandidates = [];
      for (var i = 0; i < staffList.length; i += 1) {
        var st = staffList[i];
        var tr = trackers[st.id];
        var intervals = st.availability[dateIso] || [];
        var cand = findBestCandidateInterval(intervals, gap.start, gap.end, normCfg.minShiftMinutes, normCfg.maxDailyMinutes);
        if (!cand) {
          continue;
        }
        var law = checkLaborLawAllowed(tr, dateIso, cand.start, cand.end, normCfg, null);
        if (!law.ok) {
          continue;
        }
        gapCandidates.push({
          staff: st,
          cand: cand,
          days: tr.days,
          minutes: tr.minutes,
          eligibleDays: eligibleDaysByStaff[st.id] || 0,
          isFull: cand.start === gap.start && cand.end === gap.end,
          duration: cand.duration,
          streakIfAssigned: law.streakIfAssigned,
          consecutivePenalty: getConsecutivePenalty(tr, dateIso, shiftId),
          orderIndex: i
        });
      }

      if (gapCandidates.length > 0) {
        gapCandidates.sort(compareCandidatesMaximizeCoverageThenFair);
        var chosen = gapCandidates[0];
        scheduleByDate[dateIso][shiftId].push({
          staffId: chosen.staff.id,
          start: chosen.cand.start,
          end: chosen.cand.end,
          seatIndex: seatIndex,
          isFull: false,
          isPaired: true,
          manual: false
        });
        addAssignmentToTracker(trackers[chosen.staff.id], dateIso, shiftId, chosen.cand.start, chosen.cand.end);
      }
    }
  }

  // 階段二：缺人搶救（增廣移轉，盡量消除所有可避免的缺人座位）
  function rescueUnderstaffedSlots(parsedData, normCfg, matrix, scheduleByDate) {
    var staffList = parsedData.staff;
    var staffById = {};
    staffList.forEach(function (st) { staffById[st.id] = st; });

    function getShiftWindow(shiftId) {
      return shiftId === 'early'
        ? { start: normCfg.earlyStart, end: normCfg.earlyEnd }
        : { start: normCfg.lateStart, end: normCfg.lateEnd };
    }

    for (var pass = 0; pass < 30; pass += 1) {
      var rescuedAny = false;
      var trackers = computeStaffTrackers(staffList, scheduleByDate);

      for (var d = 0; d < parsedData.dates.length && !rescuedAny; d += 1) {
        var gapDate = parsedData.dates[d];
        var shifts = ['early', 'late'];

        for (var s = 0; s < shifts.length && !rescuedAny; s += 1) {
          var gapShift = shifts[s];
          var occupiedSeats = {};
          scheduleByDate[gapDate][gapShift].forEach(function (a) { occupiedSeats[a.seatIndex] = true; });
          var openSeat = -1;
          for (var seat = 0; seat < normCfg.maxPerShift; seat += 1) {
            if (!occupiedSeats[seat]) {
              openSeat = seat;
              break;
            }
          }
          if (openSeat === -1) {
            continue;
          }

          // 找出有提供 gapDate/gapShift 可排時間，但因已排其他班或觸及連班/工時限制而未被排進來的候選人 p
          var candIds = Object.keys(matrix[gapDate][gapShift]);
          for (var c = 0; c < candIds.length && !rescuedAny; c += 1) {
            var pId = candIds[c];
            var pCand = matrix[gapDate][gapShift][pId];
            var pTr = trackers[pId];

            // 若其實直接合法就直接補上
            if (checkLaborLawAllowed(pTr, gapDate, pCand.start, pCand.end, normCfg, null).ok) {
              scheduleByDate[gapDate][gapShift].push({
                staffId: pId,
                start: pCand.start,
                end: pCand.end,
                seatIndex: openSeat,
                isFull: pCand.isFull,
                isPaired: false,
                manual: false
              });
              rescuedAny = true;
              break;
            }

            // 否則嘗試找 p 在別的日期（或同日另一班）的班次 S_other，若改由 q 接手 S_other，p 就能接 gapDate/gapShift
            var pAssignedIsoList = Object.keys(pTr.assignedDates);
            for (var aIdx = 0; aIdx < pAssignedIsoList.length && !rescuedAny; aIdx += 1) {
              var otherDate = pAssignedIsoList[aIdx];
              // 檢查：若釋放 p 在 otherDate 的班，p 能不能合法上 gapDate/gapShift？
              if (!checkLaborLawAllowed(pTr, gapDate, pCand.start, pCand.end, normCfg, otherDate).ok) {
                continue;
              }

              var otherShift = pTr.assignedDates[otherDate].shiftId;
              var otherArr = scheduleByDate[otherDate][otherShift];
              var targetAsgn = null;
              for (var oi = 0; oi < otherArr.length; oi += 1) {
                if (otherArr[oi].staffId === pId) {
                  targetAsgn = otherArr[oi];
                  break;
                }
              }
              if (!targetAsgn) {
                continue;
              }

              // 找一個最公平且完全合法的人 q 來接手 otherDate/otherShift
              var winOther = getShiftWindow(otherShift);
              var qOptions = [];
              for (var qi = 0; qi < staffList.length; qi += 1) {
                var q = staffList[qi];
                if (q.id === pId) {
                  continue;
                }
                var qCand = matrix[otherDate][otherShift][q.id];
                if (!qCand) {
                  continue;
                }
                if (targetAsgn.isFull && !qCand.isFull) {
                  continue;
                }
                // 不可跟同座位其他拆班者重疊
                var sameSeatOthers = otherArr.filter(function (x) {
                  return x !== targetAsgn && x.seatIndex === targetAsgn.seatIndex;
                });
                var overlapsSeat = sameSeatOthers.some(function (x) {
                  return !(qCand.end <= x.start || qCand.start >= x.end);
                });
                if (overlapsSeat) {
                  continue;
                }
                var qLaw = checkLaborLawAllowed(trackers[q.id], otherDate, qCand.start, qCand.end, normCfg, null);
                if (!qLaw.ok) {
                  continue;
                }
                qOptions.push({
                  staff: q,
                  cand: qCand,
                  days: trackers[q.id].days,
                  minutes: trackers[q.id].minutes
                });
              }

              if (qOptions.length > 0) {
                qOptions.sort(function (x, y) {
                  return x.days - y.days || x.minutes - y.minutes;
                });
                var bestQ = qOptions[0];
                // 執行移轉：otherDate/otherShift 改由 bestQ 承接，p 改去填補 gapDate/gapShift
                targetAsgn.staffId = bestQ.staff.id;
                targetAsgn.start = bestQ.cand.start;
                targetAsgn.end = bestQ.cand.end;
                targetAsgn.isFull = bestQ.cand.start === winOther.start && bestQ.cand.end === winOther.end;

                scheduleByDate[gapDate][gapShift].push({
                  staffId: pId,
                  start: pCand.start,
                  end: pCand.end,
                  seatIndex: openSeat,
                  isFull: pCand.isFull,
                  isPaired: false,
                  manual: false
                });
                rescuedAny = true;
                break;
              }
            }
          }
        }
      }

      if (!rescuedAny) {
        break;
      }
    }
  }

  // 階段三：不降低覆蓋率且遵守全部勞基法規則的公平交換再平衡
  function rebalanceFairness(parsedData, normCfg, scheduleByDate) {
    var staffList = parsedData.staff;
    var dates = parsedData.dates;
    var maxIterations = 200;

    function getShiftWindow(shiftId) {
      return shiftId === 'early'
        ? { start: normCfg.earlyStart, end: normCfg.earlyEnd }
        : { start: normCfg.lateStart, end: normCfg.lateEnd };
    }

    function canTakeAssignment(staffObj, dateIso, shiftId, targetAsgn, trackers, ignoreDateIso) {
      var intervals = staffObj.availability[dateIso] || [];
      var win = getShiftWindow(shiftId);
      var sameSeatOthers = scheduleByDate[dateIso][shiftId].filter(function (x) {
        return x !== targetAsgn && x.seatIndex === targetAsgn.seatIndex;
      });
      var minStart = win.start;
      var maxEnd = win.end;
      for (var k = 0; k < sameSeatOthers.length; k += 1) {
        var other = sameSeatOthers[k];
        if (other.end <= targetAsgn.start) {
          minStart = Math.max(minStart, other.end);
        } else if (other.start >= targetAsgn.end) {
          maxEnd = Math.min(maxEnd, other.start);
        } else {
          return null;
        }
      }
      var cand = findBestCandidateInterval(intervals, minStart, maxEnd, normCfg.minShiftMinutes, normCfg.maxDailyMinutes);
      if (!cand) {
        return null;
      }
      // 絕不降低完整覆蓋率或人力覆蓋時數
      if (targetAsgn.isFull && !cand.isFull) {
        return null;
      }
      if (!targetAsgn.isFull && cand.duration < (targetAsgn.end - targetAsgn.start)) {
        return null;
      }
      var law = checkLaborLawAllowed(trackers[staffObj.id], dateIso, cand.start, cand.end, normCfg, ignoreDateIso);
      if (!law.ok) {
        return null;
      }
      return cand;
    }

    for (var iter = 0; iter < maxIterations; iter += 1) {
      var trackers = computeStaffTrackers(staffList, scheduleByDate);
      var improved = false;

      var sortedHigh = staffList.slice().sort(function (a, b) {
        return trackers[b.id].days - trackers[a.id].days || trackers[b.id].minutes - trackers[a.id].minutes;
      });
      var sortedLow = staffList.slice().sort(function (a, b) {
        return trackers[a.id].days - trackers[b.id].days || trackers[a.id].minutes - trackers[b.id].minutes;
      });

      // 直接替換：縮小天數差 >= 2
      outerDirect:
      for (var h = 0; h < sortedHigh.length; h += 1) {
        var pHigh = sortedHigh[h];
        if (trackers[pHigh.id].days === 0) {
          continue;
        }
        for (var l = 0; l < sortedLow.length; l += 1) {
          var pLow = sortedLow[l];
          if (pHigh.id === pLow.id || trackers[pHigh.id].days - trackers[pLow.id].days < 2) {
            continue;
          }
          for (var d = 0; d < dates.length; d += 1) {
            var dateIso = dates[d];
            var shifts = ['early', 'late'];
            for (var s = 0; s < shifts.length; s += 1) {
              var shiftId = shifts[s];
              var list = scheduleByDate[dateIso][shiftId];
              for (var idx = 0; idx < list.length; idx += 1) {
                var asgn = list[idx];
                if (asgn.staffId !== pHigh.id) {
                  continue;
                }
                var cand = canTakeAssignment(pLow, dateIso, shiftId, asgn, trackers, null);
                if (cand) {
                  asgn.staffId = pLow.id;
                  asgn.start = cand.start;
                  asgn.end = cand.end;
                  asgn.isFull = cand.isFull;
                  improved = true;
                  break outerDirect;
                }
              }
            }
          }
        }
      }

      if (improved) {
        continue;
      }

      // 兩段交換：pHigh -> pMid -> pLow
      outerChain:
      for (var h2 = 0; h2 < sortedHigh.length; h2 += 1) {
        var pHigh2 = sortedHigh[h2];
        if (trackers[pHigh2.id].days === 0) {
          continue;
        }
        for (var l2 = 0; l2 < sortedLow.length; l2 += 1) {
          var pLow2 = sortedLow[l2];
          if (trackers[pHigh2.id].days - trackers[pLow2.id].days < 2) {
            continue;
          }
          for (var m = 0; m < staffList.length; m += 1) {
            var pMid = staffList[m];
            if (pMid.id === pHigh2.id || pMid.id === pLow2.id || trackers[pMid.id].days === 0) {
              continue;
            }
            var move2 = null;
            for (var d2 = 0; d2 < dates.length && !move2; d2 += 1) {
              var iso2 = dates[d2];
              ['early', 'late'].forEach(function (sh2) {
                if (move2) {
                  return;
                }
                var arr2 = scheduleByDate[iso2][sh2];
                for (var idx2 = 0; idx2 < arr2.length; idx2 += 1) {
                  if (arr2[idx2].staffId !== pMid.id) {
                    continue;
                  }
                  var candLow = canTakeAssignment(pLow2, iso2, sh2, arr2[idx2], trackers, null);
                  if (candLow) {
                    move2 = { dateIso: iso2, shiftId: sh2, asgn: arr2[idx2], cand: candLow };
                    break;
                  }
                }
              });
            }
            if (!move2) {
              continue;
            }
            for (var d1 = 0; d1 < dates.length; d1 += 1) {
              var iso1 = dates[d1];
              var shifts1 = ['early', 'late'];
              for (var s1 = 0; s1 < shifts1.length; s1 += 1) {
                var sh1 = shifts1[s1];
                var arr1 = scheduleByDate[iso1][sh1];
                for (var idx1 = 0; idx1 < arr1.length; idx1 += 1) {
                  var asgn1 = arr1[idx1];
                  if (asgn1.staffId !== pHigh2.id) {
                    continue;
                  }
                  // pMid 釋出 move2.dateIso，改接 iso1
                  var candMid = canTakeAssignment(pMid, iso1, sh1, asgn1, trackers, move2.dateIso);
                  if (candMid) {
                    move2.asgn.staffId = pLow2.id;
                    move2.asgn.start = move2.cand.start;
                    move2.asgn.end = move2.cand.end;
                    move2.asgn.isFull = move2.cand.isFull;

                    asgn1.staffId = pMid.id;
                    asgn1.start = candMid.start;
                    asgn1.end = candMid.end;
                    asgn1.isFull = candMid.isFull;
                    improved = true;
                    break outerChain;
                  }
                }
              }
            }
          }
        }
      }

      if (!improved) {
        break;
      }
    }
  }

  function auditSchedule(scheduleByDate, parsedData, normCfg) {
    var staffById = {};
    parsedData.staff.forEach(function (st) {
      staffById[st.id] = st;
    });

    var violations = [];
    var dayReports = [];
    var understaffedDays = 0;
    var totalAssignedSlots = 0;
    var fullCoverageSlots = 0;
    var dates = Object.keys(scheduleByDate).sort();

    dates.forEach(function (dateIso) {
      var day = scheduleByDate[dateIso];
      var allAsgns = [];
      ['early', 'late'].forEach(function (shiftId) {
        day[shiftId].forEach(function (a) {
          allAsgns.push({
            shiftId: shiftId,
            staffId: a.staffId,
            start: a.start,
            end: a.end,
            isFull: a.isFull,
            manual: !!a.manual
          });
        });
      });

      totalAssignedSlots += allAsgns.length;
      allAsgns.forEach(function (a) {
        if (a.isFull) {
          fullCoverageSlots += 1;
        }
      });

      var dailyMinutesByStaff = {};
      allAsgns.forEach(function (a) {
        var st = staffById[a.staffId];
        var dur = a.end - a.start;
        dailyMinutesByStaff[a.staffId] = (dailyMinutesByStaff[a.staffId] || 0) + dur;

        if (dur < normCfg.minShiftMinutes) {
          violations.push({
            date: dateIso,
            staffId: a.staffId,
            reason: '單次班次僅 ' + (dur / 60) + ' 小時，低於最短時數 ' + normCfg.minShiftHours + ' 小時。'
          });
        }
        if (st) {
          var avails = st.availability[dateIso] || [];
          var covered = avails.some(function (iv) {
            return iv.start <= a.start && iv.end >= a.end;
          });
          if (!covered) {
            violations.push({
              date: dateIso,
              staffId: a.staffId,
              reason: '安排時段 ' + Parser.formatMinutes(a.start) + '-' + Parser.formatMinutes(a.end) + ' 超出該人員當日可排時間（或為休假日）。'
            });
          }
        }
      });

      Object.keys(dailyMinutesByStaff).forEach(function (sid) {
        if (dailyMinutesByStaff[sid] > normCfg.maxDailyMinutes) {
          violations.push({
            date: dateIso,
            staffId: sid,
            reason: '當日累計工時達 ' + (dailyMinutesByStaff[sid] / 60) + ' 小時，超過單日上限 ' + normCfg.maxDailyHours + ' 小時。'
          });
        }
      });

      // 逐分鐘檢查人數上限與缺人時段
      var maxNonOverlapCount = 0;
      var maxOverlapCount = 0;
      var understaffedSegments = [];
      var curSeg = null;
      var nonOverlapExceeded = false;
      var overlapExceeded = false;

      for (var t = normCfg.openMin; t < normCfg.closeMin; t += 1) {
        var active = 0;
        for (var k = 0; k < allAsgns.length; k += 1) {
          if (allAsgns[k].start <= t && t < allAsgns[k].end) {
            active += 1;
          }
        }
        var inOverlap = normCfg.overlapMinutes > 0 && t >= normCfg.overlapStart && t < normCfg.overlapEnd;
        var limit = inOverlap ? normCfg.maxOverlapStaff : normCfg.maxPerShift;
        var target = normCfg.maxPerShift;

        if (inOverlap) {
          if (active > maxOverlapCount) {
            maxOverlapCount = active;
          }
          if (active > limit) {
            overlapExceeded = true;
          }
        } else {
          if (active > maxNonOverlapCount) {
            maxNonOverlapCount = active;
          }
          if (active > limit) {
            nonOverlapExceeded = true;
          }
        }

        if (active < target) {
          if (!curSeg || curSeg.count !== active) {
            if (curSeg) {
              understaffedSegments.push(curSeg);
            }
            curSeg = { start: t, end: t + 1, count: active };
          } else {
            curSeg.end = t + 1;
          }
        } else if (curSeg) {
          understaffedSegments.push(curSeg);
          curSeg = null;
        }
      }
      if (curSeg) {
        understaffedSegments.push(curSeg);
      }

      if (nonOverlapExceeded) {
        violations.push({
          date: dateIso,
          staffId: null,
          reason: '非交接時段同時在班人數超過上限 ' + normCfg.maxPerShift + ' 人（最高 ' + maxNonOverlapCount + ' 人）。'
        });
      }
      if (overlapExceeded) {
        violations.push({
          date: dateIso,
          staffId: null,
          reason: '交接重疊時段同時在班人數超過上限 ' + normCfg.maxOverlapStaff + ' 人（最高 ' + maxOverlapCount + ' 人）。'
        });
      }

      if (understaffedSegments.length > 0) {
        understaffedDays += 1;
      }

      var dayStatus = '足額';
      if (understaffedSegments.some(function (seg) { return seg.count === 0; })) {
        dayStatus = '部分時段無人';
      } else if (understaffedSegments.length > 0) {
        dayStatus = '人力不足';
      }

      dayReports.push({
        date: dateIso,
        label: parseInt(dateIso.slice(5, 7), 10) + '/' + parseInt(dateIso.slice(8, 10), 10),
        weekday: Parser.getWeekdayLabel(dateIso),
        early: day.early.slice().sort(function (a, b) { return a.start - b.start; }),
        late: day.late.slice().sort(function (a, b) { return a.start - b.start; }),
        maxNonOverlapCount: maxNonOverlapCount,
        maxOverlapCount: maxOverlapCount,
        understaffedSegments: understaffedSegments,
        status: dayStatus
      });
    });

    // 跨日勞基法與連班檢核（不可連上 5 天、每 7 日最多 5 天、換班間隔 11 小時、每週工時上限）
    var trackers = computeStaffTrackers(parsedData.staff, scheduleByDate);
    var maxStreakByStaff = {};
    var maxWeeklyHoursByStaff = {};

    parsedData.staff.forEach(function (st) {
      var tr = trackers[st.id];
      var sortedNums = Object.keys(tr.dayNums).map(Number).sort(function (a, b) { return a - b; });
      var maxStreak = 0;
      var curStreak = 0;

      for (var i = 0; i < sortedNums.length; i += 1) {
        var dn = sortedNums[i];
        var info = tr.dayNums[dn];
        if (i === 0 || dn !== sortedNums[i - 1] + 1) {
          curStreak = 1;
        } else {
          curStreak += 1;
          var prevInfo = tr.dayNums[sortedNums[i - 1]];
          var restMin = (1440 - prevInfo.end) + info.start;
          if (restMin < normCfg.minRestBetweenShiftsMinutes) {
            violations.push({
              date: info.iso,
              staffId: st.id,
              reason: '與前一日換班間隔僅 ' + Math.round((restMin / 60) * 10) / 10 + ' 小時，低於勞基法第 34 條之 ' + normCfg.minRestBetweenShiftsHours + ' 小時規定。'
            });
          }
        }
        if (curStreak > maxStreak) {
          maxStreak = curStreak;
        }
        if (curStreak === normCfg.maxConsecutiveDays + 1) {
          violations.push({
            date: info.iso,
            staffId: st.id,
            reason: '連續上班已達 ' + curStreak + ' 天，超過上限 ' + normCfg.maxConsecutiveDays + ' 天（不可連上 5 天班）。'
          });
        }

        // 7 日滑動視窗檢查（每 7 天最多上班 maxDaysPer7Days 天）
        var in7Count = 0;
        for (var j = i; j >= 0 && dn - sortedNums[j] <= 6; j -= 1) {
          in7Count += 1;
        }
        if (in7Count > normCfg.maxDaysPer7Days) {
          violations.push({
            date: info.iso,
            staffId: st.id,
            reason: '連續 7 日內已排 ' + in7Count + ' 天班，超過每 7 日上限 ' + normCfg.maxDaysPer7Days + ' 天（勞基法第 36 條一例一休）。'
          });
        }
      }

      maxStreakByStaff[st.id] = maxStreak;

      var maxWkMin = 0;
      Object.keys(tr.weeklyMinutes).forEach(function (wk) {
        var wm = tr.weeklyMinutes[wk];
        if (wm > maxWkMin) {
          maxWkMin = wm;
        }
        if (wm > normCfg.maxWeeklyMinutes) {
          violations.push({
            date: wk,
            staffId: st.id,
            reason: '當週（自 ' + wk + ' 起）工時達 ' + Math.round((wm / 60) * 100) / 100 + ' 小時，超過每週上限 ' + normCfg.maxWeeklyHours + ' 小時（勞基法第 30 條）。'
          });
        }
      });
      maxWeeklyHoursByStaff[st.id] = Math.round((maxWkMin / 60) * 100) / 100;
    });

    var staffStats = parsedData.staff.map(function (st) {
      var tr = trackers[st.id];
      var availCount = st.availableDates.length;
      return {
        staffId: st.id,
        name: st.name,
        maskedName: st.maskedName,
        shiftsCount: tr.days,
        earlyCount: tr.earlyCount,
        lateCount: tr.lateCount,
        totalMinutes: tr.minutes,
        totalHours: Math.round((tr.minutes / 60) * 100) / 100,
        maxConsecutiveDays: maxStreakByStaff[st.id] || 0,
        maxWeeklyHours: maxWeeklyHoursByStaff[st.id] || 0,
        availableDaysCount: availCount,
        utilizationPct: availCount > 0 ? Math.round((tr.days / availCount) * 100) : 0
      };
    });

    var activeStats = staffStats.filter(function (s) { return s.availableDaysCount > 0; });
    var minShifts = activeStats.length > 0 ? Math.min.apply(null, activeStats.map(function (s) { return s.shiftsCount; })) : 0;
    var maxShifts = activeStats.length > 0 ? Math.max.apply(null, activeStats.map(function (s) { return s.shiftsCount; })) : 0;
    var totalShiftsSum = activeStats.reduce(function (acc, s) { return acc + s.shiftsCount; }, 0);
    var avgShifts = activeStats.length > 0 ? Math.round((totalShiftsSum / activeStats.length) * 100) / 100 : 0;
    var minHours = activeStats.length > 0 ? Math.min.apply(null, activeStats.map(function (s) { return s.totalHours; })) : 0;
    var maxHours = activeStats.length > 0 ? Math.max.apply(null, activeStats.map(function (s) { return s.totalHours; })) : 0;

    return {
      dayReports: dayReports,
      staffStats: staffStats,
      violations: violations,
      fairnessSummary: {
        staffCount: parsedData.staff.length,
        dateCount: dates.length,
        minShifts: minShifts,
        maxShifts: maxShifts,
        shiftSpread: maxShifts - minShifts,
        avgShifts: avgShifts,
        minHours: minHours,
        maxHours: maxHours,
        hourSpread: Math.round((maxHours - minHours) * 100) / 100,
        totalAssignedSlots: totalAssignedSlots,
        fullCoverageSlots: fullCoverageSlots,
        understaffedDays: understaffedDays,
        fullDays: dates.length - understaffedDays
      }
    };
  }

  function generateSchedule(parsedData, rawConfig) {
    var validation = validateConfig(rawConfig);
    if (!validation.ok) {
      return {
        ok: false,
        errors: validation.errors,
        warnings: validation.warnings
      };
    }
    var normCfg = validation.normalized;
    var built = buildCandidateMatrix(parsedData, normCfg);
    var matrix = built.matrix;
    var eligibleDaysByStaff = built.eligibleDaysByStaff;
    var scheduleByDate = createEmptySchedule(parsedData.dates);
    var trackers = computeStaffTrackers(parsedData.staff, scheduleByDate);

    // 依候選人稀缺度排序每個 (日期, 班別)：越容易缺人的班越先搶位，確保人力最大化
    var slotQueue = [];
    parsedData.dates.forEach(function (dateIso) {
      ['early', 'late'].forEach(function (shiftId) {
        var cands = matrix[dateIso][shiftId];
        var candIds = Object.keys(cands);
        var fullCount = candIds.filter(function (id) { return cands[id].isFull; }).length;
        slotQueue.push({
          dateIso: dateIso,
          shiftId: shiftId,
          fullCount: fullCount,
          totalCount: candIds.length
        });
      });
    });

    slotQueue.sort(function (a, b) {
      if (a.fullCount !== b.fullCount) {
        return a.fullCount - b.fullCount;
      }
      if (a.totalCount !== b.totalCount) {
        return a.totalCount - b.totalCount;
      }
      if (a.dateIso !== b.dateIso) {
        return a.dateIso < b.dateIso ? -1 : 1;
      }
      return a.shiftId === 'early' ? -1 : 1;
    });

    // 階段一：人力最大化＋公平＋嚴格勞基法初排
    slotQueue.forEach(function (slot) {
      var winStart = slot.shiftId === 'early' ? normCfg.earlyStart : normCfg.lateStart;
      var winEnd = slot.shiftId === 'early' ? normCfg.earlyEnd : normCfg.lateEnd;

      for (var seat = 0; seat < normCfg.maxPerShift; seat += 1) {
        var candidates = [];
        for (var i = 0; i < parsedData.staff.length; i += 1) {
          var st = parsedData.staff[i];
          var tr = trackers[st.id];
          var cand = matrix[slot.dateIso][slot.shiftId][st.id];
          if (!cand) {
            continue;
          }
          var law = checkLaborLawAllowed(tr, slot.dateIso, cand.start, cand.end, normCfg, null);
          if (!law.ok) {
            continue;
          }
          candidates.push({
            staff: st,
            cand: cand,
            days: tr.days,
            minutes: tr.minutes,
            eligibleDays: eligibleDaysByStaff[st.id] || 0,
            isFull: cand.isFull,
            duration: cand.duration,
            streakIfAssigned: law.streakIfAssigned,
            consecutivePenalty: getConsecutivePenalty(tr, slot.dateIso, slot.shiftId),
            orderIndex: i
          });
        }

        if (candidates.length === 0) {
          break;
        }

        candidates.sort(compareCandidatesMaximizeCoverageThenFair);
        var picked = candidates[0];
        var newAsgn = {
          staffId: picked.staff.id,
          start: picked.cand.start,
          end: picked.cand.end,
          seatIndex: seat,
          isFull: picked.cand.isFull,
          isPaired: false,
          manual: false
        };
        scheduleByDate[slot.dateIso][slot.shiftId].push(newAsgn);
        addAssignmentToTracker(trackers[picked.staff.id], slot.dateIso, slot.shiftId, picked.cand.start, picked.cand.end);

        if (!picked.cand.isFull) {
          tryFillGapInSeat(
            parsedData.staff,
            slot.dateIso,
            slot.shiftId,
            seat,
            newAsgn,
            winStart,
            winEnd,
            normCfg,
            trackers,
            eligibleDaysByStaff,
            scheduleByDate
          );
        }
      }
    });

    // 階段二：缺人搶救（移轉可替換人員去補滿缺人班次，確保人力最大化）
    rescueUnderstaffedSlots(parsedData, normCfg, matrix, scheduleByDate);

    // 階段三：不減損人力覆蓋與勞基法合規下的公平再平衡
    rebalanceFairness(parsedData, normCfg, scheduleByDate);

    // 階段四：完整逐分鐘＋跨日勞基法稽核
    var audit = auditSchedule(scheduleByDate, parsedData, normCfg);

    return {
      ok: true,
      warnings: validation.warnings,
      config: normCfg,
      scheduleByDate: scheduleByDate,
      dayReports: audit.dayReports,
      staffStats: audit.staffStats,
      violations: audit.violations,
      fairnessSummary: audit.fairnessSummary
    };
  }

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    validateConfig: validateConfig,
    generateSchedule: generateSchedule,
    auditSchedule: auditSchedule,
    findBestCandidateInterval: findBestCandidateInterval
  };
}));
