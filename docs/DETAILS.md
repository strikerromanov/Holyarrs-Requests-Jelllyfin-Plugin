# HolyArrs Requests: details

Everything the plugin does, how it behaves, and its API. For installing and setting up, see the [README](../README.md).

## Features

- **Search:** a "Request from HolyArrs" row under the normal results, with movies and shows mixed and the most popular first. Each title shows whether it's *In library*, *Requested*, or new.
- **Discover:** when the search box is empty, rows for **Trending now**, **Popular movies**, **Popular shows** and **Coming soon**.
- **More like this to request:** on every movie and show page, similar titles you don't have yet.
- **Title pages:** tap any poster for a full page about the movie or show, even when it isn't in Jellyfin yet: backdrop, description, genres, rating, runtime, cast, the trailer, where to watch it, links to IMDb and TMDB, more from the director or creator, and more like this. Request it from the same page:
  - **Season picker** for shows. Every season is marked *In library*, *Partly here* or *Requested*. Use *Select all missing*, or *Only new episodes from now on*.
  - **Quality:** Standard or 4K, the request qualities set up in HolyArrs.
  - **Advanced (admins only):** choose the HolyArrs **library folder** and **quality profile** (Pick rules), as Seerr's advanced request options do.
- **Scores from IMDb, Rotten Tomatoes, Metacritic, Letterboxd and Trakt** (optional, with a free [MDBList](https://mdblist.com) key): a row of score badges on every title page, each linking to that site, and IMDb and Rotten Tomatoes scores under posters.
- **Open:** titles already in your library open their Jellyfin page.
- **People:** tap anyone in the cast, or a director or creator, for everything they're in: movies and shows, newest first, with *In library* or *Requested* on each. Filter by movies or shows, or hide what you already have. Jellyfin's own person pages get a *Request from HolyArrs* row with their movies and shows that aren't in your library. Searching a name also shows matching people.
- **Collections:** a movie that's part of a series shows every part on its title page, with what you have, and a *Request all missing* button.
- **Browse by genre, streaming service, studio, network or theme:** tap a genre on a title page (or under *Browse by genre* on the empty search page), a service under *Where to watch*, a studio or network under the description, or a theme under *Themes*. Every list can be filtered: movies or shows, popular, top rated or newest, original language, decade and score, with *Show more* for the next page.
- **Watchlist:** *+ Watchlist* on a title page saves it to request later. For titles not out yet the button reads *Tell me when it's out*, and you get a notice on release (digital release for movies). Your watchlist is in the Requests tab and on the home page.
- **Home page rows:** *Coming to your library* (your requests with their progress) and *Your watchlist*, near the top of Jellyfin's home page.
- **Admin tools (admins only):** a *HolyArrs tools* button on Jellyfin movie and show pages, and a panel on title pages: the title's state, *Search now*, why the last search found nothing, every release found with HolyArrs's verdict and reasons, *Download this* (or *Download anyway* for one HolyArrs refused), and which seasons to keep up to date. In the Requests tab, admins can pause, resume or remove a download, or replace it with another release.
- **Request more seasons:** on a show's Jellyfin page, a button appears when seasons are missing. It opens the season picker.
- **Report a problem:** a flag button on movie, show, season and episode pages. Pick what's wrong (picture, sound, subtitles, won't play, something else) and add details if you like. The report goes to HolyArrs's Problem reports, noting who sent it from Jellyfin. The button only appears on titles HolyArrs manages.
- **Notices:** a message pops up in Jellyfin when your request is approved, turned down (with the admin's reason, if they gave one) or ready to watch, when a watchlist title comes out, or when a problem you reported is fixed. If you weren't using Jellyfin when it happened, you see it next time. Select a "ready" notice to open the title.
- **Notifications outside Jellyfin:** to Discord, ntfy or any webhook: requests approved, turned down (with the reason) or ready to watch, and watchlist titles out; for admins, requests waiting for approval and new problem reports. With ntfy, `{user}` in the topic address gives each person their own topic.
- **Notifications on your own phone:** the *Notifications* button in the Requests tab connects each person's phone through the free [ntfy](https://ntfy.sh) app. Everyone gets a private topic (Android: scan the code; iPhone: type the topic) and chooses what to hear about: their requests, watchlist titles, fixed problems and, for admins, requests to approve. Messages are in English or French, contain the title, and pass through the ntfy server set by the admin. Admins can use their own ntfy server or turn this off.
- **Leaving soon:** when HolyArrs has clean-up rules, people see what is about to be removed: a home page row and a line on the title page, with the day it leaves and a *Keep it* button. Whoever asked for it can get a message. A kept title is never cleaned up, until that is taken back. Admins choose whether everyone may keep titles, or turn it off.
- **Request rules:** like Seerr's user permissions, set for everyone or per person on the settings page:
  - Who may request.
  - Who needs approval. Their requests wait in Jellyfin, and only go to HolyArrs once an admin approves them in the Requests tab. Admins get a reminder when requests are waiting.
  - Who may request 4K. The 4K choice is hidden for people who may not.
  - Weekly limits for movies, shows and seasons. The request window shows what's left, for example *2 of 3 movie requests left this week*.
  - Admins can always request, never wait for approval and have no limits.
- **Downloads tab:** live progress, speed and time left for each of your requests while it downloads, refreshed every 3 seconds, plus what finished in the last 2 days. Admins can switch to everyone's downloads. It can be turned off; then downloads show in the Requests tab instead.
- **Download season:** a button on show and season pages, for the people named in the settings. It lists the episodes with their sizes and saves the ones you tick to your device, one file each. It uses Jellyfin's own downloads, so people also need Jellyfin's download permission.
- **Requests tab:** a **Requests** tab on the Home page, next to Home and Favorites:
  - **Downloading now:** live progress, speed and time left for each download in HolyArrs. It refreshes every 5 seconds while something downloads. Stalled and failed downloads say why.
  - **Finished in the last 2 days:** completed and failed downloads.
  - **Requests:** every request and where it is: *Waiting for approval*, *Approved · looking for a release*, *Downloading 42%*, *Ready to watch* or *Turned down*. Filter by status, and open a title in Jellyfin or pick more seasons.
  - **Problem reports:** admins see every report and can mark it fixed, with an optional reply to the person who reported it, or reopen it. Members see the reports they sent.
  - **Members** see what they requested through Jellyfin and can cancel a request that's still waiting. **Admins** can also see everyone's requests, approve or turn down waiting ones, and remove requests.
- **Who requested it** (off by default): lets everyone see who asked for what, with names and profile pictures: in the Requests tab (with a filter per person), under the buttons on title pages, and as rows on the home page. Why someone was turned down stays between them and the admins. People on a second HolyArrs only see each other. By [MusicVI](https://github.com/MusicVI).
- **Own downloads** (off by default): people can pause, resume, remove or replace downloads of titles they asked for themselves. The server checks this on every click; admins can always control every download.
- **Calendar tab:** a **Calendar** tab next to Requests, with upcoming episodes and movie release dates (in cinemas, digital, on disc) for everything HolyArrs keeps:
  - Grouped by day, for the next 45 days. *Past 2 weeks* shows what aired recently, with *In library* or *Not here yet*.
  - Filter by shows or movies. Episodes with an exact air time show it in your own time zone.
  - Open an episode or movie in Jellyfin straight from the calendar.
  - Titles in libraries you can't open stay hidden, as in the rest of Jellyfin.
- **Download progress on posters:** while HolyArrs downloads a movie or episodes of a show that's already in Jellyfin, its poster shows a progress bar, and its page shows the progress and time left.
- **Manage in HolyArrs (admins only):** a link on movie and show pages that opens the title in HolyArrs.
- **Tabs:** Requests, Downloads and Calendar are added through [Jellyfin Enhanced](https://github.com/n00bcodr/Jellyfin-Enhanced)'s tab support. Without Jellyfin Enhanced, buttons in the header open the same views.
- **If you use Jellyfin Enhanced:** turn off the features that read Sonarr, Radarr and Seerr, since this plugin replaces them with HolyArrs: *Downloads page*, *Calendar page*, **arr links*, **arr tags* and **arr poster progress*.
- **Every screen size:**
  - **TV layout and remotes:** arrow keys reach everything, including inside the plugin's windows and title pages, with a clear ring around what is selected. OK selects. Back closes the window without leaving the page. Text and buttons are larger for viewing from across the room.
  - **Phones:** the request window opens as a bottom sheet with the request button always in reach. Buttons are finger-sized, and filters stay on one line that scrolls sideways.
  - **Keyboard:** Tab stays inside the request window, and Esc closes it.

The HolyArrs API key stays on the Jellyfin server. Browsers only talk to Jellyfin, using the signed-in user's own session.

## Settings

The settings page has four tabs.

- **Connection:** the address and API key of your HolyArrs, and of an optional second one (for example a French one). *Test connection* checks what you typed before you save.
- **People:** default rules for everyone, and a table with one row per person: which HolyArrs they use, default or own rules, and the *Download season* button. People are remembered by their Jellyfin account, so renaming someone changes nothing.
  - **Rules:** may request, approval needed or not, 4K, problem reports, movies, shows and seasons per week (0 = no limit), and which quality is picked first.
  - A whole show counts the seasons that aren't in the library or requested yet. *Only new episodes* counts as one season.
- **Display:** tabs, home page rows, progress bars, the TV channel, language, streaming country and the MDBList key for scores.
- **Notifications:** whether people can turn on notifications on their own phones and through which ntfy server, and shared channels (Discord, ntfy or any webhook) with a test button. With `{user}` in the ntfy topic, each person gets their own.

## How requests reach HolyArrs

| What you do | What the plugin calls in HolyArrs |
|---|---|
| Request a movie | `POST /api/v1/asks` with `kind: movie` |
| Request a show, some seasons, or only new episodes | `POST /api/v1/asks` with `seasons` or `future_only` |
| Pick Standard or 4K | adds `quality` to the ask |
| Admin picks a folder or quality profile | adds the title directly: `POST /api/v1/titles` or `POST /api/v1/shows`, then switches on the chosen seasons and starts a search |

Good to know:

- **Requests are made as the owner of the API key.** HolyArrs only lets an outside app act as a member when it has that member's password. In HolyArrs, requests therefore show under the key's owner. The plugin records which Jellyfin user asked in the Jellyfin log and in `requests.json` in the plugin's data folder. Problem reports are kept the same way in `reports.json` (and the note in HolyArrs says who sent it). `notices.json` remembers what each person has already been told. Requests waiting for an admin's approval are kept in `held.json` and sent to HolyArrs when approved. Watchlists are in `watchlist.json`, reasons for turned-down requests in `reasons.json`, and `notify-state.json` remembers what notifications were sent, `kept.json` who kept a title, and `notify-people.json` holds each person's ntfy topic and choices.
- **Studio, network, theme pages and filters use TMDB through Jellyfin's own TMDB connection** (no key to set up). Without it, genre and service pages still work, unfiltered.
- **Scores are saved in `ratings.json`** and reused for a week per movie or show (never per episode), so MDBList is only asked again after that. A page of posters is one batched lookup, so the free allowance of 1,000 lookups a day is plenty. If fewer than 25 are left, the plugin shows only saved scores until the allowance resets.
- **Notifications are sent by a scheduled task** (*HolyArrs Requests notifications*, every 2 minutes), so they arrive within a couple of minutes. The first run after setting them up sends nothing old. Give the API key to a HolyArrs user who may auto-approve, so approved requests download straight away.
- **Direct adds (Advanced) skip HolyArrs's Requests page**, the same way Seerr adds straight to Radarr or Sonarr.
- **Apps without the web pages (Android TV, Roku, Swiftfin):** they can't show the plugin's buttons, so the plugin adds a **HolyArrs channel** (under Channels or My Media). It has *My downloads* (live progress), *My requests*, *Trending now*, *Popular movies*, *Popular shows* and *Coming soon*. Open a title, then open *▶ Request…* (or pick a season) to request it: opening that folder sends the request, with the same rules, approvals and HolyArrs as on the web. Apps sort channel folders by name unless you sort by date added, which keeps the plugin's order. The channel can be turned off.
- **Language:** screens are in English or French, following each person's Jellyfin display language, or set one language for everyone in the settings. The channel uses French for people with French as their audio language, or who use a second HolyArrs named French.
- **Web app only.** The buttons are added to the Jellyfin web app. It works in browsers (desktop, phone, and Jellyfin's TV layout) and in apps that show the server's web app, such as the Android app. The LG webOS and Samsung Tizen apps also show the web app, so they should work, but they haven't been tested. Native apps such as Android TV, Roku, Swiftfin and Infuse don't run web plugins. The HolyArrs channel covers those apps.
- Library folders whose name contains "not managed" are hidden from the Advanced folder list.

## API

Every endpoint needs a signed-in Jellyfin user, except `ClientScript`. `Activity`, `Cancel`, `Decide`, the `Held` actions, `Calendar`, `Problems`, `Fix` and `Reopen` also accept an admin API key.

| Endpoint | Use |
|---|---|
| `GET /HolyArrsRequests/Search?query=` | Movies and shows from HolyArrs, with library and request status |
| `GET /HolyArrsRequests/Discover?row=trending\|popular\|upcoming&kind=movie\|show` | One Discover row |
| `GET /HolyArrsRequests/Similar?itemId=` | Titles like a Jellyfin movie or show that aren't in Jellyfin |
| `GET /HolyArrsRequests/Show?tmdbId=` | A show's seasons and the status of each |
| `GET /HolyArrsRequests/Options?kind=` | Qualities; folders and quality profiles for admins |
| `POST /HolyArrsRequests/Ask` | `{kind, tmdbId, seasons?, futureOnly?, quality?, libraryFolderId?, pickRulesId?}` |
| `GET /HolyArrsRequests/MyRequests` | The signed-in user's recent requests made through the plugin |
| `GET /HolyArrsRequests/Activity?scope=mine\|all` | Downloads and requests for the Requests tab. `all` is for admins only |
| `GET /HolyArrsRequests/ItemRequest?itemId=` | Who asked for a Jellyfin title, and when |
| `POST /HolyArrsRequests/Requests/{id}/Cancel` | Cancel a request: members while it waits, admins any request not yet in the library |
| `POST /HolyArrsRequests/Requests/{id}/Decide?approve=true\|false&reason=` | Admins: approve or turn down a request waiting in HolyArrs, with an optional reason |
| `POST /HolyArrsRequests/Held/{id}/Decide?approve=true\|false&reason=` | Admins: approve (send to HolyArrs) or turn down a request waiting in Jellyfin, with an optional reason |
| `POST /HolyArrsRequests/Held/{id}/Cancel` | Cancel a request waiting in Jellyfin: members their own, admins any |
| `GET /HolyArrsRequests/Calendar?back=&ahead=` | Episodes and movie release dates, by default from 14 days back to 45 days ahead |
| `GET /HolyArrsRequests/Progress` | Active downloads by Jellyfin item, for the progress bars |
| `GET /HolyArrsRequests/Info` | Which extras are on, and (admins only) HolyArrs's browser address |
| `GET /HolyArrsRequests/CanReport?itemId=` | Whether HolyArrs manages a Jellyfin item, so it can take a report |
| `POST /HolyArrsRequests/Report` | `{itemId, kind, note?}`: report a problem with a movie, show, season or episode |
| `GET /HolyArrsRequests/Problems` | Problem reports: all for admins, your own for members |
| `POST /HolyArrsRequests/Problems/{id}/Fix?reply=` | Admins: mark a report fixed |
| `POST /HolyArrsRequests/Problems/{id}/Reopen` | Admins: open a report again |
| `GET /HolyArrsRequests/Title?kind=&tmdbId=` | A title page: details, cast, trailer, where to watch, IMDb id, similar titles |
| `GET /HolyArrsRequests/MoreFrom?kind=&tmdbId=` | More from the director (movies) or creator (shows) |
| `GET /HolyArrsRequests/Person?tmdbId=` | A person and all their movies and shows |
| `GET /HolyArrsRequests/People?query=` | People by name |
| `GET /HolyArrsRequests/Genres` | Genres to browse |
| `GET /HolyArrsRequests/Discover?row=genre&g=` or `row=services&services=` | Popular titles in a genre or on a streaming service |
| `GET /HolyArrsRequests/Admin/Title?kind=&tmdbId=` | Admins: a title's state, last search, releases and seasons |
| `POST /HolyArrsRequests/Admin/Title/{id}/Search` | Admins: search now |
| `POST /HolyArrsRequests/Admin/Release/{id}/Choose?force=` | Admins: download a found release |
| `POST /HolyArrsRequests/Admin/Title/{id}/Season/{n}?keep=` | Admins: keep a season up to date or stop |
| `POST /HolyArrsRequests/Admin/Download/{id}/pause\|resume\|remove\|replace` | Control a download: admins any, others their own when that setting is on |
| `GET /HolyArrsRequests/Browse?kind=&genre=\|company=\|network=\|keyword=\|services=&language=&yearFrom=&yearTo=&minScore=&sort=&page=` | Movies or shows from TMDB, filtered |
| `GET /HolyArrsRequests/BrowseName?type=company\|network\|keyword&id=` | The name and logo of a studio, network or theme |
| `GET /HolyArrsRequests/Scores?items=movie:438631,show:1399` | Saved (or freshly looked up) scores for up to 60 titles |
| `GET /HolyArrsRequests/Watchlist` | My watchlist, with release dates |
| `POST /HolyArrsRequests/Watchlist` | Add a title (`{kind, tmdbId}`) |
| `DELETE /HolyArrsRequests/Watchlist?kind=&tmdbId=` | Remove a title |
| `POST /HolyArrsRequests/Admin/TestConnection` | Admins: `{url, apiKey}`: check that a HolyArrs answers |
| `GET /HolyArrsRequests/Notify/Me` | My own notification settings and ntfy topic |
| `POST /HolyArrsRequests/Notify/Me` | Change them (`{on, requests, watchlist, problems, leaving, admin, language, address}`) |
| `POST /HolyArrsRequests/Notify/Me/Test`, `POST /HolyArrsRequests/Notify/Me/NewTopic` | Send me a test; replace my topic |
| `GET /HolyArrsRequests/LeavingSoon` | Titles the clean-up rules are about to remove |
| `POST /HolyArrsRequests/LeavingSoon/Keep` | `{kind, tmdbId, keep}`: keep a title, or take that back |
| `POST /HolyArrsRequests/Notify/Test` | Admins: send a test notification |
| `GET /HolyArrsRequests/Notices` | What changed for you since you last looked (requests and reports) |

