# Owner-only slow feed
1. Add the Apps Script helper to the dashboard sync project. Run `createPrivateStrategyFeed` once as the owner. Do not share or use Publish to web on that spreadsheet. It is independent of the existing published feed.
2. Configure the script property `dashboard.strategy.export.config.v1` with this shape. Use real source ranges only in private script properties. The profit ranges should contain the labeled monthly/yearly totals, excluding the separate crypto strategy. Source column headings must match exactly before the result is replaced.

```json
{
  "labels": {"a":"Owner A","b":"Owner B"},
  "pnl":[
    {"group":"a","book":"<private source ID>","tab":"<summary tab>","range":"A2:I2"},
    {"group":"b","book":"<private source ID>","tab":"<summary tab>","range":"A2:I2"}
  ],
  "strategies":[
    {"group":"btc","name":"<strategy>","ledger":{"book":"<source ID>","tab":"<ledger tab>","range":"A1:D8","expectedHeader":["<first heading>"]},"orders":{"book":"<source ID>","tab":"<orders tab>","range":"A1:D6","expectedHeader":["<first heading>"]}}
  ]
}
```

3. Verify one successful private write and one authenticated read before connecting this helper to the slow schedule. Call it after the existing slow worker releases its lock, or use a separate trigger at the slow cadence. No edit is made to the published spreadsheet.
4. Create/configure a Google OAuth **Web application** client with the GitHub Pages origin, enable Sheets API, and restrict authorized Google users. In the unlocked dashboard use **비공개 피드 연결 설정** to enter only the client ID and private export file ID, then **Google 시트 연결** to consent to read-only Sheets access. The browser holds the short-lived token only in memory and requests only the specified spreadsheet. Do not put OAuth secrets, spreadsheet IDs, or snapshots in the repository.
5. Check logged-out users cannot read the export. Check current data, owner grouping, BTC separation, both inline details, and GILD before publishing.
