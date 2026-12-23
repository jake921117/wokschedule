/* 排班小幫手（純靜態拖曳上傳版）— 主控與排班頁 */
(function () {
  'use strict';

  var Parser = window.ShiftParser;
  var Scheduler = window.ShiftScheduler;
  var Exporter = window.ShiftExporter;
  var MatrixExport = window.ShiftMatrixExport;

  var SAMPLE_TEXT = [
    '王小明：1/2 1030-1630，1/3 1530-2200，1/4 1030-2200，1/5 1500-2200，1/6 1030-1630',
    '林小華：1/2 1030-2200，1/3 1030-1630，1/4 1530-2200，1/5 1030-1630，1/6 1530-2200',
    '陳美玲：1/2 1530-2200，1/3 1030-1630，1/4 1030-1630，1/5 1530-2200，1/6 1030-2200',
    '張志強：1/2 1700-2000，1/3 1530-2200，1/4 1530-2200，1/5 1030-1630，1/6 1530-2200',
    '李佳蓉：1/2 1030-1630，1/3 1030-2200，1/5 1030-2200，1/6 1030-1630',
    '周建宏：1/2 1530-2200，1/4 1030-1630，1/5 1500-2200，1/6 1030-1630'
  ].join('\n');

  var state = {
    parsedData: null,
    scheduleResult: null,
    filterStaffId: '',
    editingDate: null,
    draftSchedule: null,
    refImgUrl: null
  };

  var el = {
    topFillLink: document.getElementById('top-fill-link'),
    tabSchedule: document.getElementById('tab-schedule'),
    tabSettings: document.getElementById('tab-settings'),
    panelSchedule: document.getElementById('panel-schedule'),
    panelSettings: document.getElementById('panel-settings'),
    toast: document.getElementById('global-toast'),

    shareUrlDisplay: document.getElementById('share-url-display'),
    btnCopyFillLink: document.getElementById('btn-copy-fill-link'),
    linkOpenFill: document.getElementById('link-open-fill'),

    csvInput: document.getElementById('csv-input'),
    imgInput: document.getElementById('img-input'),
    btnClearImg: document.getElementById('btn-clear-img'),
    btnSample: document.getElementById('btn-sample'),
    btnClearText: document.getElementById('btn-clear-text'),
    batchSplit: document.getElementById('batch-split'),
    refImgWrap: document.getElementById('ref-img-wrap'),
    refImg: document.getElementById('ref-img'),
    batchText: document.getElementById('batch-text'),
    btnRunSchedule: document.getElementById('btn-run-schedule'),
    batchIssues: document.getElementById('batch-issues'),

    scheduleCard: document.getElementById('schedule-card'),
    scheduleRuleDesc: document.getElementById('schedule-rule-desc'),
    btnDownloadPng: document.getElementById('btn-download-png'),
    btnExportMatrixXlsx: document.getElementById('btn-export-matrix-xlsx'),
    btnCopyText: document.getElementById('btn-copy-text'),
    btnCopyViewLink: document.getElementById('btn-copy-view-link'),
    btnExportCsv: document.getElementById('btn-export-csv'),
    btnPrint: document.getElementById('btn-print'),
    matrixCanvas: document.getElementById('matrix-canvas'),
    matrixPreviewImg: document.getElementById('matrix-preview-img'),
    fairnessStats: document.getElementById('fairness-stats'),
    violationsAlert: document.getElementById('violations-alert'),
    understaffedAlert: document.getElementById('understaffed-alert'),
    staffFilterBar: document.getElementById('staff-filter-bar'),
    dayCards: document.getElementById('day-cards'),
    statsTbody: document.getElementById('stats-tbody'),

    ruleForm: document.getElementById('rule-form'),
    rTitle: document.getElementById('r-title'),
    rYear: document.getElementById('r-year'),
    rMaxShift: document.getElementById('r-max-shift'),
    rOpen: document.getElementById('r-open'),
    rClose: document.getElementById('r-close'),
    rMinHrs: document.getElementById('r-min-hrs'),
    rMaxHrs: document.getElementById('r-max-hrs'),
    rEarlyStart: document.getElementById('r-early-start'),
    rEarlyEnd: document.getElementById('r-early-end'),
    rLateStart: document.getElementById('r-late-start'),
    rLateEnd: document.getElementById('r-late-end'),
    rMaxConsec: document.getElementById('r-max-consec'),
    rMax7Days: document.getElementById('r-max-7days'),
    rMaxWeekHrs: document.getElementById('r-max-week-hrs'),
    rMinRestHrs: document.getElementById('r-min-rest-hrs'),

    editModal: document.getElementById('edit-modal'),
    editTitle: document.getElementById('edit-title'),
    editWarn: document.getElementById('edit-warn'),
    editEarlyTitle: document.getElementById('edit-early-title'),
    editLateTitle: document.getElementById('edit-late-title'),
    editEarlyList: document.getElementById('edit-early-list'),
    editLateList: document.getElementById('edit-late-list'),
    addEarlyStaff: document.getElementById('add-early-staff'),
    addEarlyStart: document.getElementById('add-early-start'),
    addEarlyEnd: document.getElementById('add-early-end'),
    btnAddEarly: document.getElementById('btn-add-early'),
    addLateStaff: document.getElementById('add-late-staff'),
    addLateStart: document.getElementById('add-late-start'),
    addLateEnd: document.getElementById('add-late-end'),
    btnAddLate: document.getElementById('btn-add-late'),
    btnEditClose: document.getElementById('btn-edit-close'),
    btnEditCancel: document.getElementById('btn-edit-cancel'),
    btnEditSave: document.getElementById('btn-edit-save')
  };

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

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

  function readConfig() {
    return {
      title: el.rTitle.value.trim() || '排班表',
      defaultYear: parseInt(el.rYear.value, 10) || new Date().getFullYear(),
      openTime: el.rOpen.value || '10:30',
      closeTime: el.rClose.value || '22:00',
      earlyStart: el.rEarlyStart.value || '10:30',
      earlyEnd: el.rEarlyEnd.value || '16:30',
      lateStart: el.rLateStart.value || '15:30',
      lateEnd: el.rLateEnd.value || '22:00',
      maxPerShift: parseInt(el.rMaxShift.value, 10) || 2,
      minShiftHours: parseFloat(el.rMinHrs.value) || 3,
      maxDailyHours: parseFloat(el.rMaxHrs.value) || 9,
      maxConsecutiveDays: parseInt(el.rMaxConsec.value, 10) || 4,
      maxDaysPer7Days: parseInt(el.rMax7Days.value, 10) || 5,
      maxWeeklyHours: parseFloat(el.rMaxWeekHrs.value) || 40,
      minRestBetweenShiftsHours: parseFloat(el.rMinRestHrs.value) || 11
    };
  }

  function buildFillUrl() {
    var cfg = readConfig();
    var base = new URL('./fill.html', window.location.href);
    base.searchParams.set('title', cfg.title);
    base.searchParams.set('year', String(cfg.defaultYear));
    base.searchParams.set('open', cfg.openTime);
    base.searchParams.set('close', cfg.closeTime);
    base.searchParams.set('early', cfg.earlyStart + '-' + cfg.earlyEnd);
    base.searchParams.set('late', cfg.lateStart + '-' + cfg.lateEnd);
    return base.toString();
  }

  function updateShareLinks() {
    var url = buildFillUrl();
    el.shareUrlDisplay.textContent = url;
    el.linkOpenFill.href = url;
    el.topFillLink.href = url;
  }

  function encodeBase64Url(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function buildScheduleViewUrl() {
    if (!state.scheduleResult || !state.parsedData) {
      return '';
    }
    var cfg = readConfig();
    var res = state.scheduleResult;
    var staffNames = {};
    state.parsedData.staff.forEach(function (st) { staffNames[st.id] = st.name; });

    var compact = {
      t: cfg.title,
      es: res.config.earlyStart,
      ee: res.config.earlyEnd,
      ls: res.config.lateStart,
      le: res.config.lateEnd,
      st: res.staffStats.map(function (s) { return [s.staffId, staffNames[s.staffId] || s.name, s.shiftsCount]; }),
      d: res.dayReports.map(function (day) {
        return [
          day.date,
          day.early.map(function (a) { return [a.staffId, a.start, a.end]; }),
          day.late.map(function (a) { return [a.staffId, a.start, a.end]; })
        ];
      })
    };
    var url = new URL('./fill.html', window.location.href);
    url.hash = 'schedule=' + encodeBase64Url(JSON.stringify(compact));
    return url.toString();
  }

  function runSchedule() {
    var cfg = readConfig();
    var val = Scheduler.validateConfig(cfg);
    if (!val.ok) {
      showToast(val.errors[0], 'err');
      return;
    }

    var rawText = el.batchText.value.trim();
    if (!rawText) {
      showToast('請先貼上人員可排時間，或按「載入範例資料」測試。', 'err');
      el.batchText.focus();
      return;
    }

    var parsed = Parser.parseAvailabilityText(rawText, {
      defaultYear: cfg.defaultYear,
      openMin: val.normalized.openMin,
      closeMin: val.normalized.closeMin
    });

    if (parsed.issues.length > 0) {
      el.batchIssues.classList.remove('is-hidden');
      el.batchIssues.textContent = '部分格式略過：' + parsed.issues.map(function (it) {
        return '第 ' + it.lineNo + ' 列（' + it.reason + '）';
      }).join('；');
    } else {
      el.batchIssues.classList.add('is-hidden');
    }

    if (parsed.staff.length === 0 || parsed.dates.length === 0) {
      showToast('沒有解析出有效的可排時段，請檢查輸入格式。', 'err');
      return;
    }

    var res = Scheduler.generateSchedule(parsed, cfg);
    if (!res.ok) {
      showToast(res.errors[0], 'err');
      return;
    }

    state.parsedData = parsed;
    state.scheduleResult = res;
    state.filterStaffId = '';
    renderSchedule();

    var f = res.fairnessSummary;
    showToast('排班完成：共 ' + parsed.staff.length + ' 人、' + f.dateCount + ' 天、' + f.totalAssignedSlots + ' 班（班次數 ' + f.minShifts + '–' + f.maxShifts + ' 天）。', 'ok');
  }

  function renderSchedule() {
    var res = state.scheduleResult;
    if (!res || !state.parsedData) {
      el.scheduleCard.classList.add('is-hidden');
      return;
    }
    el.scheduleCard.classList.remove('is-hidden');

    var cfg = res.config;
    var f = res.fairnessSummary;
    var staffMap = {};
    state.parsedData.staff.forEach(function (st) { staffMap[st.id] = st; });

    el.scheduleRuleDesc.textContent =
      '早班 ' + Parser.formatMinutes(cfg.earlyStart) + '–' + Parser.formatMinutes(cfg.earlyEnd) +
      '｜晚班 ' + Parser.formatMinutes(cfg.lateStart) + '–' + Parser.formatMinutes(cfg.lateEnd) +
      '｜交接重疊 ' + Parser.formatMinutes(cfg.overlapStart) + '–' + Parser.formatMinutes(cfg.overlapEnd) +
      '（上限 ' + cfg.maxOverlapStaff + ' 人）｜最多連上 ' + cfg.maxConsecutiveDays +
      ' 天、每 7 日最多 ' + cfg.maxDaysPer7Days + ' 天、週工時上限 ' + cfg.maxWeeklyHours +
      ' 小時、換班間隔 ' + cfg.minRestBetweenShiftsHours + ' 小時（依勞基法第 35 條，連續工作 4 小時應安排至少 30 分鐘休息；實際工作逾 8 小時須依法計算延長工時）。';

    clearNode(el.fairnessStats);
    [
      ['班次數範圍', f.minShifts + '–' + f.maxShifts + ' 天'],
      ['最大班次差', f.shiftSpread + ' 天'],
      ['總工時範圍', f.minHours + '–' + f.maxHours + ' 小時'],
      ['已排總班次', f.totalAssignedSlots + ' 班'],
      ['足額天數', f.fullDays + ' / ' + f.dateCount + ' 天']
    ].forEach(function (pair) {
      var box = h('div', 'stat-box');
      box.appendChild(h('div', 'stat-box__label', pair[0]));
      box.appendChild(h('div', 'stat-box__val', pair[1]));
      el.fairnessStats.appendChild(box);
    });

    if (res.violations.length > 0) {
      el.violationsAlert.classList.remove('is-hidden');
      el.violationsAlert.textContent = '規則提醒：' + res.violations.map(function (v) {
        var who = v.staffId && staffMap[v.staffId] ? staffMap[v.staffId].name + ' ' : '';
        return v.date + ' ' + who + v.reason;
      }).join('；');
    } else {
      el.violationsAlert.classList.add('is-hidden');
    }

    // 繪製月班表總覽圖片（一目了然）
    if (MatrixExport && el.matrixCanvas && el.matrixPreviewImg) {
      var userCfg = readConfig();
      MatrixExport.renderMatrixCanvas(el.matrixCanvas, res, state.parsedData, userCfg.title);
      try {
        el.matrixPreviewImg.src = el.matrixCanvas.toDataURL('image/png');
      } catch (e) {
        // ignore
      }
    }

    var under = res.dayReports.filter(function (d) { return d.understaffedSegments.length > 0; });
    if (under.length > 0) {
      el.understaffedAlert.classList.remove('is-hidden');
      el.understaffedAlert.textContent = '人力不足提醒：' + under.map(function (d) {
        var segs = d.understaffedSegments.map(function (s) {
          return Parser.formatMinutes(s.start) + '–' + Parser.formatMinutes(s.end) + '(僅' + s.count + '人)';
        }).join('、');
        return d.label + '(' + d.weekday + ') ' + segs;
      }).join('；');
    } else {
      el.understaffedAlert.classList.add('is-hidden');
    }

    clearNode(el.staffFilterBar);
    var allBtn = h('button', 'filter-pill' + (state.filterStaffId === '' ? ' is-active' : ''), '全部人員');
    allBtn.type = 'button';
    allBtn.addEventListener('click', function () {
      state.filterStaffId = '';
      renderSchedule();
    });
    el.staffFilterBar.appendChild(allBtn);

    res.staffStats.forEach(function (st) {
      var btn = h('button', 'filter-pill' + (state.filterStaffId === st.staffId ? ' is-active' : ''), st.name + ' (' + st.shiftsCount + '天)');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        state.filterStaffId = st.staffId;
        renderSchedule();
      });
      el.staffFilterBar.appendChild(btn);
    });

    clearNode(el.dayCards);
    res.dayReports.forEach(function (day) {
      var earlyList = state.filterStaffId ? day.early.filter(function (a) { return a.staffId === state.filterStaffId; }) : day.early;
      var lateList = state.filterStaffId ? day.late.filter(function (a) { return a.staffId === state.filterStaffId; }) : day.late;
      if (state.filterStaffId && earlyList.length === 0 && lateList.length === 0) {
        return;
      }

      var card = h('div', 'day-card');
      var head = h('div', 'day-card__head');
      var headL = h('div', 'row-actions');
      headL.appendChild(h('strong', '', day.label + '（星期' + day.weekday + '）'));
      var bCls = day.status === '足額' ? 'pill pill--ok' : (day.status === '部分時段無人' ? 'pill pill--danger' : 'pill pill--warn');
      headL.appendChild(h('span', bCls, day.status));
      head.appendChild(headL);

      var editBtn = h('button', 'btn btn--sm no-print', '微調');
      editBtn.type = 'button';
      editBtn.addEventListener('click', function () { openEditModal(day.date); });
      head.appendChild(editBtn);
      card.appendChild(head);

      var body = h('div', 'day-card__body');
      body.appendChild(buildShiftCol('早班 ' + Parser.formatMinutes(cfg.earlyStart) + '–' + Parser.formatMinutes(cfg.earlyEnd), 'shift-col shift-col--early', 'pill pill--early', earlyList, staffMap));
      body.appendChild(buildShiftCol('晚班 ' + Parser.formatMinutes(cfg.lateStart) + '–' + Parser.formatMinutes(cfg.lateEnd), 'shift-col shift-col--late', 'pill pill--late', lateList, staffMap));
      card.appendChild(body);

      var foot = h('div', 'day-card__foot');
      foot.appendChild(h('span', '', '交接重疊（' + Parser.formatMinutes(cfg.overlapStart) + '–' + Parser.formatMinutes(cfg.overlapEnd) + '）：' + day.maxOverlapCount + ' 人'));
      foot.appendChild(h('span', '', day.date));
      card.appendChild(foot);
      el.dayCards.appendChild(card);
    });

    clearNode(el.statsTbody);
    res.staffStats.forEach(function (st) {
      if (state.filterStaffId && st.staffId !== state.filterStaffId) {
        return;
      }
      var tr = h('tr');
      tr.appendChild(h('td', '', st.name));
      tr.appendChild(h('td', '', st.shiftsCount + ' 天'));
      tr.appendChild(h('td', '', st.earlyCount + ' 次'));
      tr.appendChild(h('td', '', st.lateCount + ' 次'));
      tr.appendChild(h('td', '', st.totalHours + ' 小時'));
      tr.appendChild(h('td', '', (st.maxConsecutiveDays || 0) + ' 天'));
      tr.appendChild(h('td', '', (st.maxWeeklyHours || 0) + ' 小時'));
      tr.appendChild(h('td', '', st.availableDaysCount + ' 天'));
      el.statsTbody.appendChild(tr);
    });
  }

  function buildShiftCol(title, colCls, pillCls, list, staffMap) {
    var col = h('div', colCls);
    var top = h('div', 'shift-col__title');
    top.appendChild(h('span', pillCls, title));
    top.appendChild(h('span', 'muted', list.length + ' 人'));
    col.appendChild(top);
    if (list.length === 0) {
      col.appendChild(h('div', 'muted', '無人排班'));
      return col;
    }
    list.forEach(function (a) {
      var st = staffMap[a.staffId];
      var row = h('div', 'shift-person');
      row.appendChild(h('strong', '', st ? st.name : a.staffId));
      row.appendChild(h('span', 'muted', Parser.formatMinutes(a.start) + '–' + Parser.formatMinutes(a.end)));
      col.appendChild(row);
    });
    return col;
  }

  function buildPlainTextSchedule() {
    if (!state.scheduleResult || !state.parsedData) {
      return '';
    }
    var cfg = readConfig();
    var staffMap = {};
    state.parsedData.staff.forEach(function (st) { staffMap[st.id] = st; });
    var lines = ['【' + cfg.title + '】'];
    state.scheduleResult.dayReports.forEach(function (day) {
      var earlyStr = day.early.length > 0
        ? day.early.map(function (a) { return (staffMap[a.staffId] ? staffMap[a.staffId].name : a.staffId) + ' ' + Parser.formatMinutes(a.start) + '-' + Parser.formatMinutes(a.end); }).join('、')
        : '無人';
      var lateStr = day.late.length > 0
        ? day.late.map(function (a) { return (staffMap[a.staffId] ? staffMap[a.staffId].name : a.staffId) + ' ' + Parser.formatMinutes(a.start) + '-' + Parser.formatMinutes(a.end); }).join('、')
        : '無人';
      lines.push(day.label + '（' + day.weekday + '）');
      lines.push('  早班：' + earlyStr);
      lines.push('  晚班：' + lateStr);
    });
    lines.push('');
    lines.push('【班次統計】');
    state.scheduleResult.staffStats.forEach(function (st) {
      lines.push(st.name + '：' + st.shiftsCount + ' 天（' + st.totalHours + ' 小時）');
    });
    return lines.join('\n');
  }

  function openEditModal(dateIso) {
    state.editingDate = dateIso;
    state.draftSchedule = JSON.parse(JSON.stringify(state.scheduleResult.scheduleByDate));
    renderEditModal();
    if (typeof el.editModal.showModal === 'function') {
      el.editModal.showModal();
    } else {
      el.editModal.setAttribute('open', 'open');
    }
  }

  function renderEditModal() {
    var dateIso = state.editingDate;
    var cfg = state.scheduleResult.config;
    var staffList = state.parsedData.staff;
    var staffMap = {};
    staffList.forEach(function (st) { staffMap[st.id] = st; });
    var day = state.draftSchedule[dateIso];
    var label = parseInt(dateIso.slice(5, 7), 10) + '/' + parseInt(dateIso.slice(8, 10), 10);

    el.editTitle.textContent = '微調班表：' + label + '（星期' + Parser.getWeekdayLabel(dateIso) + '）';
    el.editEarlyTitle.textContent = '早班（' + Parser.formatMinutes(cfg.earlyStart) + '–' + Parser.formatMinutes(cfg.earlyEnd) + '）';
    el.editLateTitle.textContent = '晚班（' + Parser.formatMinutes(cfg.lateStart) + '–' + Parser.formatMinutes(cfg.lateEnd) + '）';

    el.addEarlyStart.value = Parser.formatMinutes(cfg.earlyStart);
    el.addEarlyEnd.value = Parser.formatMinutes(cfg.earlyEnd);
    el.addLateStart.value = Parser.formatMinutes(cfg.lateStart);
    el.addLateEnd.value = Parser.formatMinutes(cfg.lateEnd);

    renderEditList(el.editEarlyList, day.early, 'early', staffMap);
    renderEditList(el.editLateList, day.late, 'late', staffMap);
    fillStaffSelect(el.addEarlyStaff, staffList, dateIso, cfg.earlyStart, cfg.earlyEnd, cfg);
    fillStaffSelect(el.addLateStaff, staffList, dateIso, cfg.lateStart, cfg.lateEnd, cfg);

    var audit = Scheduler.auditSchedule(state.draftSchedule, state.parsedData, cfg);
    var viols = audit.violations.filter(function (v) { return v.date === dateIso; });
    if (viols.length > 0) {
      el.editWarn.classList.remove('is-hidden');
      el.editWarn.textContent = viols.map(function (v) {
        var who = v.staffId && staffMap[v.staffId] ? staffMap[v.staffId].name + '：' : '';
        return who + v.reason;
      }).join('；');
    } else {
      el.editWarn.classList.add('is-hidden');
    }
  }

  function renderEditList(container, list, shiftId, staffMap) {
    clearNode(container);
    if (list.length === 0) {
      container.appendChild(h('div', 'muted', '目前無人排班'));
      return;
    }
    list.forEach(function (item, idx) {
      var row = h('div', 'slot-item');
      var st = staffMap[item.staffId];
      row.appendChild(h('span', '', (st ? st.name : item.staffId) + '　' + Parser.formatMinutes(item.start) + '–' + Parser.formatMinutes(item.end)));
      var btn = h('button', 'btn btn--danger btn--sm', '移除');
      btn.type = 'button';
      btn.addEventListener('click', function () {
        state.draftSchedule[state.editingDate][shiftId].splice(idx, 1);
        renderEditModal();
      });
      row.appendChild(btn);
      container.appendChild(row);
    });
  }

  function fillStaffSelect(selectEl, staffList, dateIso, winS, winE, cfg) {
    clearNode(selectEl);
    staffList.forEach(function (st) {
      var cand = Scheduler.findBestCandidateInterval(st.availability[dateIso] || [], winS, winE, cfg.minShiftMinutes, cfg.maxDailyMinutes);
      var suffix = cand ? '（可排 ' + Parser.formatMinutes(cand.start) + '–' + Parser.formatMinutes(cand.end) + '）' : '（未填此時段）';
      var opt = h('option', '', st.name + suffix);
      opt.value = st.id;
      selectEl.appendChild(opt);
    });
  }

  function addDraft(shiftId) {
    var sel = shiftId === 'early' ? el.addEarlyStaff : el.addLateStaff;
    var sEl = shiftId === 'early' ? el.addEarlyStart : el.addLateStart;
    var eEl = shiftId === 'early' ? el.addEarlyEnd : el.addLateEnd;
    var sMin = Parser.parseTimeToMinutes(sEl.value);
    var eMin = Parser.parseTimeToMinutes(eEl.value);
    if (!sel.value || sMin === null || eMin === null || eMin <= sMin) {
      return;
    }
    var cfg = state.scheduleResult.config;
    var wS = shiftId === 'early' ? cfg.earlyStart : cfg.lateStart;
    var wE = shiftId === 'early' ? cfg.earlyEnd : cfg.lateEnd;
    state.draftSchedule[state.editingDate][shiftId].push({
      staffId: sel.value,
      start: sMin,
      end: eMin,
      seatIndex: state.draftSchedule[state.editingDate][shiftId].length,
      isFull: sMin === wS && eMin === wE,
      isPaired: false,
      manual: true
    });
    renderEditModal();
  }

  function switchTab(name) {
    var isSched = name === 'schedule';
    el.tabSchedule.classList.toggle('is-active', isSched);
    el.tabSettings.classList.toggle('is-active', !isSched);
    el.tabSchedule.setAttribute('aria-selected', isSched ? 'true' : 'false');
    el.tabSettings.setAttribute('aria-selected', !isSched ? 'true' : 'false');
    el.panelSchedule.classList.toggle('is-hidden', !isSched);
    el.panelSettings.classList.toggle('is-hidden', isSched);
  }

  // 事件綁定
  el.tabSchedule.addEventListener('click', function () { switchTab('schedule'); });
  el.tabSettings.addEventListener('click', function () { switchTab('settings'); });

  el.btnCopyFillLink.addEventListener('click', async function () {
    var url = buildFillUrl();
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製部屬填班連結，直接貼到 LINE 群組即可。', 'ok');
    } catch (e) {
      showToast('請手動複製上方連結：' + url, 'warn');
    }
  });

  el.btnSample.addEventListener('click', function () {
    el.batchText.value = SAMPLE_TEXT;
    runSchedule();
  });

  el.btnClearText.addEventListener('click', function () {
    el.batchText.value = '';
    state.parsedData = null;
    state.scheduleResult = null;
    el.scheduleCard.classList.add('is-hidden');
    el.batchIssues.classList.add('is-hidden');
    showToast('已清空內容。', 'info');
  });

  el.btnRunSchedule.addEventListener('click', runSchedule);

  el.csvInput.addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) {
      return;
    }
    var reader = new FileReader();
    reader.onload = function (ev) {
      el.csvInput.value = '';
      var cfg = readConfig();
      var val = Scheduler.validateConfig(cfg);
      var parsed = Parser.parseCsvAvailability(String(ev.target.result || ''), {
        defaultYear: cfg.defaultYear,
        openMin: val.ok ? val.normalized.openMin : 630,
        closeMin: val.ok ? val.normalized.closeMin : 1320
      });
      var lines = parsed.staff.map(function (st) {
        var parts = st.availableDates.map(function (iso) {
          var lbl = parseInt(iso.slice(5, 7), 10) + '/' + parseInt(iso.slice(8, 10), 10);
          var r = st.availability[iso].map(function (iv) {
            return Parser.formatMinutes(iv.start) + '-' + Parser.formatMinutes(iv.end);
          }).join(' ');
          return lbl + ' ' + r;
        });
        return st.name + '：' + parts.join('，');
      });
      el.batchText.value = lines.join('\n');
      runSchedule();
    };
    reader.readAsText(file, 'utf-8');
  });

  el.imgInput.addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) {
      return;
    }
    if (state.refImgUrl) {
      URL.revokeObjectURL(state.refImgUrl);
    }
    state.refImgUrl = URL.createObjectURL(file);
    el.refImg.src = state.refImgUrl;
    el.refImgWrap.classList.remove('is-hidden');
    el.batchSplit.classList.add('split-box--active');
    el.btnClearImg.classList.remove('is-hidden');
  });

  el.btnClearImg.addEventListener('click', function () {
    if (state.refImgUrl) {
      URL.revokeObjectURL(state.refImgUrl);
      state.refImgUrl = null;
    }
    el.refImg.removeAttribute('src');
    el.refImgWrap.classList.add('is-hidden');
    el.batchSplit.classList.remove('split-box--active');
    el.btnClearImg.classList.add('is-hidden');
    el.imgInput.value = '';
  });

  el.btnDownloadPng.addEventListener('click', function () {
    if (!state.scheduleResult || !state.parsedData || !MatrixExport) {
      return;
    }
    var cfg = readConfig();
    MatrixExport.renderMatrixCanvas(el.matrixCanvas, state.scheduleResult, state.parsedData, cfg.title);
    var dataUrl = el.matrixCanvas.toDataURL('image/png');
    var a = document.createElement('a');
    a.href = dataUrl;
    a.download = (cfg.title || '排班表') + '.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('已下載班表圖片（PNG），可直接傳到群組。', 'ok');
  });

  el.btnExportMatrixXlsx.addEventListener('click', function () {
    if (!state.scheduleResult || !state.parsedData || !MatrixExport) {
      return;
    }
    var cfg = readConfig();
    var bytes = MatrixExport.buildMatrixXlsxBytes(state.scheduleResult, state.parsedData, cfg.title);
    var blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (cfg.title || '排班表') + '.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('已匯出矩陣班表（Excel .xlsx），包含暖橘標題、五六底色與紅字休假格式。', 'ok');
  });

  el.btnCopyText.addEventListener('click', async function () {
    var text = buildPlainTextSchedule();
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('已複製文字班表，可直接貼到群組。', 'ok');
    } catch (e) {
      showToast('瀏覽器限制自動複製，請改用下載 CSV。', 'warn');
    }
  });

  el.btnCopyViewLink.addEventListener('click', async function () {
    var url = buildScheduleViewUrl();
    if (!url) {
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast('已複製「手機查班連結」，傳到群組後部屬點開即可依姓名查自己的班。', 'ok');
    } catch (e) {
      showToast('請複製此查班連結：' + url, 'warn');
    }
  });

  el.btnExportCsv.addEventListener('click', function () {
    if (!state.scheduleResult || !state.parsedData) {
      return;
    }
    var csv = Exporter.buildScheduleCsv(state.scheduleResult, state.parsedData, { maskNames: false });
    var filename = Exporter.buildExportFilename('排班表');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  el.btnPrint.addEventListener('click', function () { window.print(); });

  el.ruleForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var val = Scheduler.validateConfig(readConfig());
    if (!val.ok) {
      showToast(val.errors[0], 'err');
      return;
    }
    updateShareLinks();
    showToast('規則已套用並更新部屬填班連結。', 'ok');
    if (el.batchText.value.trim()) {
      runSchedule();
    }
    switchTab('schedule');
  });

  el.btnAddEarly.addEventListener('click', function () { addDraft('early'); });
  el.btnAddLate.addEventListener('click', function () { addDraft('late'); });
  el.btnEditClose.addEventListener('click', function () { el.editModal.close(); });
  el.btnEditCancel.addEventListener('click', function () { el.editModal.close(); });
  el.btnEditSave.addEventListener('click', function () {
    var audit = Scheduler.auditSchedule(state.draftSchedule, state.parsedData, state.scheduleResult.config);
    state.scheduleResult.scheduleByDate = state.draftSchedule;
    state.scheduleResult.dayReports = audit.dayReports;
    state.scheduleResult.staffStats = audit.staffStats;
    state.scheduleResult.violations = audit.violations;
    state.scheduleResult.fairnessSummary = audit.fairnessSummary;
    el.editModal.close();
    renderSchedule();
    showToast('已套用微調後的班表。', 'ok');
  });

  window.addEventListener('beforeunload', function () {
    if (state.refImgUrl) {
      URL.revokeObjectURL(state.refImgUrl);
    }
  });

  el.rYear.value = String(new Date().getFullYear());
  updateShareLinks();
}());
