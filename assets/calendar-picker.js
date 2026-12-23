/* 排班小幫手 — 月曆填班元件（支援點選即整天任意排、標記休假 1/3休、或自訂如 1400-1700） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./parser.js'));
  } else {
    root.ShiftCalendarPicker = factory(root.ShiftParser);
  }
}(typeof self !== 'undefined' ? self : this, function (Parser) {
  'use strict';

  function h(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) {
      node.className = cls;
    }
    if (typeof text === 'string') {
      node.textContent = text;
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatIso(y, m, d) {
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  function inferInitialMonth(period) {
    var now = new Date();
    var y = (period && period.defaultYear) ? period.defaultYear : now.getFullYear();
    var m = now.getMonth() + 1;
    if (period && period.title) {
      var mMatch = period.title.match(/(\d{1,2})\s*月/);
      if (mMatch) {
        var parsedM = parseInt(mMatch[1], 10);
        if (parsedM >= 1 && parsedM <= 12) {
          m = parsedM;
        }
      }
    }
    return { year: y, month: m };
  }

  function createCalendarPicker(container, options) {
    var opts = options || {};
    var period = opts.period || {
      defaultYear: new Date().getFullYear(),
      openTime: '10:30',
      closeTime: '22:00',
      earlyStart: '10:30',
      earlyEnd: '16:30',
      lateStart: '15:30',
      lateEnd: '22:00'
    };

    var initYM = inferInitialMonth(period);
    var viewYear = initYM.year;
    var viewMonth = initYM.month;
    // isoDate -> { off: boolean, start?: number, end?: number }
    var selectedMap = {};
    var focusedDate = null;
    var defaultClickMode = 'full'; // 'full' | 'off'

    function getOpenMin() {
      return Parser.parseTimeToMinutes(period.openTime) || 630;
    }
    function getCloseMin() {
      return Parser.parseTimeToMinutes(period.closeTime) || 1320;
    }
    function isFullDay(slot) {
      return slot && !slot.off && slot.start === getOpenMin() && slot.end === getCloseMin();
    }

    function notifyChange() {
      if (typeof opts.onChange === 'function') {
        opts.onChange(getEntries());
      }
    }

    function parseCustomRangeText(raw) {
      var s = Parser.normalizeText(String(raw || '')).trim();
      if (!s || /^(休|休假|排休|公休|請假|不排|不能|off|x)$/i.test(s)) {
        return { ok: true, off: true };
      }
      if (/^(全天|整天|皆可|任意排)$/.test(s)) {
        return { ok: true, off: false, start: getOpenMin(), end: getCloseMin() };
      }
      var m = s.match(/^(\d{1,2}:?\d{2}|\d{3,4})\s*(?:-|~|至|到)\s*(\d{1,2}:?\d{2}|\d{3,4})$/);
      if (!m) {
        return { ok: false, message: '格式無法辨識，請輸入例如 1400-1700，或留空／輸入「休」代表休假。' };
      }
      var sMin = Parser.parseTimeToMinutes(m[1]);
      var eMin = Parser.parseTimeToMinutes(m[2]);
      if (sMin === null || eMin === null || eMin <= sMin) {
        return { ok: false, message: '結束時間必須晚於開始時間。' };
      }
      return { ok: true, off: false, start: sMin, end: eMin };
    }

    function render() {
      clearNode(container);

      // 1. 月曆控制列
      var nav = h('div', 'cal-nav');
      var prevBtn = h('button', 'btn btn--sm', '◀ 上個月');
      prevBtn.type = 'button';
      prevBtn.addEventListener('click', function () {
        viewMonth -= 1;
        if (viewMonth < 1) {
          viewMonth = 12;
          viewYear -= 1;
        }
        render();
      });

      var titleSpan = h('div', 'cal-nav__title', viewYear + ' 年 ' + viewMonth + ' 月');

      var nextBtn = h('button', 'btn btn--sm', '下個月 ▶');
      nextBtn.type = 'button';
      nextBtn.addEventListener('click', function () {
        viewMonth += 1;
        if (viewMonth > 12) {
          viewMonth = 1;
          viewYear += 1;
        }
        render();
      });

      nav.appendChild(prevBtn);
      nav.appendChild(titleSpan);
      nav.appendChild(nextBtn);
      container.appendChild(nav);

      // 點擊預設模式切換（快速選「整天可排」或快速點「休假」）
      var modeBar = h('div', 'cal-mode-bar');
      modeBar.appendChild(h('span', 'muted', '點日期預設標記：'));

      var btnModeFull = h('button', 'btn btn--sm' + (defaultClickMode === 'full' ? ' btn--primary' : ''), '整天可排');
      btnModeFull.type = 'button';
      btnModeFull.addEventListener('click', function () {
        defaultClickMode = 'full';
        render();
      });

      var btnModeOff = h('button', 'btn btn--sm' + (defaultClickMode === 'off' ? ' btn--danger-solid' : ' btn--danger'), '休假（休）');
      btnModeOff.type = 'button';
      btnModeOff.addEventListener('click', function () {
        defaultClickMode = 'off';
        render();
      });

      modeBar.appendChild(btnModeFull);
      modeBar.appendChild(btnModeOff);
      container.appendChild(modeBar);

      var tip = h(
        'p',
        'cal-tip',
        defaultClickMode === 'full'
          ? '點日期一下即選為「整天可排（' + period.openTime + '–' + period.closeTime + '）」；想改自訂時間（例 1400-1700）或改為「休」，點該日期後在下方切換即可。'
          : '目前為排休模式：點日期一下即標為「休」（例如 1/3休）；點該日期後仍可在下方改為自訂時間或取消。'
      );
      container.appendChild(tip);

      // 2. 星期標頭與日期格
      var grid = h('div', 'cal-grid');
      ['日', '一', '二', '三', '四', '五', '六'].forEach(function (wd, idx) {
        grid.appendChild(h('div', 'cal-weekday' + (idx === 0 || idx === 6 ? ' cal-weekday--wknd' : ''), wd));
      });

      var firstDayOfWeek = new Date(viewYear, viewMonth - 1, 1).getDay();
      var daysInMonth = new Date(viewYear, viewMonth, 0).getDate();

      for (var blank = 0; blank < firstDayOfWeek; blank += 1) {
        grid.appendChild(h('div', 'cal-cell cal-cell--empty'));
      }

      for (var day = 1; day <= daysInMonth; day += 1) {
        (function (d) {
          var iso = formatIso(viewYear, viewMonth, d);
          var slot = selectedMap[iso];
          var isFocused = focusedDate === iso;
          var cls = 'cal-cell';
          if (slot) {
            if (slot.off) {
              cls += ' cal-cell--off';
            } else {
              cls += isFullDay(slot) ? ' cal-cell--full' : ' cal-cell--custom';
            }
          }
          if (isFocused) {
            cls += ' cal-cell--focused';
          }

          var btn = h('button', cls);
          btn.type = 'button';
          btn.appendChild(h('span', 'cal-cell__num', String(d)));

          var tagText = '';
          if (slot) {
            if (slot.off) {
              tagText = '休';
            } else {
              tagText = isFullDay(slot)
                ? '整天'
                : Parser.formatMinutes(slot.start).replace(':', '') + '-' + Parser.formatMinutes(slot.end).replace(':', '');
            }
          }
          btn.appendChild(h('span', 'cal-cell__tag', tagText));

          btn.addEventListener('click', function () {
            if (!selectedMap[iso]) {
              selectedMap[iso] = defaultClickMode === 'off'
                ? { off: true }
                : { off: false, start: getOpenMin(), end: getCloseMin() };
              focusedDate = iso;
            } else if (focusedDate === iso) {
              delete selectedMap[iso];
              focusedDate = null;
            } else {
              focusedDate = iso;
            }
            notifyChange();
            render();
          });

          grid.appendChild(btn);
        }(day));
      }

      container.appendChild(grid);

      // 3. 選中日期的快捷時間設定面板
      if (focusedDate && selectedMap[focusedDate]) {
        var curSlot = selectedMap[focusedDate];
        var wdLabel = Parser.getWeekdayLabel(focusedDate);
        var parts = focusedDate.split('-');
        var shortDate = parseInt(parts[1], 10) + '/' + parseInt(parts[2], 10);

        var editor = h('div', 'cal-editor');
        var edHead = h('div', 'row-between');
        edHead.appendChild(h('strong', '', '調整 ' + shortDate + '（星期' + wdLabel + '）狀態'));

        var cancelBtn = h('button', 'btn btn--sm', '清除此日');
        cancelBtn.type = 'button';
        cancelBtn.addEventListener('click', function () {
          delete selectedMap[focusedDate];
          focusedDate = null;
          notifyChange();
          render();
        });
        edHead.appendChild(cancelBtn);
        editor.appendChild(edHead);

        var presetRow = h('div', 'row-actions cal-editor__presets');

        var btnFull = h('button', 'btn btn--sm' + (isFullDay(curSlot) ? ' btn--primary' : ' btn--soft'), '整天（' + period.openTime + '–' + period.closeTime + '）');
        btnFull.type = 'button';
        btnFull.addEventListener('click', function () {
          selectedMap[focusedDate] = { off: false, start: getOpenMin(), end: getCloseMin() };
          notifyChange();
          render();
        });

        var earlyS = Parser.parseTimeToMinutes(period.earlyStart);
        var earlyE = Parser.parseTimeToMinutes(period.earlyEnd);
        var btnEarly = h('button', 'btn btn--sm btn--early', '早班（' + period.earlyStart + '–' + period.earlyEnd + '）');
        btnEarly.type = 'button';
        btnEarly.addEventListener('click', function () {
          selectedMap[focusedDate] = { off: false, start: earlyS, end: earlyE };
          notifyChange();
          render();
        });

        var lateS = Parser.parseTimeToMinutes(period.lateStart);
        var lateE = Parser.parseTimeToMinutes(period.lateEnd);
        var btnLate = h('button', 'btn btn--sm btn--late', '晚班（' + period.lateStart + '–' + period.lateEnd + '）');
        btnLate.type = 'button';
        btnLate.addEventListener('click', function () {
          selectedMap[focusedDate] = { off: false, start: lateS, end: lateE };
          notifyChange();
          render();
        });

        var btnOff = h('button', 'btn btn--sm' + (curSlot.off ? ' btn--danger-solid' : ' btn--danger'), '休（' + shortDate + '休）');
        btnOff.type = 'button';
        btnOff.addEventListener('click', function () {
          selectedMap[focusedDate] = { off: true };
          notifyChange();
          render();
        });

        presetRow.appendChild(btnFull);
        presetRow.appendChild(btnEarly);
        presetRow.appendChild(btnLate);
        presetRow.appendChild(btnOff);
        editor.appendChild(presetRow);

        var customRow = h('div', 'cal-editor__custom');
        var customField = h('div', 'field');
        var customLabel = h('label', '', '自訂時間（例：1400-1700；留空或打「休」即休假）');
        var customInput = h('input');
        customInput.type = 'text';
        customInput.placeholder = '例：1400-1700 或 休';
        customInput.value = curSlot.off
          ? '休'
          : (isFullDay(curSlot) ? '' : Parser.formatMinutes(curSlot.start).replace(':', '') + '-' + Parser.formatMinutes(curSlot.end).replace(':', ''));
        customField.appendChild(customLabel);
        customField.appendChild(customInput);

        var applyBtn = h('button', 'btn btn--primary btn--sm', '套用');
        applyBtn.type = 'button';
        var errLine = h('p', 'cal-editor__err is-hidden');

        function applyCustom() {
          var parsed = parseCustomRangeText(customInput.value);
          if (!parsed.ok) {
            errLine.textContent = parsed.message;
            errLine.classList.remove('is-hidden');
            return;
          }
          selectedMap[focusedDate] = parsed.off
            ? { off: true }
            : { off: false, start: parsed.start, end: parsed.end };
          notifyChange();
          render();
        }

        applyBtn.addEventListener('click', applyCustom);
        customInput.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault();
            applyCustom();
          }
        });

        customRow.appendChild(customField);
        customRow.appendChild(applyBtn);
        editor.appendChild(customRow);
        editor.appendChild(errLine);
        container.appendChild(editor);
      }

      // 4. 已勾選日期彙整列表
      var dates = Object.keys(selectedMap).sort();
      var summaryWrap = h('div', 'cal-summary');
      var sumHead = h('div', 'row-between');
      sumHead.appendChild(h('h3', '', '已標記日期（' + dates.length + ' 天）'));

      if (dates.length > 0) {
        var clearBtn = h('button', 'btn btn--sm', '清空重選');
        clearBtn.type = 'button';
        clearBtn.addEventListener('click', function () {
          selectedMap = {};
          focusedDate = null;
          notifyChange();
          render();
        });
        sumHead.appendChild(clearBtn);
      }
      summaryWrap.appendChild(sumHead);

      if (dates.length === 0) {
        summaryWrap.appendChild(h('p', 'muted', '尚未標記任何日期，請直接點擊上方月曆。'));
      } else {
        var ul = h('ul', 'slot-list');
        dates.forEach(function (iso) {
          var sl = selectedMap[iso];
          var li = h('li', 'slot-item');
          var parts2 = iso.split('-');
          var shortD = parseInt(parts2[1], 10) + '/' + parseInt(parts2[2], 10);
          var desc;
          if (sl.off) {
            desc = '休（不排班）';
          } else if (isFullDay(sl)) {
            desc = '整天任意排（' + Parser.formatMinutes(sl.start) + '–' + Parser.formatMinutes(sl.end) + '）';
          } else {
            desc = Parser.formatMinutes(sl.start) + '–' + Parser.formatMinutes(sl.end);
          }
          li.appendChild(h('span', '', shortD + '（' + Parser.getWeekdayLabel(iso) + '）　' + desc));

          var actBox = h('div', 'row-actions');
          var editDayBtn = h('button', 'btn btn--sm', '調整');
          editDayBtn.type = 'button';
          editDayBtn.addEventListener('click', function () {
            viewYear = parseInt(parts2[0], 10);
            viewMonth = parseInt(parts2[1], 10);
            focusedDate = iso;
            render();
          });

          var rmBtn = h('button', 'btn btn--danger btn--sm', '移除');
          rmBtn.type = 'button';
          rmBtn.addEventListener('click', function () {
            delete selectedMap[iso];
            if (focusedDate === iso) {
              focusedDate = null;
            }
            notifyChange();
            render();
          });

          actBox.appendChild(editDayBtn);
          actBox.appendChild(rmBtn);
          li.appendChild(actBox);
          ul.appendChild(li);
        });
        summaryWrap.appendChild(ul);
      }
      container.appendChild(summaryWrap);
    }

    function setPeriod(newPeriod) {
      period = newPeriod;
      var ym = inferInitialMonth(period);
      viewYear = ym.year;
      viewMonth = ym.month;
      render();
    }

    function setSlots(entriesArray) {
      selectedMap = {};
      (entriesArray || []).forEach(function (sl) {
        if (sl && sl.date) {
          selectedMap[sl.date] = sl.off ? { off: true } : { off: false, start: sl.start, end: sl.end };
        }
      });
      var keys = Object.keys(selectedMap).sort();
      if (keys.length > 0) {
        var firstParts = keys[0].split('-');
        viewYear = parseInt(firstParts[0], 10);
        viewMonth = parseInt(firstParts[1], 10);
        focusedDate = keys[0];
      } else {
        focusedDate = null;
      }
      notifyChange();
      render();
    }

    function getEntries() {
      return Object.keys(selectedMap).sort().map(function (iso) {
        var sl = selectedMap[iso];
        if (sl.off) {
          return { date: iso, off: true };
        }
        return { date: iso, off: false, start: sl.start, end: sl.end };
      });
    }

    function getSlots() {
      return getEntries().filter(function (e) { return !e.off; });
    }

    render();

    return {
      setPeriod: setPeriod,
      setSlots: setSlots,
      getEntries: getEntries,
      getSlots: getSlots,
      render: render
    };
  }

  return {
    createCalendarPicker: createCalendarPicker
  };
}));
