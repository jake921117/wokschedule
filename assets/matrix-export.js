/* 排班小幫手 — 月班表總覽圖片（Canvas PNG）與原生 Excel 矩陣班表（.xlsx）匯出模組
   完全零外部套件，於瀏覽器直接產生高解析度班表圖片與含色彩框線之 .xlsx 檔案。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./parser.js'));
  } else {
    root.ShiftMatrixExport = factory(root.ShiftParser);
  }
}(typeof self !== 'undefined' ? self : this, function (Parser) {
  'use strict';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatShortTime(mins) {
    var hh = Math.floor(mins / 60);
    var mm = mins % 60;
    return mm === 0 ? String(hh) : (String(hh) + ':' + pad2(mm));
  }

  // 建立橫向矩陣資料（若所有排班日落在同一個月份，自動展開該月 1 至月底 28~31 日）
  function buildMatrixModel(scheduleResult, parsedData, customTitle) {
    var cfg = scheduleResult.config;
    var dayReports = scheduleResult.dayReports || [];
    var staffList = (parsedData && parsedData.staff) ? parsedData.staff : [];
    var statsById = {};
    (scheduleResult.staffStats || []).forEach(function (st) {
      statsById[st.staffId] = st;
    });

    var reportByDate = {};
    dayReports.forEach(function (d) {
      reportByDate[d.date] = d;
    });

    var columns = [];
    var singleMonthTitle = '';

    if (dayReports.length > 0) {
      var firstYm = dayReports[0].date.slice(0, 7);
      var sameMonth = dayReports.every(function (d) { return d.date.slice(0, 7) === firstYm; });
      if (sameMonth) {
        var yr = parseInt(firstYm.slice(0, 4), 10);
        var mo = parseInt(firstYm.slice(5, 7), 10);
        var daysInMonth = new Date(yr, mo, 0).getDate();
        singleMonthTitle = yr + '/' + mo + '月班表';
        for (var dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
          var iso = yr + '-' + pad2(mo) + '-' + pad2(dayNum);
          var wd = Parser.getWeekdayLabel(iso);
          columns.push({
            iso: iso,
            dayLabel: String(dayNum),
            weekday: wd,
            isHighlightDay: wd === '五' || wd === '六'
          });
        }
      } else {
        dayReports.forEach(function (d) {
          columns.push({
            iso: d.date,
            dayLabel: d.label,
            weekday: d.weekday,
            isHighlightDay: d.weekday === '五' || d.weekday === '六'
          });
        });
      }
    }

    var title = (customTitle && customTitle.trim()) ? customTitle.trim() : (singleMonthTitle || '排班總表');
    if (singleMonthTitle && customTitle && customTitle.trim() === '本月排班表') {
      title = singleMonthTitle;
    }

    var rows = staffList.map(function (st) {
      var offSet = {};
      (st.offDates || []).forEach(function (iso) { offSet[iso] = true; });
      var stStat = statsById[st.id] || { shiftsCount: 0, totalHours: 0, maxConsecutiveDays: 0 };

      var cells = columns.map(function (col) {
        var rep = reportByDate[col.iso];
        var earlyHit = null;
        var lateHit = null;
        if (rep) {
          for (var i = 0; i < rep.early.length; i += 1) {
            if (rep.early[i].staffId === st.id) {
              earlyHit = rep.early[i];
              break;
            }
          }
          for (var j = 0; j < rep.late.length; j += 1) {
            if (rep.late[j].staffId === st.id) {
              lateHit = rep.late[j];
              break;
            }
          }
        }

        if (earlyHit && lateHit) {
          return { text: '全', kind: 'full' };
        }
        var hit = earlyHit || lateHit;
        if (hit) {
          var isFullBusiness = hit.start <= cfg.openMin && hit.end >= cfg.closeMin;
          if (isFullBusiness) {
            return { text: '全', kind: 'full' };
          }
          if (earlyHit && hit.start === cfg.earlyStart && hit.end === cfg.earlyEnd) {
            return { text: '早', kind: 'early' };
          }
          if (lateHit && hit.start === cfg.lateStart && hit.end === cfg.lateEnd) {
            return { text: '晚', kind: 'late' };
          }
          return { text: formatShortTime(hit.start) + '-' + formatShortTime(hit.end), kind: 'partial' };
        }

        if (offSet[col.iso]) {
          return { text: '休', kind: 'off_req' };
        }
        return { text: '休', kind: 'off' };
      });

      return {
        name: st.name,
        cells: cells,
        shiftsCount: stStat.shiftsCount,
        totalHours: stStat.totalHours,
        maxConsecutiveDays: stStat.maxConsecutiveDays || 0
      };
    });

    var footNote =
      '（早班 ' + Parser.formatMinutes(cfg.earlyStart) + '-' + Parser.formatMinutes(cfg.earlyEnd) +
      '｜晚班 ' + Parser.formatMinutes(cfg.lateStart) + '-' + Parser.formatMinutes(cfg.lateEnd) +
      '｜交接重疊 ' + Parser.formatMinutes(cfg.overlapStart) + '-' + Parser.formatMinutes(cfg.overlapEnd) +
      '｜黃底「休」為指定排休｜最多連上 ' + cfg.maxConsecutiveDays + ' 天）';

    return {
      title: title,
      columns: columns,
      rows: rows,
      footNote: footNote
    };
  }

  // ==================== 1. 繪製高解析度 Canvas 月班表圖片 ====================
  function renderMatrixCanvas(canvas, scheduleResult, parsedData, customTitle) {
    var model = buildMatrixModel(scheduleResult, parsedData, customTitle);
    var colCount = model.columns.length;
    if (colCount === 0 || model.rows.length === 0) {
      return null;
    }

    var nameColW = 92;
    var dayColW = colCount > 20 ? 44 : 56;
    var sumColW = 54;
    var rowH = 34;
    var titleH = 42;
    var footH = 32;
    var pad = 16;

    var tableW = nameColW + colCount * dayColW + sumColW * 2;
    var totalW = tableW + pad * 2;
    var totalH = titleH + rowH * (2 + model.rows.length) + footH + pad * 2;

    var scale = 2;
    canvas.width = totalW * scale;
    canvas.height = totalH * scale;

    var ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);

    // 整體白底
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, totalW, totalH);

    var fontMain = '"Microsoft JhengHei", "PingFang TC", "Noto Sans TC", sans-serif';
    var x0 = pad;
    var y0 = pad;

    function drawCell(x, y, w, h, fill, text, textColor, fontSpec, align) {
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
      }
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);

      if (text !== undefined && text !== null && text !== '') {
        ctx.fillStyle = textColor || '#111827';
        ctx.font = fontSpec || ('600 14px ' + fontMain);
        ctx.textAlign = align || 'center';
        ctx.textBaseline = 'middle';
        var tx = align === 'left' ? x + 8 : x + w / 2;
        ctx.fillText(String(text), tx, y + h / 2 + 0.5, w - 6);
      }
    }

    // 標題列（暖橘底，同範例圖）
    drawCell(x0, y0, tableW, titleH, '#D9A77A', model.title, '#111827', '700 18px ' + fontMain, 'center');

    // 日期列
    var yDate = y0 + titleH;
    drawCell(x0, yDate, nameColW, rowH, '#F8FAFC', '姓名', '#111827', '700 13px ' + fontMain);
    for (var c = 0; c < colCount; c += 1) {
      drawCell(x0 + nameColW + c * dayColW, yDate, dayColW, rowH, '#FFFFFF', model.columns[c].dayLabel, '#111827', '600 14px ' + fontMain);
    }
    var xSum = x0 + nameColW + colCount * dayColW;
    drawCell(xSum, yDate, sumColW, rowH, '#F8FAFC', '天數', '#111827', '700 13px ' + fontMain);
    drawCell(xSum + sumColW, yDate, sumColW, rowH, '#F8FAFC', '工時', '#111827', '700 13px ' + fontMain);

    // 星期列（週五、週六淺藍底 #D9E2F3，同範例圖）
    var yWk = yDate + rowH;
    drawCell(x0, yWk, nameColW, rowH, '#F8FAFC', '星期', '#475569', '600 13px ' + fontMain);
    for (var c2 = 0; c2 < colCount; c2 += 1) {
      var col = model.columns[c2];
      drawCell(
        x0 + nameColW + c2 * dayColW,
        yWk,
        dayColW,
        rowH,
        col.isHighlightDay ? '#D9E2F3' : '#FFFFFF',
        col.weekday,
        '#111827',
        '600 14px ' + fontMain
      );
    }
    drawCell(xSum, yWk, sumColW, rowH, '#F8FAFC', '', '#475569', '600 12px ' + fontMain);
    drawCell(xSum + sumColW, yWk, sumColW, rowH, '#F8FAFC', '', '#475569', '600 12px ' + fontMain);

    // 各人員列
    var yRow = yWk + rowH;
    for (var r = 0; r < model.rows.length; r += 1) {
      var row = model.rows[r];
      drawCell(x0, yRow, nameColW, rowH, '#FFFFFF', row.name, '#111827', '700 14px ' + fontMain);
      for (var c3 = 0; c3 < colCount; c3 += 1) {
        var cell = row.cells[c3];
        var fill = '#FFFFFF';
        var color = '#111827';
        var font = '600 14px ' + fontMain;

        if (cell.kind === 'off') {
          color = '#C00000';
          font = '700 14px ' + fontMain;
        } else if (cell.kind === 'off_req') {
          fill = '#FFE699';
          color = '#C00000';
          font = '700 14px ' + fontMain;
        } else if (cell.kind === 'partial') {
          color = '#1D4ED8';
          font = '700 11px ' + fontMain;
        }
        drawCell(x0 + nameColW + c3 * dayColW, yRow, dayColW, rowH, fill, cell.text, color, font);
      }
      drawCell(xSum, yRow, sumColW, rowH, '#F8FAFC', String(row.shiftsCount), '#111827', '700 13px ' + fontMain);
      drawCell(xSum + sumColW, yRow, sumColW, rowH, '#F8FAFC', String(row.totalHours), '#111827', '600 13px ' + fontMain);
      yRow += rowH;
    }

    // 底部說明列
    drawCell(x0, yRow, tableW, footH, '#FFFFFF', model.footNote, '#334155', '400 12px ' + fontMain, 'left');

    return model;
  }

  // ==================== 2. 純原生零套件 .xlsx (OOXML) 矩陣班表產生器 ====================
  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n += 1) {
      var c = n;
      for (var k = 0; k < 8; k += 1) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  }());

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i += 1) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function strToUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    return Buffer.from(str, 'utf8');
  }

  function buildZipBytes(entries) {
    // entries: [{ name: string, data: Uint8Array }]，採無壓縮 STORE (Method 0) 相容所有 Excel 版本
    var localParts = [];
    var centralParts = [];
    var offset = 0;

    for (var i = 0; i < entries.length; i += 1) {
      var nameBytes = strToUtf8(entries[i].name);
      var dataBytes = entries[i].data;
      var crc = crc32(dataBytes);
      var size = dataBytes.length;

      var localHeader = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034B50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true);      // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader);
      localParts.push(dataBytes);

      var centralHeader = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + dataBytes.length;
    }

    var centralSize = centralParts.reduce(function (sum, arr) { return sum + arr.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var totalLength = offset + centralSize + eocd.length;
    var out = new Uint8Array(totalLength);
    var pos = 0;
    localParts.concat(centralParts, [eocd]).forEach(function (chunk) {
      out.set(chunk, pos);
      pos += chunk.length;
    });
    return out;
  }

  function escapeXml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colIndexToLetter(idx) {
    var s = '';
    var n = idx + 1;
    while (n > 0) {
      var rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function xmlInlineCell(ref, styleIdx, text) {
    return '<c r="' + ref + '" s="' + styleIdx + '" t="inlineStr"><is><t>' + escapeXml(text) + '</t></is></c>';
  }

  function buildMatrixXlsxBytes(scheduleResult, parsedData, customTitle) {
    var model = buildMatrixModel(scheduleResult, parsedData, customTitle);
    var totalCols = 1 + model.columns.length + 2; // 姓名 + 日期 + 天數 + 工時
    var lastColLetter = colIndexToLetter(totalCols - 1);

    // 欄寬設定
    var colsXml = '<cols>' +
      '<col min="1" max="1" width="13" customWidth="1"/>' +
      '<col min="2" max="' + (1 + model.columns.length) + '" width="6.5" customWidth="1"/>' +
      '<col min="' + (2 + model.columns.length) + '" max="' + totalCols + '" width="8" customWidth="1"/>' +
      '</cols>';

    var rowsXml = [];

    // 第 1 列：合併標題列（暖橘底 #D9A77A，樣式 1）
    var r1Cells = [xmlInlineCell('A1', 1, model.title)];
    for (var c1 = 1; c1 < totalCols; c1 += 1) {
      r1Cells.push('<c r="' + colIndexToLetter(c1) + '1" s="1"/>');
    }
    rowsXml.push('<row r="1" ht="28" customHeight="1">' + r1Cells.join('') + '</row>');

    // 第 2 列：日期數字（樣式 2）
    var r2Cells = [xmlInlineCell('A2', 2, '姓名')];
    for (var c2 = 0; c2 < model.columns.length; c2 += 1) {
      r2Cells.push(xmlInlineCell(colIndexToLetter(c2 + 1) + '2', 2, model.columns[c2].dayLabel));
    }
    r2Cells.push(xmlInlineCell(colIndexToLetter(model.columns.length + 1) + '2', 2, '天數'));
    r2Cells.push(xmlInlineCell(colIndexToLetter(model.columns.length + 2) + '2', 2, '工時'));
    rowsXml.push('<row r="2" ht="22" customHeight="1">' + r2Cells.join('') + '</row>');

    // 第 3 列：星期（五六淺藍底樣式 3，其餘樣式 2）
    var r3Cells = [xmlInlineCell('A3', 2, '星期')];
    for (var c3 = 0; c3 < model.columns.length; c3 += 1) {
      var stIdx = model.columns[c3].isHighlightDay ? 3 : 2;
      r3Cells.push(xmlInlineCell(colIndexToLetter(c3 + 1) + '3', stIdx, model.columns[c3].weekday));
    }
    r3Cells.push(xmlInlineCell(colIndexToLetter(model.columns.length + 1) + '3', 2, ''));
    r3Cells.push(xmlInlineCell(colIndexToLetter(model.columns.length + 2) + '3', 2, ''));
    rowsXml.push('<row r="3" ht="22" customHeight="1">' + r3Cells.join('') + '</row>');

    // 第 4 列起：每人一列
    var rowNum = 4;
    model.rows.forEach(function (row) {
      var cells = [xmlInlineCell('A' + rowNum, 2, row.name)];
      for (var c = 0; c < row.cells.length; c += 1) {
        var cell = row.cells[c];
        var sId = 4; // 正常班（黑字置中）
        if (cell.kind === 'off') {
          sId = 5; // 紅字「休」
        } else if (cell.kind === 'off_req') {
          sId = 6; // 黃底紅字「休」
        } else if (cell.kind === 'partial') {
          sId = 7; // 藍字短時間
        }
        cells.push(xmlInlineCell(colIndexToLetter(c + 1) + rowNum, sId, cell.text));
      }
      cells.push(xmlInlineCell(colIndexToLetter(model.columns.length + 1) + rowNum, 2, String(row.shiftsCount)));
      cells.push(xmlInlineCell(colIndexToLetter(model.columns.length + 2) + rowNum, 2, String(row.totalHours)));
      rowsXml.push('<row r="' + rowNum + '" ht="22" customHeight="1">' + cells.join('') + '</row>');
      rowNum += 1;
    });

    // 底部說明列（合併整列，樣式 8）
    var footCells = [xmlInlineCell('A' + rowNum, 8, model.footNote)];
    for (var cf = 1; cf < totalCols; cf += 1) {
      footCells.push('<c r="' + colIndexToLetter(cf) + rowNum + '" s="8"/>');
    }
    rowsXml.push('<row r="' + rowNum + '" ht="22" customHeight="1">' + footCells.join('') + '</row>');

    var sheetXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      colsXml +
      '<sheetData>' + rowsXml.join('') + '</sheetData>' +
      '<mergeCells count="2">' +
      '<mergeCell ref="A1:' + lastColLetter + '1"/>' +
      '<mergeCell ref="A' + rowNum + ':' + lastColLetter + rowNum + '"/>' +
      '</mergeCells>' +
      '</worksheet>';

    var stylesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="5">' +
      '<font><sz val="11"/><name val="Microsoft JhengHei"/></font>' +
      '<font><b/><sz val="14"/><color rgb="FF111827"/><name val="Microsoft JhengHei"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FF111827"/><name val="Microsoft JhengHei"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFC00000"/><name val="Microsoft JhengHei"/></font>' +
      '<font><b/><sz val="10"/><color rgb="FF1D4ED8"/><name val="Microsoft JhengHei"/></font>' +
      '</fonts>' +
      '<fills count="6">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFD9A77A"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFD9E2F3"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFE699"/><bgColor indexed="64"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border>' +
      '<left style="thin"><color rgb="FF334155"/></left>' +
      '<right style="thin"><color rgb="FF334155"/></right>' +
      '<top style="thin"><color rgb="FF334155"/></top>' +
      '<bottom style="thin"><color rgb="FF334155"/></bottom>' +
      '<diagonal/>' +
      '</border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="9">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '</cellXfs>' +
      '</styleSheet>';

    var contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>';

    var relsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    var workbookXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="排班表" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    var wbRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';

    return buildZipBytes([
      { name: '[Content_Types].xml', data: strToUtf8(contentTypesXml) },
      { name: '_rels/.rels', data: strToUtf8(relsXml) },
      { name: 'xl/workbook.xml', data: strToUtf8(workbookXml) },
      { name: 'xl/_rels/workbook.xml.rels', data: strToUtf8(wbRelsXml) },
      { name: 'xl/styles.xml', data: strToUtf8(stylesXml) },
      { name: 'xl/worksheets/sheet1.xml', data: strToUtf8(sheetXml) }
    ]);
  }

  return {
    buildMatrixModel: buildMatrixModel,
    renderMatrixCanvas: renderMatrixCanvas,
    buildMatrixXlsxBytes: buildMatrixXlsxBytes
  };
}));
