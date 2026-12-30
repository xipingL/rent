const { DURATION_PRESETS } = require('../../config/constants');
const { calcExpireTime, formatDateTime } = require('../../utils/date');
const i18n = require('../../i18n/index');

function buildCustomRange() {
  const yU = i18n.t('common.yearUnit');
  const mU = i18n.t('common.monthUnit');
  const dU = i18n.t('common.dayUnit');
  const sep = i18n.getLang() === 'zh' ? '' : ' ';
  return [
    Array.from({ length: 6 }, (_, i) => `${i}${sep}${yU}`),
    Array.from({ length: 12 }, (_, i) => `${i}${sep}${mU}`),
    Array.from({ length: 31 }, (_, i) => `${i}${sep}${dU}`),
  ];
}

function buildPresets() {
  return DURATION_PRESETS.map((p) => ({
    ...p,
    label: i18n.t(`comp.presets.${p.key}`) || p.label,
  }));
}

function formatCustomText(customIndex) {
  const [y, m, d] = customIndex || [0, 1, 0];
  const yU = i18n.t('common.yearUnit');
  const mU = i18n.t('common.monthUnit');
  const dU = i18n.t('common.dayUnit');
  const isZh = i18n.getLang() === 'zh';
  const parts = [];
  if (y > 0) parts.push(isZh ? `${y}${yU}` : `${y} ${yU}`);
  if (m > 0) parts.push(isZh ? `${m}${mU}` : `${m} ${mU}`);
  if (d > 0) parts.push(isZh ? `${d}${dU}` : `${d} ${dU}`);
  return parts.join(isZh ? '' : ' ');
}

Component({
  properties: {
    label: { type: String, value: '' },
    startTime: { type: Number, value: 0 },
    defaultKey: { type: String, value: '1m' },
  },

  data: {
    presets: buildPresets(),
    selectedKey: '1m',
    customRange: buildCustomRange(),
    customIndex: [0, 1, 0],
    customText: formatCustomText([0, 1, 0]),
    expireTime: 0,
    expireTimeStr: '',
    tDefaultLabel: i18n.t('comp.durationLabel'),
    tCustom: i18n.t('comp.customDuration'),
    tAutoExpire: i18n.t('comp.autoExpireLabel'),
  },

  lifetimes: {
    attached() {
      const key = this.properties.defaultKey || '1m';
      this.syncI18n();
      this.setData({ selectedKey: key });
      this.recompute(key, this.data.customIndex);
      this._unsub = i18n.subscribe(() => {
        this.syncI18n();
      });
    },
    detached() {
      if (this._unsub) {
        this._unsub();
        this._unsub = null;
      }
    },
  },

  observers: {
    startTime() {
      this.recompute(this.data.selectedKey, this.data.customIndex);
    },
  },

  methods: {
    syncI18n() {
      this.setData({
        presets: buildPresets(),
        customRange: buildCustomRange(),
        customText: formatCustomText(this.data.customIndex),
        tDefaultLabel: i18n.t('comp.durationLabel'),
        tCustom: i18n.t('comp.customDuration'),
        tAutoExpire: i18n.t('comp.autoExpireLabel'),
      });
    },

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
        wx.showToast({ title: i18n.t('comp.durationZeroErr'), icon: 'none' });
        return;
      }
      this.setData({
        selectedKey: 'custom',
        customIndex: val,
        customText: formatCustomText(val),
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
        label: key === 'custom' ? this.data.customText : (i18n.t(`comp.presets.${key}`) || ''),
      });
    },
  },
});
