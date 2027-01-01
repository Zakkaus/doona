<div align="center">

<img src="public/logo.svg" width="104" alt="doona">

# doona

**[daeuniverse](https://github.com/daeuniverse) 引擎的靜態 Web 介面：在瀏覽器中管理節點、群組、規則與組態。**

**[線上使用](https://doona.daeuniverse.org/)** / **[Lite 示範（預覽版）](https://doona.daeuniverse.org/lite/)** / **[文件](https://daeuniverse.org/zh-TW/doona/)**

繁體中文 / [简体中文](README.zh-CN.md) / [English](README.en.md)

[功能](#功能) / [兩個版本](#兩個版本) / [在瀏覽器中使用](#在瀏覽器中使用) / [安裝](#安裝) / [後端協定](#後端協定) / [文件](#文件)

</div>

doona 是用於監控代理流量、管理節點、群組、規則與組態的靜態 Web 介面。使用時需要正在運作且已啟用原生 API 的 [honk](https://github.com/daeuniverse/honk) 或 [dae](https://github.com/daeuniverse/dae)（v2.1.2 起）後端，dae 的設定方式見[原生 API 文件](https://github.com/daeuniverse/dae/blob/main/docs/zh/configuration/api.md)。

![顯示流量圖表與狀態卡片的活動頁](https://daeuniverse.org/doona/screenshots/zh-TW/activity-light.webp)

## 功能

### 監控

- 編輯活動頁的卡片及其尺寸。
- 檢視連線、分流記錄與 DNS 查詢。
- 檢視後端日誌與事件。

![活動頁卡片的寬度與高度設定](https://daeuniverse.org/doona/screenshots/zh-TW/dashboard-settings.webp)

在活動頁調整卡片尺寸。

![分流頁地圖顯示經過所選規則或節點的流量路徑](https://daeuniverse.org/doona/screenshots/zh-TW/routing.webp)

分流頁地圖；選取規則或節點可檢視經過它的流量路徑。

### 節點與訂閱

- 一次貼上多個節點連結。
- 測試篩選後的節點，並依延遲排序。
- 更新訂閱並檢視探測結果。

![節點操作選單與探測結果](https://daeuniverse.org/doona/screenshots/zh-TW/node-actions.webp)

檢視節點的探測結果，並將節點加入群組。

### 群組與路由

- 編輯群組、成員篩選條件與選擇策略。
- 編輯規則清單並套用路由範本。
- 填寫行程名稱與防火牆標記，追蹤路由決策。

![策略群組編輯器](https://daeuniverse.org/doona/screenshots/zh-TW/group-editor.webp)

編輯群組的篩選條件與策略。

![進階檢視中的規則清單](https://daeuniverse.org/doona/screenshots/zh-TW/rules-advanced.webp)

在進階檢視中檢視規則清單。

### 組態

- 編輯設定檔，並透過診斷結果定位驗證錯誤。
- 透過表單修改全域設定。
- 備份、比較與切換組態，並可匯出。

![顯示驗證錯誤的設定檔編輯器](https://daeuniverse.org/doona/screenshots/zh-TW/config-diagnostics.webp)

在設定檔編輯器中定位驗證錯誤。

### 外觀與手機

- 選擇配色及淺色或深色主題。
- 使用英語、簡體中文或繁體中文。
- 在手機上使用頁面分頁、清單與選單。

![可用配色比較圖](https://daeuniverse.org/doona/screenshots/palettes.webp)

比較可用的配色。

![手機上的連線清單與外觀選單](https://daeuniverse.org/doona/screenshots/zh-TW/phone.webp)

在手機上瀏覽連線並調整外觀。

可用功能取決於後端的能力與組態，詳見[功能要求](https://daeuniverse.org/zh-TW/doona/feature-requirements)。

## 兩個版本

在 0.1.0-rc.11 中，doona lite 是仍在測試的預覽版，頁面與行為可能繼續變動。兩者連線同一個 honk，使用相同的管理員憑證。

| 項目       | 標準版                             | doona lite（預覽版）     |
| ---------- | ---------------------------------- | ------------------------ |
| 流量監控   | 活動、連線、分流、DNS、日誌與事件  | 不含監控頁面             |
| 組態       | 設定檔編輯器、診斷、全域設定與備份 | 節點、訂閱與全域設定表單 |
| 群組與規則 | 編輯器、範本與路由追蹤             | 群組、路由與 DNS 編輯器  |
| 用途       | 用於日常管理的完整介面             | 體積更小的設定檔編輯器   |
| 狀態       | 候選版本                           | 仍在測試的預覽版         |

功能、後端要求及版本切換方式見[版本比較](https://daeuniverse.org/zh-TW/doona/editions)。

![doona lite 節點頁面](https://daeuniverse.org/doona/images/lite-nodes-light.webp)

## 在瀏覽器中使用

[標準版](https://doona.daeuniverse.org/)：連線到自己的 honk，或在登入頁選擇「檢視示範」，以範例資料體驗介面。

[doona lite（預覽版）](https://doona.daeuniverse.org/lite/)：只提供範例資料。

連線前，請將 `https://doona.daeuniverse.org` 加入 honk 的 [`native_api.allow_origins`](https://github.com/daeuniverse/honk/blob/main/doc/zh-TW/reference/experimental.md#native_apiallow_origins)，再重新啟動 honk。請使用 Chrome 或 Edge，並允許網站存取區域網路。

以 [`?scenario=faults`](https://doona.daeuniverse.org/?scenario=faults) 開啟可檢視錯誤狀態，以 `?scenario=` 開啟則恢復正常的示範版。

## 安裝

honk 的完整發布版本已內嵌 doona。依照[快速入門](https://daeuniverse.org/zh-TW/doona/quick-start)即可使用；文件也說明如何單獨安裝 doona。Debian、Ubuntu、Fedora 與 openSUSE 可從 daeuniverse 套件來源安裝：Debian 與 Ubuntu 用 `doona-web`，Fedora 與 openSUSE 用 `doona`，套件來源的設定見 [Debian](https://daeuniverse.org/zh-TW/guide/packages/debian)、[Fedora](https://daeuniverse.org/zh-TW/guide/packages/fedora) 與 [openSUSE](https://daeuniverse.org/zh-TW/guide/packages/opensuse)。發布封存檔與套件仍可從 GitHub Releases 取得。

## 後端協定

honk 負責代理流量；支援的協定、傳輸方式與限制見 [honk 節點參考](https://github.com/daeuniverse/honk/blob/main/doc/zh/reference/nodes.md#协议)。

## 最新版本

[0.1.0-rc.11](CHANGELOG.md) 共 15 項更新：新增 4 項、變更 4 項、修正 4 項、移除 2 項、內部調整 1 項。

本版在追蹤模擬貼上網址時會自動留下網域與連接埠，節點多時改為分批測試延遲，「策略」頁會記住地區篩選，並新增中華民國配色；液態玻璃與萬聖節配色已移除。設定密碼登入的有效時間需要比 v0.1.0-beta.8 更新的 honk；在含監聽密鑰的設定檔中編輯規則與 DNS 伺服器，則需要尚未合併的 [honk #658](https://github.com/daeuniverse/honk/pull/658)。

## 文件

- [安裝與套件](docs/install.zh-TW.md)：[English](docs/install.md) / [简体中文](docs/install.zh-CN.md)
- [頁面、頁面導覽與手機版面](docs/pages.zh-TW.md)：[English](docs/pages.md) / [简体中文](docs/pages.zh-CN.md)
- [主題與配色](docs/themes.zh-TW.md)：[English](docs/themes.md) / [简体中文](docs/themes.zh-CN.md)
- [字型](docs/fonts.md)
- [國旗](docs/country-flags.md)
- [更新記錄](CHANGELOG.md)
- [文件站](https://daeuniverse.org/zh-TW/doona/)

## 開發

建置、測試與打包指令、原始碼配置與契約的固定提交，見[開發](https://daeuniverse.org/zh-TW/doona/development)一頁；送出 pull request 前先讀 [CONTRIBUTING.md](CONTRIBUTING.md)。

lite 的獨立相依套件安裝與建置指令見[開發](https://daeuniverse.org/zh-TW/doona/development#doona-lite)一頁。

## 支援

介面問題與提問請到 [doona issues](https://github.com/Zakkaus/doona/issues)。代理、分流、DNS 等引擎問題請提交至所用引擎的 [honk issues](https://github.com/daeuniverse/honk/issues) 或 [dae issues](https://github.com/daeuniverse/dae/issues)。通報安全漏洞的方式見 [SECURITY.md](.github/SECURITY.md)。

## 授權與致謝

doona 採用 [AGPL-3.0-only](LICENSE) 授權。
若向使用者提供修改版（包括透過網路提供），就必須向這些使用者提供取得對應原始碼的途徑。

[Noto Sans TC 與 SC](docs/fonts.md) 由 Fontsource npm 套件提供，版權歸 Adobe 所有，採用 [Open Font License](LICENSES/OFL-1.1.txt)。[NOTICE](NOTICE) 註明 Adobe Spectrum 圖示（Apache-2.0）。
