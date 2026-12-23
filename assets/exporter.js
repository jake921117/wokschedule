/* 本機公平排班小工具 — 報表匯出模組
   產出 UTF-8 含 BOM 的 CSV 檔案供 Excel 正確開啟，並防範試算表公式執行風險。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./parser.js'));
  } else {
    root.ShiftExporter = factory(root.ShiftParser);
  }
}(typeof self !== 'undefined' ? self : this, function (Parser) {
  'use strict';

  function sanitizeCsvCell(value) {
    var str = value === null || value === undefined ? '' : String(value);
    // 防範試算表公式自動執行：開頭為 = + - @ 或 Tab、換行時加上單引號
    if (/^[=+\-@\t\r\n]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function toCsvLines(rows) {
    return '\uFEFF' + rows.map(function (row) {
      return row.map(sanitizeCsvCell).join(',');
    }).join('\r\n');
  }

  function formatAssignmentsText(list, staffById, maskNames) {
    if (!list || list.length === 0) {
      return '無人排班';
    }
    return list.map(function (item) {
      var st = staffById[item.staffId];
      var displayName = st ? (maskNames ? st.maskedName : st.name) : item.staffId;
      var suffix = item.manual ? '（人工微調）' : '';
      return displayName + ' ' + Parser.formatMinutes(item.start) + '-' + Parser.formatMinutes(item.end) + suffix;
    }).join('；');
  }

  function formatUnderstaffedText(segments) {
    if (!segments || segments.length === 0) {
      return '無';
    }
    return segments.map(function (seg) {
      return Parser.formatMinutes(seg.start) + '-' + Parser.formatMinutes(seg.end) + '（僅 ' + seg.count + ' 人）';
    }).join('；');
  }

  function buildScheduleCsv(result, parsedData, options) {
    var opts = options || {};
    var maskNames = opts.maskNames !== false;
    var staffById = {};
    parsedData.staff.forEach(function (st) {
      staffById[st.id] = st;
    });

    var cfg = result.config;
    var earlyLabel = '早班（' + Parser.formatMinutes(cfg.earlyStart) + '-' + Parser.formatMinutes(cfg.earlyEnd) + '）';
    var lateLabel = '晚班（' + Parser.formatMinutes(cfg.lateStart) + '-' + Parser.formatMinutes(cfg.lateEnd) + '）';
    var overlapLabel = cfg.overlapMinutes > 0
      ? '交接重疊人數（' + Parser.formatMinutes(cfg.overlapStart) + '-' + Parser.formatMinutes(cfg.overlapEnd) + '）'
      : '交接重疊人數';

    var rows = [];
    rows.push(['一、每日建議排班表（初排草稿，請人工確認後使用）']);
    rows.push(['日期', '星期', earlyLabel, overlapLabel, lateLabel, '當日狀態', '人力不足時段']);

    result.dayReports.forEach(function (day) {
      rows.push([
        day.date,
        '星期' + day.weekday,
        formatAssignmentsText(day.early, staffById, maskNames),
        String(day.maxOverlapCount) + ' 人',
        formatAssignmentsText(day.late, staffById, maskNames),
        day.status,
        formatUnderstaffedText(day.understaffedSegments)
      ]);
    });

    rows.push([]);
    rows.push(['二、人員公平性與勞基法合規統計表']);
    rows.push(['人員', '總班次數（天）', '早班次數', '晚班次數', '總工時（小時）', '最高連續上班（天）', '單週最高工時（小時）', '可排天數', '分配比例（%）']);

    result.staffStats.forEach(function (st) {
      rows.push([
        maskNames ? st.maskedName : st.name,
        String(st.shiftsCount),
        String(st.earlyCount),
        String(st.lateCount),
        String(st.totalHours),
        String(st.maxConsecutiveDays || 0),
        String(st.maxWeeklyHours || 0),
        String(st.availableDaysCount),
        String(st.utilizationPct) + '%'
      ]);
    });

    return toCsvLines(rows);
  }

  function buildIssuesCsv(issues) {
    var rows = [['輸入列號', '問題說明與建議處理方式']];
    (issues || []).forEach(function (item) {
      rows.push(['第 ' + item.lineNo + ' 列', item.reason]);
    });
    return toCsvLines(rows);
  }

  function buildExportFilename(baseLabel) {
    var now = new Date();
    var rocYear = now.getFullYear() - 1911;
    var stamp = String(rocYear) +
      String(now.getMonth() + 1).padStart(2, '0') +
      String(now.getDate()).padStart(2, '0');
    return baseLabel + '_整理後_' + stamp + '.csv';
  }

  return {
    sanitizeCsvCell: sanitizeCsvCell,
    buildScheduleCsv: buildScheduleCsv,
    buildIssuesCsv: buildIssuesCsv,
    buildExportFilename: buildExportFilename
  };
}));
