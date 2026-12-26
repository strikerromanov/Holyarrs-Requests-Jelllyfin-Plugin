# Testing the beta branch

The stable catalog still points to the published release. For the beta, use the **HolyArrs-Requests-beta** artifact from a successful **Beta checks** run. The ZIP contains the plugin DLL. The assembly version is unchanged. Keep your stable DLL and a backup of the plugin data folder before testing. Use a separate Jellyfin instance if possible.

## What to try

- In Search, enable **Hide in library**. Shows that have been requested should still be visible. Type quickly and check that only the latest query appears.
- On a show, expand the library and requested counts to inspect locked seasons. **Select all missing** leaves specials alone. With a remote, use Enter to toggle a season and Back to return to the opener.
- On a test server, use an admin folder selection to add a show. If HolyArrs accepts the show but misses a season, **Retry failed seasons** should update only those seasons and start a search. If the title ID is missing, verify the addition in HolyArrs before making another request.
- In Calendar, select Movies for release types or Shows for premieres. **Past 2 weeks** exposes **Missing only**. **Hide spoilers** hides episode titles and stills on the calendar.
- In settings, open People and turn on **People can manage their own downloads**. Sign in as a member: only downloads of titles that person asked for get Pause, Find another and Remove. The server refuses the others.
- Leave Downloads open while something downloads. The numbers move, but the cards should not flicker or lose focus.
- Under admin tools, filter or sort the loaded releases. Force-download confirmation should still appear for refused releases.
- With two admin sessions, approve the same held request concurrently. Confirm one send. When two HolyArrs servers share a report number, confirm each server displays its own reporter.

## Development

Edit the scripts in `src/Web`. Add each new module once using a matching include comment in `holyarrs-requests.js`. All modules share a closure. Jellyfin serves the assembled script from memory. No frontend build step is required.

The workflow builds the plugin, checks embedded resources and concurrent request guards, and runs a Chromium test with simulated API responses. To run locally from the repository root, use .NET 10 and Python 3.12.

```sh
dotnet build src/Jellyfin.Plugin.HolyArrsRequests.csproj -c Release
dotnet run --project tests/checks -c Release -- src/bin/Release/net10.0/Jellyfin.Plugin.HolyArrsRequests.dll
python -m pip install playwright
python -m playwright install chromium
python tests/client.py
```
