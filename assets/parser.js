/* 本機公平排班小工具 — 輸入資料解析模組
   支援文字貼上與 CSV 匯入，完全於本機瀏覽器執行，不連網路。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ShiftParser = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FULLWIDTH_MAP = {
    '０': '0', '１': '1', '２': '2', '３': '3', '４': '4',
    '５': '5', '６': '6', '７': '7', '８': '8', '９': '9',
    '：': ':', '－': '-', '—': '-', '–': '-', '～': '~',
    '／': '/', '，': ',', '、': ',', '；': ';', '　': ' '
  };

  function normalizeText(input) {
    if (typeof input !== 'string') {
      return '';
    }
    var out = '';
    for (var i = 0; i < input.length; i += 1) {
      var ch = input.charAt(i);
      out += Object.prototype.hasOwnProperty.call(FULLWIDTH_MAP, ch) ? FULLWIDTH_MAP[ch] : ch;
    }
    return out;
  }

  function normalizePersonKey(name) {
    return normalizeText(name)
      .replace(/\s+/g, '')
      .replace(/台/g, '臺')
      .toUpperCase();
  }

  function cleanPersonName(name) {
    return normalizeText(name).trim().replace(/^[:：\-]+|[:：\-]+$/g, '').trim();
  }

  function maskStaffName(name) {
    var trimmed = cleanPersonName(name);
    if (!trimmed) {
      return '';
    }
    // 若為純代號（例如 A、B、01、人員A、人員01、代號1、Staff1），保留原樣方便判讀
    if (/^[A-Za-z0-9_-]{1,8}$/.test(trimmed)) {
      return trimmed;
    }
    if (/^(人員|代號|同仁|員工|志工|班別)\s*[A-Za-z0-9甲乙丙丁戊己庚辛壬癸_-]{1,6}$/.test(trimmed)) {
      return trimmed;
    }
    var chars = Array.from(trimmed);
    if (chars.length === 1) {
      return chars[0];
    }
    if (chars.length === 2) {
      return chars[0] + '○';
    }
    if (chars.length === 3) {
      return chars[0] + '○' + chars[2];
    }
    return chars[0] + '○'.repeat(Math.min(chars.length - 2, 3)) + chars[chars.length - 1];
  }

  function parseTimeToMinutes(raw) {
    var s = normalizeText(String(raw || '')).trim();
    if (!s) {
      return null;
    }
    var hour;
    var minute;
    var colonMatch = s.match(/^(\d{1,2}):(\d{2})$/);
    if (colonMatch) {
      hour = parseInt(colonMatch[1], 10);
      minute = parseInt(colonMatch[2], 10);
    } else if (/^\d{3,4}$/.test(s)) {
      if (s.length === 3) {
        hour = parseInt(s.slice(0, 1), 10);
        minute = parseInt(s.slice(1, 3), 10);
      } else {
        hour = parseInt(s.slice(0, 2), 10);
        minute = parseInt(s.slice(2, 4), 10);
      }
    } else {
      return null;
    }
    if (minute < 0 || minute > 59) {
      return null;
    }
    if (hour < 0 || hour > 24 || (hour === 24 && minute > 0)) {
      return null;
    }
    return hour * 60 + minute;
  }

  function formatMinutes(totalMinutes) {
    var m = Math.max(0, Math.round(totalMinutes));
    var hh = Math.floor(m / 60);
    var mm = m % 60;
    return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  }

  function isValidCalendarDate(year, month, day) {
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return false;
    }
    var d = new Date(year, month - 1, day);
    return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
  }

  function parseDateToken(raw, defaultYear) {
    var s = normalizeText(String(raw || '')).trim();
    if (!s) {
      return null;
    }
    var year = defaultYear || new Date().getFullYear();
    var month;
    var day;

    var mFull = s.match(/^(\d{2,4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    var mShort = s.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
    var mZh = s.match(/^(?:(\d{2,4})年)?(\d{1,2})月(\d{1,2})日?$/);

    if (mFull) {
      var parsedYear = parseInt(mFull[1], 10);
      year = parsedYear < 200 ? parsedYear + 1911 : parsedYear;
      month = parseInt(mFull[2], 10);
      day = parseInt(mFull[3], 10);
    } else if (mShort) {
      month = parseInt(mShort[1], 10);
      day = parseInt(mShort[2], 10);
    } else if (mZh) {
      if (mZh[1]) {
        var zhYear = parseInt(mZh[1], 10);
        year = zhYear < 200 ? zhYear + 1911 : zhYear;
      }
      month = parseInt(mZh[2], 10);
      day = parseInt(mZh[3], 10);
    } else {
      return null;
    }

    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }

    return {
      iso: String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'),
      label: month + '/' + day,
      year: year,
      month: month,
      day: day
    };
  }

  function getWeekdayLabel(isoDate) {
    var parts = isoDate.split('-');
    var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    var names = ['日', '一', '二', '三', '四', '五', '六'];
    return names[d.getDay()];
  }

  function mergeIntervals(intervals) {
    if (!intervals || intervals.length === 0) {
      return { merged: [], duplicateCount: 0 };
    }
    var sorted = intervals.slice().sort(function (a, b) {
      return a.start - b.start || a.end - b.end;
    });
    var merged = [{ start: sorted[0].start, end: sorted[0].end }];
    var duplicateCount = 0;
    for (var i = 1; i < sorted.length; i += 1) {
      var curr = sorted[i];
      var last = merged[merged.length - 1];
      if (curr.start <= last.end) {
        if (curr.end > last.end) {
          last.end = curr.end;
        }
        duplicateCount += 1;
      } else {
        merged.push({ start: curr.start, end: curr.end });
      }
    }
    return { merged: merged, duplicateCount: duplicateCount };
  }

  function isDateStart(token) {
    return /^(\d{2,4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-]\d{1,2}|(?:\d{2,4}年)?\d{1,2}月\d{1,2}日?)$/.test(token);
  }

  var OFF_KEYWORD_RE = /^(休|休假|排休|公休|請假|不排|不能|不可|不行|沒空|無|off|x)$/i;

  function splitPersonAndPayload(normalizedLine) {
    // 優先檢查「姓名：時段內容」格式（避免把時間裡的 15:00 冒號誤判為姓名分隔符）
    var colonIdx = normalizedLine.indexOf(':');
    if (colonIdx > 0) {
      var leftPart = normalizedLine.slice(0, colonIdx).trim();
      var rightPart = normalizedLine.slice(colonIdx + 1).trim();
      // 若左側不含日期或純時間開頭，視為「姓名: 時段」
      if (leftPart && !/\d{1,2}[\/\-]\d{1,2}/.test(leftPart) && !/^\d{1,2}$/.test(leftPart)) {
        return { person: leftPart, payload: rightPart };
      }
    }

    // 檢查「姓名 1/5 1500-2200...」或「姓名 1/3休...」格式：尋找第一個日期記號位置
    var dateMatch = normalizedLine.match(/(?:^|\s)(\d{2,4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-]\d{1,2}|(?:\d{2,4}年)?\d{1,2}月\d{1,2}日?)(?=\s|$|,|;|休|排|公|請|不|沒|無|全|整|皆|off|x)/i);
    if (dateMatch && typeof dateMatch.index === 'number') {
      var idx = dateMatch.index;
      var before = normalizedLine.slice(0, idx).trim();
      var fromDate = normalizedLine.slice(idx).trim();
      if (before) {
        return { person: before, payload: fromDate };
      }
      return { person: null, payload: fromDate };
    }

    return { person: normalizedLine.trim(), payload: '' };
  }

  function splitPayloadIntoSegments(payload) {
    // 先以逗號、分號切分；若同一段內以空白隔開多個日期（如 "1/3休 1/4 1500-2200"），再依日期邊界切開
    var rawParts = payload.split(/[,;]+/);
    var result = [];
    for (var i = 0; i < rawParts.length; i += 1) {
      var part = rawParts[i].trim();
      if (!part) {
        continue;
      }
      var subParts = part.split(/\s+(?=(?:\d{2,4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-]\d{1,2}|(?:\d{2,4}年)?\d{1,2}月\d{1,2}日?)(?:\s|$|休|排|公|請|不|沒|無|全|整|皆|off|x))/i);
      for (var j = 0; j < subParts.length; j += 1) {
        var sp = subParts[j].trim();
        if (sp) {
          result.push(sp);
        }
      }
    }
    return result;
  }

  function parseDateSegment(segment, defaultYear, openMin, closeMin, lastDateObj) {
    var s = segment.trim();
    if (!s) {
      return { ok: true, empty: true };
    }

    // 先嘗試抓開頭的日期
    var dateMatch = s.match(/^(\d{2,4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-]\d{1,2}|(?:\d{2,4}年)?\d{1,2}月\d{1,2}日?)\s*(.*)$/);
    var dateObj = null;
    var rest = s;

    if (dateMatch) {
      dateObj = parseDateToken(dateMatch[1], defaultYear);
      if (!dateObj) {
        return { ok: false, reason: '日期「' + dateMatch[1] + '」不存在或格式錯誤，請確認月份與日期。' };
      }
      rest = dateMatch[2].trim();
    } else if (lastDateObj) {
      dateObj = lastDateObj;
    } else {
      return { ok: false, reason: '找不到日期，請以「月/日 開始-結束」或「月/日休」填寫，例如 1/5 1500-2200 或 1/3休。' };
    }

    // 沒寫時間（例如 1/3）或寫「休／休假／排休／不排」（例如 1/3休），一律視為休假
    if (!rest || OFF_KEYWORD_RE.test(rest)) {
      return {
        ok: true,
        isOff: true,
        dateObj: dateObj,
        intervals: []
      };
    }

    if (/^(全天|整天|皆可|全日|任意排)$/.test(rest)) {
      return {
        ok: true,
        isOff: false,
        dateObj: dateObj,
        intervals: [{ start: openMin, end: closeMin }]
      };
    }

    // 支援單日多個時段以空白或「及」「與」分隔，例如 "1030-1400 1700-2200"
    var timeTokens = rest.split(/\s+|及|與/).filter(Boolean);
    var intervals = [];
    for (var i = 0; i < timeTokens.length; i += 1) {
      var tok = timeTokens[i].trim();
      if (!tok) {
        continue;
      }
      if (/^(全天|整天|皆可|全日|任意排)$/.test(tok)) {
        intervals.push({ start: openMin, end: closeMin });
        continue;
      }
      var rangeMatch = tok.match(/^(\d{1,2}:?\d{2}|\d{3,4})\s*(?:-|~|至|到)\s*(\d{1,2}:?\d{2}|\d{3,4})$/);
      if (!rangeMatch) {
        return { ok: false, reason: '日期 ' + dateObj.label + ' 的時間格式無法辨識，請改為 1500-2200、全天，或直接寫 1/3休。' };
      }
      var startMin = parseTimeToMinutes(rangeMatch[1]);
      var endMin = parseTimeToMinutes(rangeMatch[2]);
      if (startMin === null || endMin === null) {
        return { ok: false, reason: '日期 ' + dateObj.label + ' 的時間數值超出 00:00 至 24:00 範圍。' };
      }
      if (endMin <= startMin) {
        return { ok: false, reason: '日期 ' + dateObj.label + ' 的結束時間早於或等於開始時間，已略過。' };
      }
      intervals.push({ start: startMin, end: endMin });
    }

    if (intervals.length === 0) {
      return { ok: false, reason: '日期 ' + dateObj.label + ' 未提供有效時間區間。' };
    }

    return { ok: true, isOff: false, dateObj: dateObj, intervals: intervals };
  }

  function parseAvailabilityText(rawText, options) {
    var opts = options || {};
    var defaultYear = opts.defaultYear || new Date().getFullYear();
    var openMin = typeof opts.openMin === 'number' ? opts.openMin : 630;
    var closeMin = typeof opts.closeMin === 'number' ? opts.closeMin : 1320;

    var lines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    var staffMap = {};
    var staffOrder = [];
    var issues = [];
    var currentPersonKey = null;
    var rawEntryCount = 0;
    var validEntryCount = 0;
    var skippedLineCount = 0;

    function ensurePerson(rawName) {
      var cleaned = cleanPersonName(rawName);
      if (!cleaned) {
        return null;
      }
      var key = normalizePersonKey(cleaned);
      if (!Object.prototype.hasOwnProperty.call(staffMap, key)) {
        staffMap[key] = {
          id: 'S' + String(staffOrder.length + 1).padStart(2, '0'),
          key: key,
          name: cleaned,
          availability: {},
          offDates: {}
        };
        staffOrder.push(key);
      }
      return key;
    }

    for (var i = 0; i < lines.length; i += 1) {
      var lineNo = i + 1;
      var line = normalizeText(lines[i]).trim();
      if (!line) {
        continue;
      }

      var split = splitPersonAndPayload(line);
      if (split.person && !split.payload) {
        // 單獨一行作為人員名稱（區塊模式）
        currentPersonKey = ensurePerson(split.person);
        continue;
      }

      var targetKey = currentPersonKey;
      if (split.person) {
        targetKey = ensurePerson(split.person);
        currentPersonKey = targetKey;
      }

      if (!targetKey) {
        skippedLineCount += 1;
        issues.push({
          lineNo: lineNo,
          reason: '此列缺少人員名稱或代號，請在時段前面加上人員名稱（例如：人員A：1/5 1500-2200）。'
        });
        continue;
      }

      var segments = splitPayloadIntoSegments(split.payload);
      var lastDateObj = null;
      var lineHadError = false;

      for (var s = 0; s < segments.length; s += 1) {
        var seg = segments[s].trim();
        if (!seg) {
          continue;
        }
        rawEntryCount += 1;
        var parsedSeg = parseDateSegment(seg, defaultYear, openMin, closeMin, lastDateObj);
        if (!parsedSeg.ok) {
          lineHadError = true;
          issues.push({
            lineNo: lineNo,
            reason: parsedSeg.reason
          });
          continue;
        }
        if (parsedSeg.empty) {
          continue;
        }
        lastDateObj = parsedSeg.dateObj;
        var dateIso = parsedSeg.dateObj.iso;
        var staff = staffMap[targetKey];
        if (parsedSeg.isOff) {
          staff.offDates[dateIso] = true;
          validEntryCount += 1;
          continue;
        }
        if (!staff.availability[dateIso]) {
          staff.availability[dateIso] = [];
        }
        for (var k = 0; k < parsedSeg.intervals.length; k += 1) {
          staff.availability[dateIso].push(parsedSeg.intervals[k]);
          validEntryCount += 1;
        }
      }

      if (lineHadError) {
        skippedLineCount += 1;
      }
    }

    return finalizeParsedData(staffOrder, staffMap, issues, {
      rawEntryCount: rawEntryCount,
      validEntryCount: validEntryCount,
      skippedLineCount: skippedLineCount,
      openMin: openMin,
      closeMin: closeMin
    });
  }

  function parseCsvRows(csvText) {
    var text = String(csvText || '');
    if (text.charCodeAt(0) === 0xFEFF) {
      text = text.slice(1);
    }
    var rows = [];
    var row = [];
    var cell = '';
    var inQuotes = false;

    for (var i = 0; i < text.length; i += 1) {
      var ch = text.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (i + 1 < text.length && text.charAt(i + 1) === '"') {
            cell += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r') {
          if (i + 1 < text.length && text.charAt(i + 1) === '\n') {
            i += 1;
          }
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else if (ch === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  function parseCsvAvailability(csvText, options) {
    var opts = options || {};
    var defaultYear = opts.defaultYear || new Date().getFullYear();
    var openMin = typeof opts.openMin === 'number' ? opts.openMin : 630;
    var closeMin = typeof opts.closeMin === 'number' ? opts.closeMin : 1320;

    var rows = parseCsvRows(csvText);
    var lines = [];
    var startIndex = 0;

    if (rows.length > 0) {
      var firstJoined = normalizeText(rows[0].join(' '));
      if (/人員|姓名|代號|日期|可排|開始|結束/.test(firstJoined)) {
        startIndex = 1;
      }
    }

    for (var i = startIndex; i < rows.length; i += 1) {
      var cols = rows[i].map(function (c) {
        return normalizeText(c).trim();
      });
      var nonEmpty = cols.some(function (c) { return c.length > 0; });
      if (!nonEmpty) {
        continue;
      }
      if (cols.length >= 4 && cols[0] && cols[1] && cols[2] && cols[3]) {
        lines.push(cols[0] + ': ' + cols[1] + ' ' + cols[2] + '-' + cols[3]);
      } else if (cols.length >= 3 && cols[0] && cols[1] && cols[2]) {
        lines.push(cols[0] + ': ' + cols[1] + ' ' + cols[2]);
      } else if (cols.length >= 2 && cols[0] && cols[1]) {
        lines.push(cols[0] + ': ' + cols[1]);
      } else if (cols[0]) {
        lines.push(cols[0]);
      }
    }

    return parseAvailabilityText(lines.join('\n'), {
      defaultYear: defaultYear,
      openMin: openMin,
      closeMin: closeMin
    });
  }

  function finalizeParsedData(staffOrder, staffMap, issues, counts) {
    var staffList = [];
    var dateSet = {};
    var duplicateMergedCount = 0;
    var totalMergedSlots = 0;
    var openMin = typeof counts.openMin === 'number' ? counts.openMin : 630;
    var closeMin = typeof counts.closeMin === 'number' ? counts.closeMin : 1320;

    // 第一輪：先蒐集所有出現過的日期（含可排日期與休假日期），並排除被標為休假的日期
    for (var i = 0; i < staffOrder.length; i += 1) {
      var staff = staffMap[staffOrder[i]];
      var offMap = staff.offDates || {};
      Object.keys(offMap).forEach(function (isoOff) {
        dateSet[isoOff] = true;
        delete staff.availability[isoOff];
      });
      var availDates = Object.keys(staff.availability).sort();
      var mergedAvailability = {};

      for (var d = 0; d < availDates.length; d += 1) {
        var iso = availDates[d];
        var mergedRes = mergeIntervals(staff.availability[iso]);
        mergedAvailability[iso] = mergedRes.merged;
        duplicateMergedCount += mergedRes.duplicateCount;
        totalMergedSlots += mergedRes.merged.length;
        dateSet[iso] = true;
      }

      staffList.push({
        id: staff.id,
        key: staff.key,
        name: staff.name,
        maskedName: maskStaffName(staff.name),
        availability: mergedAvailability,
        availableDates: availDates,
        offDates: Object.keys(offMap).sort()
      });
    }

    var dates = Object.keys(dateSet).sort();

    // 第二輪：若某人「只填休假日期、未填任何可排時間」，自動視為「除休假日外，其餘所有排班日皆整天可排」
    staffList.forEach(function (st) {
      if (st.availableDates.length === 0 && st.offDates.length > 0 && dates.length > 0) {
        var offSet = {};
        st.offDates.forEach(function (iso) { offSet[iso] = true; });
        dates.forEach(function (iso) {
          if (!offSet[iso]) {
            st.availability[iso] = [{ start: openMin, end: closeMin }];
            st.availableDates.push(iso);
            totalMergedSlots += 1;
          }
        });
      }
    });

    return {
      staff: staffList,
      dates: dates,
      issues: issues,
      summary: {
        staffCount: staffList.length,
        dateCount: dates.length,
        rawEntryCount: counts.rawEntryCount,
        validEntryCount: counts.validEntryCount,
        mergedSlotCount: totalMergedSlots,
        duplicateMergedCount: duplicateMergedCount,
        issueCount: issues.length
      }
    };
  }

  return {
    normalizeText: normalizeText,
    normalizePersonKey: normalizePersonKey,
    maskStaffName: maskStaffName,
    parseTimeToMinutes: parseTimeToMinutes,
    formatMinutes: formatMinutes,
    parseDateToken: parseDateToken,
    getWeekdayLabel: getWeekdayLabel,
    mergeIntervals: mergeIntervals,
    parseAvailabilityText: parseAvailabilityText,
    parseCsvAvailability: parseCsvAvailability
  };
}));
