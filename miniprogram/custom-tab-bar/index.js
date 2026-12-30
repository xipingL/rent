const i18n = require('../i18n/index');

function buildTabList() {
  return [
    { key: 'home', text: i18n.t('tab.home'), url: '/pages/home/home' },
    { key: 'orders', text: i18n.t('tab.orders'), url: '/pages/orders/orders' },
    { key: 'stats', text: i18n.t('tab.stats'), url: '/pages/stats/stats' },
    { key: 'profile', text: i18n.t('tab.profile'), url: '/pages/profile/profile' },
  ];
}

Component({
  data: {
    active: 0,
    list: buildTabList(),
  },

  lifetimes: {
    attached() {
      this.refreshI18n();
      this._unsub = i18n.subscribe(() => {
        this.refreshI18n();
      });
    },
    detached() {
      if (this._unsub) {
        this._unsub();
        this._unsub = null;
      }
    },
  },

  methods: {
    refreshI18n() {
      this.setData({ list: buildTabList() });
    },

    onSwitch(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const item = this.data.list[idx];
      if (!item || idx === this.data.active) return;
      this.setData({ active: idx });
      wx.switchTab({ url: item.url });
    },
  },
});
