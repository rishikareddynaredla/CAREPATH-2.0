# CAREPATH Bugs and Fixes

| Severity | Finding | Fix |
|---|---|---|
| High | The configured Groq model returned model-not-found and caused rules fallback. | Updated default `.env` model to `openai/gpt-oss-20b`, retained configured-model-first behavior and added safe fallback models. |
| Medium | AI concern departments could repeat in a provider response. | Deduplicated concern departments in triage normalization. |
| Medium | `.env` loading depended on process working directory. | Updated `main.py` to load the backend `.env` by absolute project path. |
| Medium | CORS origins could contain whitespace or empty entries. | Added origin trimming and filtering. |
| Medium | Groq provider failures returned no useful provider error category. | Added non-secret provider error categories to fallback responses. |
| Medium | Admin analytics lacked custom ranges, resolution, priority and staff workload fields. | Added custom date parsing and real database aggregates for daily/monthly trends, priority, resolution time, incoming/resolved and staff workload. |
| Medium | Admin UI fixed presets had no custom date controls. | Added custom start/end date inputs and Apply action. |
| Low | React Router emitted future migration warnings. | Noted as a non-failing forward compatibility warning; no behavior break. |
| High | Structured 422 validation responses could render as React objects and crash the admin screen. | Added shared `apiErrorMessage()` normalization and converted catches to strings. |
| Medium | Custom analytics state could set `days=0` when the admin workspace reloads. | Preserved at least 7 for reload and added `days=30` to custom range requests. |
| Medium | Custom analytics trend could show the day after the selected end date. | Added inclusive custom-range end handling and automated first/last date assertions. |

No existing user database was deleted. A pre-audit backup was created for the existing SQLite database when present.
