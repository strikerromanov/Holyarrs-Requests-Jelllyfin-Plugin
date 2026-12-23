# HolyArrs Requests for Jellyfin

Request movies and shows from inside Jellyfin, sent straight to [HolyArrs](https://github.com/HolyArrs/HolyArrs). No Seerr, Sonarr or Radarr needed.

- **Search and discover** titles you don't have yet, and request them, by season or in 4K.
- **Follow your requests:** live download progress, a release calendar, a watchlist, and notifications on your phone.
- **Set rules per person:** who can request, who needs approval, and weekly limits.
- **Report a problem** with a title, or **download a season** to your device.
- **Works on TV apps too:** a HolyArrs channel covers Android TV, Roku and Swiftfin.
- **English and French.**

[See everything it does →](docs/DETAILS.md)

## You need

- Jellyfin **12**
- HolyArrs **1.4 or newer**, and an API key from it
- The [File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation) plugin, **3.0.3.0 or newer**

## Install

1. In Jellyfin, open **Dashboard → Plugins → Repositories** and add both of these:
   ```
   https://raw.githubusercontent.com/strikerromanov/Holyarrs-Requests-Jelllyfin-Plugin/main/manifest.json
   ```
   ```
   https://www.iamparadox.dev/jellyfin/plugins/manifest.json
   ```
2. In **Catalog**, install **File Transformation** and **HolyArrs Requests**.
3. Restart Jellyfin.
4. Open **Dashboard → Plugins → HolyArrs Requests**, enter your HolyArrs address and API key, and save.
5. Reload Jellyfin in your browser (Ctrl+Shift+R).

### On a NAS or in Docker

The steps are the same on Synology, Unraid or any Docker host. There is nothing to build.

- **HolyArrs address:** use one the Jellyfin container can reach, such as `http://192.168.1.10:6262`, or `http://holyarrs:6262` if both are on the same Docker network. `localhost` usually won't work, because inside the container it means Jellyfin itself.
- **Restart:** restarting the Jellyfin container is enough. You don't need to recreate it.

## Something not working?

| Problem | Try this |
|---|---|
| No buttons in Jellyfin | Check that File Transformation is 3.0.3.0 or newer, restart Jellyfin, then press Ctrl+Shift+R. |
| "Not set up yet" | Enter the HolyArrs address and API key on the plugin's settings page. |
| Searches fail | Update HolyArrs to 1.4 or newer, and check that Jellyfin can reach its address. |

Still stuck? [Open an issue](https://github.com/strikerromanov/Holyarrs-Requests-Jelllyfin-Plugin/issues).

## Build it yourself

```bash
docker run --rm -v "$PWD":/w -w /w/src mcr.microsoft.com/dotnet/sdk:10.0 dotnet build -c Release -o /w/artifacts/build
```

Copy `artifacts/build/Jellyfin.Plugin.HolyArrsRequests.dll` into its own folder under `<jellyfin config>/plugins/` and restart Jellyfin.

## Credits

Built on [HolyArrs](https://holyarrs.com), [Jellyfin](https://jellyfin.org) and [File Transformation](https://github.com/IAmParadox27/jellyfin-plugin-file-transformation). Data from TMDB and [MDBList](https://mdblist.com).

A community project under the [MIT license](LICENSE), not affiliated with Jellyfin or HolyArrs.
