// =========================================================================
// 小巴銀行 PUG BANK · Supabase 連線設定檔
// 請在 Supabase 後台 Settings -> API 複製 Project URL 與 anon public key 填入下方
// =========================================================================
window.PUG_BANK_CONFIG = {
  SUPABASE_URL: 'https://kwmxmasaqolygnliduee.supabase.co/rest/v1/',
  SUPABASE_ANON_KEY: 'sb_publishable_ZXNpV5F98BqMibshTKAN8w_TUNgCo2f',

  // 兩人的固定登入帳號（對應 Supabase Authentication -> Users 建立的 Email）
  ACCOUNTS: {
    fox: {
      email: 'fox@pugbank.love',
      name: '小狐狸',
      subtitle: '21歲 · 大傳所拍片擔當',
      emoji: '🦊'
    },
    husky: {
      email: 'husky@pugbank.love',
      name: '大狗',
      subtitle: '28歲 · TZU CHUN KAO',
      emoji: '🐺'
    }
  }
};
