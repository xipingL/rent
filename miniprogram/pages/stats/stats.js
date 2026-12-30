const app = getApp();
const statsService = require('../../services/stats');
const i18n = require('../../i18n/index');

Page({
  data: {
    lang: i18n.getLang(),
    langLabel: i18n.getLangMeta().label,
    languages: i18n.LANGUAGES,
    i18n: i18n.getDict(),
    loading: true,
    currentTab: 'today', // 'today' | 'week' | 'month'
    todayStats: {
      totalCars: 0,
      idleCars: 0,
      rentingCars: 0,
      pendingSettle: 0,
      maintenanceCars: 0,
      soldCars: 0,
      todayOrders: 0,
      todayNewCars: 0,
      todaySales: 0,
      todayDeletedCars: 0,
    },
    weekStats: {
      totalOrders: 0,
      newCars: 0,
      soldCars: 0,
      deletedCars: 0,
      chartLabels: [],
      chartData: [],
    },
    monthStats: {
      totalOrders: 0,
      newCars: 0,
      soldCars: 0,
      deletedCars: 0,
      daysInMonth: 30,
      chartData: [],
      topCars: [],
    },
    weekTotalText: i18n.t('stats.totalOrders', { count: 0 }),
    monthTrendTitle: i18n.t('stats.monthTrend', { days: 30 }),
    monthTotalText: i18n.t('stats.totalOrders', { count: 0 }),
    tooltip: { show: false, x: 0, y: 0, label: '', value: 0 },
  },

  _chartPoints: [],

  buildDynamicTexts(weekStats, monthStats) {
    const ws = weekStats || this.data.weekStats || {};
    const ms = monthStats || this.data.monthStats || {};
    return {
      weekTotalText: i18n.t('stats.totalOrders', { count: ws.totalOrders || 0 }),
      monthTrendTitle: i18n.t('stats.monthTrend', { days: ms.daysInMonth || 30 }),
      monthTotalText: i18n.t('stats.totalOrders', { count: ms.totalOrders || 0 }),
    };
  },

  onLoad() {
    this._unsubI18n = i18n.subscribe(() => {
      i18n.applyI18n(this);
      const nextWeekStats = {
        ...this.data.weekStats,
        chartLabels: i18n.t('common.weekdays'),
      };
      this.setData(
        {
          weekStats: nextWeekStats,
          tooltip: { show: false, x: 0, y: 0, label: '', value: 0 },
          ...this.buildDynamicTexts(nextWeekStats, this.data.monthStats),
        },
        () => {
          if (this.data.currentTab === 'week') this.drawChart('week');
          if (this.data.currentTab === 'month') this.drawChart('month');
        }
      );
      if (!this.data.loading) {
        this.loadStats();
      }
    });
  },

  onUnload() {
    if (this._unsubI18n) {
      this._unsubI18n();
      this._unsubI18n = null;
    }
  },

  async onShow() {
    i18n.applyI18n(this);
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ active: 2 });
    }
    const allowed = await app.ensureMerchantAccess();
    if (!allowed) return;
    await this.loadStats();
  },

  async onPullDownRefresh() {
    await this.loadStats();
    wx.stopPullDownRefresh();
  },

  async loadStats() {
    try {
      const { todayStats, weekStats, monthStats } = await statsService.getStatsBundle();
      this.setData(
        {
          loading: false,
          todayStats,
          weekStats,
          monthStats,
          ...this.buildDynamicTexts(weekStats, monthStats),
        },
        () => {
          if (this.data.currentTab === 'week') this.drawChart('week');
          if (this.data.currentTab === 'month') this.drawChart('month');
        }
      );
    } catch (err) {
      console.error('加载统计失败:', err);
      this.setData({ loading: false });
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === this.data.currentTab) return;
    this.setData({ currentTab: tab, tooltip: { show: false, x: 0, y: 0, label: '', value: 0 } }, () => {
      if (tab === 'week') this.drawChart('week');
      if (tab === 'month') this.drawChart('month');
    });
  },

  getCanvasNode(canvasId) {
    return new Promise((resolve) => {
      const query = wx.createSelectorQuery().in(this);
      query
        .select(`#${canvasId}`)
        .fields({ node: true, size: true, rect: true })
        .exec((res) => {
          if (res && res[0] && res[0].node) {
            const { node: canvas, width, height, left, top } = res[0];
            const dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : 2;
            canvas.width = width * dpr;
            canvas.height = height * dpr;
            const ctx = canvas.getContext('2d');
            ctx.scale(dpr, dpr);
            resolve({ ctx, width, height, left, top });
          } else {
            resolve(null);
          }
        });
    });
  },

  async drawChart(mode) {
    const canvasId = mode === 'week' ? 'weekChart' : 'monthChart';
    const info = await this.getCanvasNode(canvasId);
    if (!info) return;

    const { ctx, width, height, left, top } = info;
    ctx.clearRect(0, 0, width, height);

    const data = mode === 'week' ? this.data.weekStats.chartData : this.data.monthStats.chartData;
    const labels =
      mode === 'week'
        ? this.data.weekStats.chartLabels
        : data.map((_, idx) => i18n.t('common.dayOfMonth', { day: idx + 1 }));

    if (!data || data.length < 2) return;

    const pad = { top: 20, right: 18, bottom: 28, left: 32 };
    const cw = width - pad.left - pad.right;
    const ch = height - pad.top - pad.bottom;
    const maxVal = Math.max(...data, 4);
    const xStep = cw / (data.length - 1);

    const pts = data.map((v, i) => ({
      x: pad.left + i * xStep,
      y: pad.top + ch - (v / maxVal) * ch,
      label: labels[i],
      value: v,
    }));
    this._chartPoints = pts;
    this._canvasRect = { left, top, width };

    // Apple 极细水平网格线
    ctx.strokeStyle = '#f0f0f0';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (ch / 4) * i;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = '#7a7a7a';
      ctx.font = '10px -apple-system, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(Math.round(maxVal - (maxVal / 4) * i)), pad.left - 6, y + 3);
    }

    // X 轴标签
    ctx.fillStyle = '#7a7a7a';
    ctx.font = '10px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    const step = mode === 'week' ? 1 : 5;
    pts.forEach((p, idx) => {
      if (idx % step === 0 || idx === pts.length - 1) {
        ctx.fillText(p.label, p.x, height - 8);
      }
    });

    // Apple Action Blue 柔和面积渐变
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + ch);
    grad.addColorStop(0, 'rgba(0, 102, 204, 0.22)');
    grad.addColorStop(1, 'rgba(0, 102, 204, 0.02)');

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pad.top + ch);
    pts.forEach((p, i) => {
      if (i === 0) ctx.lineTo(p.x, p.y);
      else {
        const prev = pts[i - 1];
        const cpx = (prev.x + p.x) / 2;
        ctx.bezierCurveTo(cpx, prev.y, cpx, p.y, p.x, p.y);
      }
    });
    ctx.lineTo(pts[pts.length - 1].x, pad.top + ch);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Apple Action Blue 主折线
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else {
        const prev = pts[i - 1];
        const cpx = (prev.x + p.x) / 2;
        ctx.bezierCurveTo(cpx, prev.y, cpx, p.y, p.x, p.y);
      }
    });
    ctx.strokeStyle = '#0066cc';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 简洁白心蓝边数据点
    pts.forEach((p, idx) => {
      if (mode === 'week' || idx % 5 === 0 || p.value > 0) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#0066cc';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
  },

  onTapChart(e) {
    if (!this._chartPoints.length || !this._canvasRect) return;
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!touch) return;
    const relX = touch.clientX - this._canvasRect.left;
    const relY = touch.clientY - this._canvasRect.top;

    let nearest = null;
    let minDist = 36;
    this._chartPoints.forEach((p) => {
      const dist = Math.hypot(relX - p.x, relY - p.y);
      if (dist < minDist) {
        minDist = dist;
        nearest = p;
      }
    });

    if (nearest) {
      const tx = Math.max(8, Math.min(this._canvasRect.width - 108, nearest.x - 46));
      const ty = Math.max(4, nearest.y - 46);
      this.setData({
        tooltip: { show: true, x: tx, y: ty, label: nearest.label, value: nearest.value },
      });
    } else {
      this.setData({ 'tooltip.show': false });
    }
  },
});
