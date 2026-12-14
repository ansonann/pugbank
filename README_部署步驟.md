# 小巴銀行 PUG BANK · GitHub + Supabase 部署指南

這包檔案已經幫你做好**深色黑膠質感 UI、PWA 全螢幕無網址列設定、小巴銀行專屬 App 圖示、以及 Supabase 雙人身分鎖定後端**。照著下面 4 步，大約 10 分鐘就能正式上線！

---

## Step 1：把卡面正反面放進同一個資料夾
解壓縮後，請把你電腦 `/Users/user/Downloads/狐狸/` 裡的這兩張圖片複製進這個資料夾，與 `index.html` 放在同一層：
- `正面.jpeg`
- `背面.jpeg`

完成後資料夾內應包含：`index.html`、`config.js`、`manifest.json`、`sw.js`、`icon-192.png`、`icon-512.png`、`apple-touch-icon.png`、`正面.jpeg`、`背面.jpeg`（`supabase_setup.sql` 和本說明檔不用上傳到 GitHub 也沒關係）。

---

## Step 2：建立 Supabase 後端與兩人帳號（約 5 分鐘）
1. 前往 [supabase.com](https://supabase.com/) 建立一個免費專案（Region 選 **Tokyo** 或 **Singapore** 最快）。
2. 點左側 **SQL Editor → New query**，把 `supabase_setup.sql` 全部複製貼上，按 **Run**（會自動建好資料表、防作弊函數、即時同步與 100 首戀愛曲目）。
3. 點左側 **Authentication → Users → Add user → Create new user**，建立你們兩人的帳號（記得勾選 **Auto Confirm User**）：
   - 小狐狸帳號：`fox@pugbank.love` ＋ 你自己的專屬密碼
   - 大哈士奇帳號：`husky@pugbank.love` ＋ 他的專屬密碼
4. 回到 **SQL Editor**，貼上並執行以下這一行，把兩個帳號綁定到小狐狸／大哈士奇角色：
   ```sql
   select public.bind_couple_accounts('fox@pugbank.love', 'husky@pugbank.love');
   ```
5. （建議）到 **Authentication → Sign In / Providers → Email**，把 **Confirm email** 關閉，或到 **Authentication → Settings** 關閉 **Allow new users to sign up**，確保外人無法註冊第三個帳號。

---

## Step 3：填入 `config.js` 並部署到 GitHub Pages（約 3 分鐘）
1. 在 Supabase 左側點 **Project Settings → API**，複製：
   - **Project URL**
   - **anon public key**
2. 打開本資料夾的 `config.js`，把那兩個值分別貼進 `SUPABASE_URL` 和 `SUPABASE_ANON_KEY` 並存檔。
3. 在 GitHub 建立新 Repository（例如 `pug-bank`），把資料夾裡所有網站檔案 push 上去。
4. 到 GitHub Repo 的 **Settings → Pages**：
   - **Source**：選 `Deploy from a branch`
   - **Branch**：選 `main` 與 `/ (root)`，按 **Save**。
   - 等約 1 分鐘就會出現正式網址：`https://你的GitHub帳號.github.io/pug-bank/`。
   > 💡 如果你希望 Repo 保持 **Private（不公開原始碼與圖片）**，可以直接把 Private Repo 連到 **Cloudflare Pages**（免費、同樣自動產生 HTTPS 網址）。

---

## Step 4：寫入 NFC 卡片 & 變成無網址列原生 App
1. 用手機 App **NFC Tools**，把上面那個正式 `https://...` 網址寫進實體黑膠告白卡的 NFC 晶片。
2. 兩支手機各自打開網址：
   - 你的手機選 **🦊 小狐狸** 登入一次。
   - 他的手機在 12/18 靠卡打開後，選 **🐺 大哈士奇** 登入一次，就會自動觸發黑膠封套開卡儀式！
3. **加入主畫面（去掉網址列）**：
   - **iPhone (Safari)**：點下方「分享」圖示 → 選擇「**加入主畫面**」→ 右上角「新增」。
   - **Android (Chrome)**：點右上角選單 → 選擇「**安裝應用程式**」或「**加入主畫面**」。
   - 以後從桌面點擊**小巴銀行**黑膠圖示打開，就是 100% 全螢幕、無網址列的原生 App 體驗，且不能切換成對方帳號！
