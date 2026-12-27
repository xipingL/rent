Component({
  data: {
    active: 0,
    list: [
      { key: 'home', text: '首页', url: '/pages/home/home' },
      { key: 'orders', text: '订单', url: '/pages/orders/orders' },
      { key: 'stats', text: '统计', url: '/pages/stats/stats' },
      { key: 'profile', text: '我的', url: '/pages/profile/profile' },
    ],
  },

  methods: {
    onSwitch(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const item = this.data.list[idx];
      if (!item || idx === this.data.active) return;
      this.setData({ active: idx });
      wx.switchTab({ url: item.url });
    },
  },
});
