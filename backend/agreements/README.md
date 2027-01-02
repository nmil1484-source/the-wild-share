# Agreements people accept on the site

These files hold **sample wording only**. The feature is off until the final wording is approved.

To turn it on:

1. Replace the text in each file with the approved wording. Keep the lines above `---`.
2. Change each `version` to the day the wording takes effect.
3. Set `AGREEMENTS_ON=true` on the server. It refuses to start while any file still has sample wording or a `[BLANK]`.

| File | Who accepts it, and when |
| --- | --- |
| `signup.md` | Everyone, when they create an account. Also shown as the Terms of Service page |
| `listing.md` | An owner, each time they add a listing |
| `rental.md` | The renter with each request, and the owner when accepting it |
| `release.md` | The renter with each request, and any other adult who will use the gear |
| `card.md` | The renter with each request, before adding a card. Covers approved damage and late fees |

Above the `---` line: `title`, `version`, one `check` line for each box to tick, and `sign: yes` to ask for a typed name.
Below it, the text may use `## headings`, `- lists`, `**bold**` and these details of the booking:
`{{renter}}`, `{{owner}}`, `{{item}}`, `{{pickup}}`, `{{return}}`, `{{price}}`, `{{deposit}}` (the damage limit),
`{{late_fee}}` (for each late day) and `{{late_days}}` (the most days charged).

Every acceptance is stored with the exact text shown, so changing a file never changes what someone already accepted.
