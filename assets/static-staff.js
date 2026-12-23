/* 排班小幫手（純靜態拖曳上傳版）— 部屬手機月曆填班與查班頁 */
(function () {
  'use strict';

  var Parser = window.ShiftParser;
  var CalendarPicker = window.ShiftCalendarPicker;

  var el = {
    brandTitle: document.getElementById('fill-brand-title'),
    toast: document.getElementById('fill-toast'),
    sectionFill: document.getElementById('section-fill'),
    sectionView: document.getElementById('section-view'),

    fillTitle: document.getElementById('fill-title'),
    fillRuleDesc: document.getElementById('fill-rule-desc'),
    staffName: document.getElementById('staff-name'),
    calendarRoot: document.getElementById('calendar-root'),
    resultBox: document.getElementById('result-box'),
    outputText: document.getElementById('output-text'),
    btnCopyResult: document.getElementById('btn-copy-result'),

    viewTitle: document.getElementById('view-title'),
    viewRuleDesc: document.getElementById('view-rule-desc'),
    viewFilterBar: document.getElementById('view-filter-bar'),
    viewDayCards: document.getElementById('view-day-cards')
  };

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

  function showToast(msg, type) {
    el.toast.className = 'toast';
    if (type === 'ok') {
      el.toast.classList.add('toast--ok');
    } else if (type === 'err') {
      el.toast.classList.add('toast--err');
    } else if (type === 'warn') {
      el.toast.classList.add('toast--warn');
    }
    el.toast.textContent = msg;
  }

  function decodeBase64Url(str) {
    var padded = str.replace(/-/g, '+').replace(/_/g, '/');
    while (padded.length % 4 !== 0) {
      padded += '=';
    }
    var bin = atob(padded);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  function readPeriodFromUrl() {
    var p = new URLSearchParams(window.location.search);
    var earlyParts = (p.get('early') || '10:30-16:30').split('-');
    var lateParts = (p.get('late') || '15:30-22:00').split('-');
    return {
      title: p.get('title') || '填寫可上班時間',
      defaultYear: parseInt(p.get('year'), 10) || new Date().getFullYear(),
      openTime: p.get('open') || '10:30',
      closeTime: p.get('close') || '22:00',
      earlyStart: earlyParts[0] || '10:30',
      earlyEnd: earlyParts[1] || '16:30',
      lateStart: lateParts[0] || '15:30',
      lateEnd: lateParts[1] || '22:00'
    };
  }

  function formatSlotsLine(name, entries) {
    var segs = entries.map(function (sl) {
      var parts = sl.date.split('-');
      var md = parseInt(parts[1], 10) + '/' + parseInt(parts[2], 10);
      if (sl.off) {
        return md + '休';
      }
      var s = Parser.formatMinutes(sl.start).replace(':', '');
      var e = Parser.formatMinutes(sl.end).replace(':', '');
      return md + ' ' + s + '-' + e;
    });
    return name + '：' + segs.join('，');
  }

  // 檢查是否為「手機查班連結」（URL 含 #schedule=...）
  function tryRenderSharedSchedule() {
    var hash = window.location.hash || '';
    if (hash.indexOf('#schedule=') !== 0) {
      return false;
    }
    try {
      var payload = JSON.parse(decodeBase64Url(hash.slice('#schedule='.length)));
      el.sectionFill.classList.add('is-hidden');
      el.sectionView.classList.remove('is-hidden');
      el.brandTitle.textContent = '查看班表';
      el.viewTitle.textContent = payload.t || '正式班表';
      el.viewRuleDesc.textContent =
        '早班 ' + Parser.formatMinutes(payload.es) + '–' + Parser.formatMinutes(payload.ee) +
        '｜晚班 ' + Parser.formatMinutes(payload.ls) + '–' + Parser.formatMinutes(payload.le);

      var staffMap = {};
      (payload.st || []).forEach(function (arr) {
        staffMap[arr[0]] = arr[1];
      });

      var filterId = '';
      function renderCards() {
        clearNode(el.viewFilterBar);
        var allBtn = h('button', 'filter-pill' + (filterId === '' ? ' is-active' : ''), '全部人員');
        allBtn.type = 'button';
        allBtn.addEventListener('click', function () { filterId = ''; renderCards(); });
        el.viewFilterBar.appendChild(allBtn);

        (payload.st || []).forEach(function (arr) {
          var b = h('button', 'filter-pill' + (filterId === arr[0] ? ' is-active' : ''), arr[1] + ' (' + arr[2] + '天)');
          b.type = 'button';
          b.addEventListener('click', function () { filterId = arr[0]; renderCards(); });
          el.viewFilterBar.appendChild(b);
        });

        clearNode(el.viewDayCards);
        (payload.d || []).forEach(function (row) {
          var iso = row[0];
          var early = filterId ? row[1].filter(function (a) { return a[0] === filterId; }) : row[1];
          var late = filterId ? row[2].filter(function (a) { return a[0] === filterId; }) : row[2];
          if (filterId && early.length === 0 && late.length === 0) {
            return;
          }
          var parts = iso.split('-');
          var lbl = parseInt(parts[1], 10) + '/' + parseInt(parts[2], 10);

          var card = h('div', 'day-card');
          var head = h('div', 'day-card__head');
          head.appendChild(h('strong', '', lbl + '（星期' + Parser.getWeekdayLabel(iso) + '）'));
          head.appendChild(h('span', 'muted', iso));
          card.appendChild(head);

          var body = h('div', 'day-card__body');
          body.appendChild(buildViewCol('早班 ' + Parser.formatMinutes(payload.es) + '–' + Parser.formatMinutes(payload.ee), 'shift-col shift-col--early', 'pill pill--early', early, staffMap));
          body.appendChild(buildViewCol('晚班 ' + Parser.formatMinutes(payload.ls) + '–' + Parser.formatMinutes(payload.le), 'shift-col shift-col--late', 'pill pill--late', late, staffMap));
          card.appendChild(body);
          el.viewDayCards.appendChild(card);
        });
      }

      renderCards();
      return true;
    } catch (e) {
      return false;
    }
  }

  function buildViewCol(title, colCls, pillCls, list, staffMap) {
    var col = h('div', colCls);
    var top = h('div', 'shift-col__title');
    top.appendChild(h('span', pillCls, title));
    col.appendChild(top);
    if (list.length === 0) {
      col.appendChild(h('div', 'muted', '無'));
      return col;
    }
    list.forEach(function (a) {
      var row = h('div', 'shift-person');
      row.appendChild(h('strong', '', staffMap[a[0]] || a[0]));
      row.appendChild(h('span', 'muted', Parser.formatMinutes(a[1]) + '–' + Parser.formatMinutes(a[2])));
      col.appendChild(row);
    });
    return col;
  }

  if (!tryRenderSharedSchedule()) {
    var period = readPeriodFromUrl();
    el.fillTitle.textContent = period.title;
    el.fillRuleDesc.textContent =
      '營業 ' + period.openTime + '–' + period.closeTime +
      '｜早班 ' + period.earlyStart + '–' + period.earlyEnd +
      '｜晚班 ' + period.lateStart + '–' + period.lateEnd;

    var picker = CalendarPicker.createCalendarPicker(el.calendarRoot, {
      period: period,
      onChange: function (slots) {
        var name = el.staffName.value.trim() || '未填姓名';
        if (slots.length > 0) {
          el.resultBox.classList.remove('is-hidden');
          el.outputText.value = formatSlotsLine(name, slots);
        } else {
          el.resultBox.classList.add('is-hidden');
          el.outputText.value = '';
        }
      }
    });

    el.staffName.addEventListener('input', function () {
      var entries = picker.getEntries();
      if (entries.length > 0) {
        el.outputText.value = formatSlotsLine(el.staffName.value.trim() || '未填姓名', entries);
      }
    });

    el.btnCopyResult.addEventListener('click', async function () {
      var name = el.staffName.value.trim();
      if (!name) {
        showToast('請先填寫你的名字或代號。', 'err');
        el.staffName.focus();
        return;
      }
      var entries = picker.getEntries();
      if (entries.length === 0) {
        showToast('請先在月曆上點選至少 1 天（可排或休假）。', 'err');
        return;
      }
      var line = formatSlotsLine(name, entries);
      el.resultBox.classList.remove('is-hidden');
      el.outputText.value = line;
      try {
        await navigator.clipboard.writeText(line);
        showToast('已複製你的填班結果（共 ' + entries.length + ' 天），直接切回 LINE 群組貼上傳送即可。', 'ok');
      } catch (e) {
        el.outputText.select();
        showToast('已產生下方填班文字，請長按或複製後貼回群組。', 'warn');
      }
    });
  }
}());
