# Admin app: bulk upload of districts and areas

> **Status: built in the backend, not yet live.** Build against this; we will confirm when it is
> deployed.

Base URL `https://rs-stationers-api.vercel.app/api/v1`.
Headers: `deviceId`, `Token` (administrator with `ManageDirectory`).
Envelope: `{ success, message, data, timestamp }`.

## The file

UTF-8 CSV with the headings `District,Area`, one area a row. In Excel, save as "CSV UTF-8".

```csv
District,Area
Dhaka,Savar
Dhaka,Dhamrai
Gazipur,
```

- `Area` may be empty, to add a district only.
- At most 5,000 rows and 1 MB.
- A ready list of Bangladesh's districts and upazilas is in
  [data/bangladesh-districts-upazilas.csv](data/bangladesh-districts-upazilas.csv). It comes from
  public sources, so check it before the first upload.

## `POST /admin/directory/import?dryRun=true`

`multipart/form-data` with the file in the field `file`, and no other fields. `dryRun=true` saves
nothing; leave it out (or `false`) to import. Both answer 200:

```json
{
  "success": true,
  "message": "Directory imported",
  "data": {
    "dryRun": true,
    "totalRows": 503,
    "districtsAdded": 0,
    "areasAdded": 503,
    "rowsSkipped": 0,
    "newDistricts": []
  },
  "timestamp": "2026-12-08T10:00:00.000Z"
}
```

For a dry run the counts say what _would_ be added, and `message` is the same.

- Names match ignoring capital letters and surrounding spaces. Places that exist are skipped; nothing
  is renamed, unpublished or deleted.
- New places are published.
- `rowsSkipped` counts rows that add nothing.

| Status | Meaning                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------ |
| 400    | No file or a bad one. `errors` lists problems, such as `Row 3: District is required` (first 100) |
| 409    | Someone added the same place during the import. Upload again                                     |
| 413    | The file is over 1 MB                                                                            |

On any error nothing is saved.

## `GET /admin/directory/export`

Downloads every district and area as a CSV with the same headings (not the JSON envelope). The admin
can add rows to it and upload it again.

## Suggested screen

1. Pick a CSV file.
2. Call import with `dryRun=true` and show the counts, or the `errors`.
3. On confirm, call import without `dryRun`.
4. If `newDistricts` is not empty, remind the admin to check shipping rates: a method with no
   default rate does not deliver to a district without its own rate.

## Effect on customers

A district with at least one published area **requires** an area at checkout. Adding the first areas
to a district means a saved address there with no area has to be edited before it can be used again.
