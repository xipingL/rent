const { DURATION_PRESETS } = require('../../config/constants');
const { calcExpireTime, formatDateTime } = require('../../utils/date');

const YEARS = Array.from({ length: 6 }, (_, i) => `${i}年`);
const MONTHS = Array.from({ length: 12 }, (_, i) => `${i}个月`);
const DAYS = Array.from({ length: 31 }, (_, i) => `${i}天`);

Component({
  properties: {
    label: { type: String, value: '租赁时长' },
    startTime: { type: Number, value: 0 },
    defaultKey: { type: String, value: '1m' },
  },

  data: {
    presets: DURATION_PRESETS,
    selectedKey: '1m',
    customRange: [YEARS, MONTHS, DAYS],
    customIndex: [0, 1, 0],
    customText: '1个月',
    expireTime: 0,
    expireTimeStr: '',
  },

  lifetimes: {
    attached() {
      const key = this.properties.defaultKey || '1m';
      this.setData({ selectedKey: key });
      this.recompute(key, this.data.customIndex);
    },
  },

  observers: {
    startTime() {
      this.recompute(this.data.selectedKey, this.data.customIndex);
    },
  },

  methods: {
    onSelectPreset(e) {
      const key = e.currentTarget.dataset.key;
      this.setData({ selectedKey: key });
      if (key !== 'custom') {
        this.recompute(key, this.data.customIndex);
      } else {
        this.recompute('custom', this.data.customIndex);
      }
    },

    onCustomChange(e) {
      const val = e.detail.value || [0, 1, 0];
      const [y, m, d] = val;
      if (y === 0 && m === 0 && d === 0) {
        wx.showToast({ title: '时长不能为 0', icon: 'none' });
        return;
      }
      const parts = [];
      if (y > 0) parts.push(`${y}年`);
      if (m > 0) parts.push(`${m}个月`);
      if (d > 0) parts.push(`${d}天`);
      this.setData({
        selectedKey: 'custom',
        customIndex: val,
        customText: parts.join(''),
      });
      this.recompute('custom', val);
    },

    recompute(key, customIndex) {
      const baseMs = this.properties.startTime || Date.now();
      let unit = 'month';
      let value = 1;
      let custom = null;

      if (key === 'custom') {
        unit = 'custom';
        const [years, months, days] = customIndex;
        custom = { years, months, days };
        value = years * 365 + months * 30 + days;
      } else {
        const hit = DURATION_PRESETS.find((p) => p.key === key) || DURATION_PRESETS[2];
        unit = hit.unit;
        value = hit.value;
      }

      const { expireTime, durationDays } = calcExpireTime(baseMs, { unit, value, custom });
      const expireTimeStr = formatDateTime(expireTime);
      this.setData({ expireTime, expireTimeStr });
      this.triggerEvent('change', {
        durationUnit: unit,
        durationValue: value,
        durationDays,
        expireTime,
        expireTimeStr,
        label: key === 'custom' ? this.data.customText : (DURATION_PRESETS.find((p) => p.key === key) || {}).label,
      });
    },
  },
});
